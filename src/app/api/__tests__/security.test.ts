import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimitsForTest } from "@/lib/rate-limit";
import { createDefaultTrixels } from "@/lib/trixels";

const mockRevalidateTag = vi.fn();
const mockGetDraftHexId = vi.fn<() => Promise<number | null>>();
const mockIsAdminAuthenticated = vi.fn<() => Promise<boolean>>();
const mockUpdateOwnedDraftTrixels = vi.fn();
const mockKeepAliveOwnedDraftHex = vi.fn();
const mockExpireOwnedDraftHex = vi.fn();
const mockDeleteOwnedDraftHex = vi.fn();
const mockPublishOwnedDraftHex = vi.fn();
const mockDeleteHexById = vi.fn();

vi.mock("next/cache", () => ({
  revalidateTag: (...args: unknown[]) => mockRevalidateTag(...args),
  unstable_cache: (fn: unknown) => fn,
}));

vi.mock("@vercel/functions", () => ({
  metric: vi.fn(),
  attachDatabasePool: vi.fn(),
}));

vi.mock("@/lib/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/session")>();
  return {
    ...actual,
    getDraftHexIdFromCookies: () => mockGetDraftHexId(),
    isAdminAuthenticated: () => mockIsAdminAuthenticated(),
  };
});

vi.mock("@/lib/hex-repository", () => ({
  HEXES_CACHE_TAG: "hexes",
  updateOwnedDraftTrixels: (...args: unknown[]) => mockUpdateOwnedDraftTrixels(...args),
  keepAliveOwnedDraftHex: (...args: unknown[]) => mockKeepAliveOwnedDraftHex(...args),
  expireOwnedDraftHex: (...args: unknown[]) => mockExpireOwnedDraftHex(...args),
  deleteOwnedDraftHex: (...args: unknown[]) => mockDeleteOwnedDraftHex(...args),
  publishOwnedDraftHex: (...args: unknown[]) => mockPublishOwnedDraftHex(...args),
  deleteHexById: (...args: unknown[]) => mockDeleteHexById(...args),
}));

import { DELETE as deleteAdminHex } from "@/app/api/admin/hexes/[id]/route";
import { POST as adminLogin } from "@/app/api/admin/login/route";
import { POST as keepAliveDraft } from "@/app/api/hexes/[order]/keep-alive/route";
import { POST as publishHex } from "@/app/api/hexes/[order]/publish/route";
import { DELETE as deleteHex, PATCH as patchHex } from "@/app/api/hexes/[order]/route";

function sameOriginHeaders(extra: Record<string, string> = {}) {
  return {
    host: "localhost:3000",
    origin: "http://localhost:3000",
    "content-type": "application/json",
    ...extra,
  };
}

describe("API security invariants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitsForTest();
    process.env.SESSION_SECRET = "test-session-secret-that-is-at-least-32-chars-long";
    process.env.ADMIN_USERNAME = "admin";
    process.env.ADMIN_PASSWORD = "correct-password";
  });

  it("PATCH /api/hexes/[order] rejects requests without a draft session cookie", async () => {
    mockGetDraftHexId.mockResolvedValue(null);

    const response = await patchHex(
      new Request("http://localhost:3000/api/hexes/1", {
        method: "PATCH",
        headers: sameOriginHeaders(),
        body: JSON.stringify({ trixels: createDefaultTrixels() }),
      }),
      { params: Promise.resolve({ order: "1" }) },
    );

    expect(response.status).toBe(401);
    expect(mockUpdateOwnedDraftTrixels).not.toHaveBeenCalled();
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("PATCH /api/hexes/[order] rejects unowned or published hex without hijacking session", async () => {
    mockGetDraftHexId.mockResolvedValue(99);
    mockUpdateOwnedDraftTrixels.mockResolvedValue(null);

    const response = await patchHex(
      new Request("http://localhost:3000/api/hexes/1", {
        method: "PATCH",
        headers: sameOriginHeaders(),
        body: JSON.stringify({ trixels: createDefaultTrixels() }),
      }),
      { params: Promise.resolve({ order: "1" }) },
    );

    expect(response.status).toBe(404);
    expect(mockUpdateOwnedDraftTrixels).toHaveBeenCalledWith(99, 1, expect.any(Object));
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("PATCH /api/hexes/[order] rejects invalid trixel colours with 400", async () => {
    mockGetDraftHexId.mockResolvedValue(5);
    const badTrixels = createDefaultTrixels();
    badTrixels.a1 = "white";

    const response = await patchHex(
      new Request("http://localhost:3000/api/hexes/5", {
        method: "PATCH",
        headers: sameOriginHeaders(),
        body: JSON.stringify({ trixels: badTrixels }),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );

    expect(response.status).toBe(400);
    expect(mockUpdateOwnedDraftTrixels).not.toHaveBeenCalled();
  });

  it("PATCH /api/hexes/[order] rejects cross-origin requests with 403", async () => {
    const response = await patchHex(
      new Request("http://localhost:3000/api/hexes/1", {
        method: "PATCH",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ trixels: createDefaultTrixels() }),
      }),
      { params: Promise.resolve({ order: "1" }) },
    );

    expect(response.status).toBe(403);
  });

  it("DELETE /api/hexes/[order] rejects unowned hexes with 404", async () => {
    mockGetDraftHexId.mockResolvedValue(99);
    mockDeleteOwnedDraftHex.mockResolvedValue(false);

    const response = await deleteHex(
      new Request("http://localhost:3000/api/hexes/1", {
        method: "DELETE",
        headers: sameOriginHeaders(),
      }),
      { params: Promise.resolve({ order: "1" }) },
    );

    expect(response.status).toBe(404);
    expect(mockRevalidateTag).not.toHaveBeenCalled();
  });

  it("POST /api/hexes/[order]/publish enforces 3-colour rule server-side", async () => {
    mockGetDraftHexId.mockResolvedValue(5);
    mockPublishOwnedDraftHex.mockResolvedValue({ status: "too_few_colours" });

    const response = await publishHex(
      new Request("http://localhost:3000/api/hexes/5/publish", {
        method: "POST",
        headers: sameOriginHeaders(),
        body: JSON.stringify({ trixels: createDefaultTrixels() }),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );

    expect(response.status).toBe(400);
    expect(mockRevalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE /api/admin/hexes/[id] rejects unauthenticated callers", async () => {
    mockIsAdminAuthenticated.mockResolvedValue(false);

    const response = await deleteAdminHex(
      new Request("http://localhost:3000/api/admin/hexes/1", {
        method: "DELETE",
        headers: sameOriginHeaders(),
      }),
      { params: Promise.resolve({ id: "1" }) },
    );

    expect(response.status).toBe(401);
    expect(mockDeleteHexById).not.toHaveBeenCalled();
  });

  it("POST /api/admin/login rejects invalid creds and rate-limits after 5 failures", async () => {
    const makeReq = () =>
      new Request("http://localhost:3000/api/admin/login", {
        method: "POST",
        headers: sameOriginHeaders({ "x-forwarded-for": "203.0.113.9" }),
        body: JSON.stringify({ username: "admin", password: "wrong" }),
      });

    for (let i = 0; i < 5; i++) {
      const res = await adminLogin(makeReq());
      expect(res.status).toBe(401);
    }

    const blocked = await adminLogin(makeReq());
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("POST /api/hexes/[order]/keep-alive enforces auth, origin, and expiry responses", async () => {
    const crossOrigin = await keepAliveDraft(
      new Request("http://localhost:3000/api/hexes/5/keep-alive", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ reason: "continue" }),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );
    expect(crossOrigin.status).toBe(403);

    mockGetDraftHexId.mockResolvedValue(null);
    const unauth = await keepAliveDraft(
      new Request("http://localhost:3000/api/hexes/5/keep-alive", {
        method: "POST",
        headers: sameOriginHeaders(),
        body: JSON.stringify({ reason: "continue" }),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );
    expect(unauth.status).toBe(401);

    mockGetDraftHexId.mockResolvedValue(5);
    mockKeepAliveOwnedDraftHex.mockResolvedValue({ status: "expired" });
    const expired = await keepAliveDraft(
      new Request("http://localhost:3000/api/hexes/5/keep-alive", {
        method: "POST",
        headers: sameOriginHeaders(),
        body: JSON.stringify({ reason: "continue" }),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );
    expect(expired.status).toBe(410);
    expect(expired.headers.get("set-cookie")).toBeNull();
    expect(mockRevalidateTag).toHaveBeenCalledWith("hexes", { expire: 0 });

    mockRevalidateTag.mockClear();
    mockKeepAliveOwnedDraftHex.mockResolvedValue({
      status: "ok",
      shouldRevalidateBoard: false,
      hex: {
        id: 5,
        order: 5,
        draft: true,
        touched: true,
        countryCode: "GB",
        trixels: createDefaultTrixels(),
        createdAt: new Date("2027-01-01T12:00:00.000Z"),
        updatedAt: new Date("2027-01-01T12:05:00.000Z"),
        expiresAt: new Date("2027-01-01T12:07:00.000Z"),
      },
    });
    const ok = await keepAliveDraft(
      new Request("http://localhost:3000/api/hexes/5/keep-alive", {
        method: "POST",
        headers: sameOriginHeaders(),
        body: JSON.stringify({ reason: "refocus_grace" }),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { expiresAt: string; serverNow: string };
    expect(body.expiresAt).toBe("2027-01-01T12:07:00.000Z");
    expect(body.serverNow).toBeTruthy();
    expect(mockKeepAliveOwnedDraftHex).toHaveBeenCalledWith(5, 5, "refocus_grace");
  });

  it("POST /api/hexes/[order]/keep-alive rate-limits excessive requests with 429 and Retry-After", async () => {
    mockGetDraftHexId.mockResolvedValue(5);
    mockKeepAliveOwnedDraftHex.mockResolvedValue({
      status: "ok",
      shouldRevalidateBoard: false,
      hex: {
        id: 5,
        order: 5,
        draft: true,
        touched: false,
        countryCode: "GB",
        trixels: createDefaultTrixels(),
        createdAt: new Date("2027-01-01T12:00:00.000Z"),
        updatedAt: new Date("2027-01-01T12:00:00.000Z"),
        expiresAt: new Date("2027-01-01T12:10:00.000Z"),
      },
    });

    const makeReq = () =>
      new Request("http://localhost:3000/api/hexes/5/keep-alive", {
        method: "POST",
        headers: sameOriginHeaders({ "x-forwarded-for": "203.0.113.42" }),
        body: JSON.stringify({ reason: "activity" }),
      });

    for (let i = 0; i < 30; i++) {
      const res = await keepAliveDraft(makeReq(), {
        params: Promise.resolve({ order: "5" }),
      });
      expect(res.status).toBe(200);
    }

    mockKeepAliveOwnedDraftHex.mockClear();
    const blocked = await keepAliveDraft(makeReq(), {
      params: Promise.resolve({ order: "5" }),
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
    expect(mockKeepAliveOwnedDraftHex).not.toHaveBeenCalled();
  });

  it("DELETE /api/hexes/[order]?onlyIfExpired=true returns 409 when active, preserves cookie on 404, and clears on 200", async () => {
    mockGetDraftHexId.mockResolvedValue(5);
    mockExpireOwnedDraftHex.mockResolvedValue({
      status: "active",
      hex: {
        id: 5,
        order: 5,
        draft: true,
        touched: false,
        countryCode: "GB",
        trixels: createDefaultTrixels(),
        createdAt: new Date("2027-01-01T12:00:00.000Z"),
        updatedAt: new Date("2027-01-01T12:00:00.000Z"),
        expiresAt: new Date("2027-01-01T12:10:00.000Z"),
      },
    });

    const activeRes = await deleteHex(
      new Request("http://localhost:3000/api/hexes/5?onlyIfExpired=true", {
        method: "DELETE",
        headers: sameOriginHeaders(),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );
    expect(activeRes.status).toBe(409);
    expect(activeRes.headers.get("set-cookie")).toBeNull();
    expect(mockRevalidateTag).not.toHaveBeenCalled();

    // A stale tab deleting an older order must NOT wipe a newer draft cookie.
    mockGetDraftHexId.mockResolvedValue(99);
    mockExpireOwnedDraftHex.mockResolvedValue({ status: "not_found" });
    const notFoundRes = await deleteHex(
      new Request("http://localhost:3000/api/hexes/5?onlyIfExpired=true", {
        method: "DELETE",
        headers: sameOriginHeaders(),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers.get("set-cookie")).toBeNull();
    expect(mockRevalidateTag).not.toHaveBeenCalled();

    mockGetDraftHexId.mockResolvedValue(5);
    mockExpireOwnedDraftHex.mockResolvedValue({ status: "deleted" });
    const expiredRes = await deleteHex(
      new Request("http://localhost:3000/api/hexes/5?onlyIfExpired=true", {
        method: "DELETE",
        headers: sameOriginHeaders(),
      }),
      { params: Promise.resolve({ order: "5" }) },
    );
    expect(expiredRes.status).toBe(200);
    expect(expiredRes.headers.get("set-cookie")).toBeNull();
    expect(mockRevalidateTag).toHaveBeenCalledWith("hexes", { expire: 0 });
  });
});
