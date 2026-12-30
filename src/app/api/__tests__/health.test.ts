import { beforeEach, describe, expect, it, vi } from "vitest";

const mockExecute = vi.fn();

vi.mock("@/db", () => ({
  getDb: () => ({
    execute: (...args: unknown[]) => mockExecute(...args),
  }),
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 200 with ok status and no-store header when database responds", async () => {
    mockExecute.mockResolvedValue({ rows: [{ "?column?": 1 }] });

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({ status: "ok", database: "ok" });
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it("returns 503 without leaking error details when database query fails", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockExecute.mockRejectedValue(
      new Error("connection refused: postgres://secret@db.internal:5432/app"),
    );

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({ status: "error", database: "unreachable" });
    expect(JSON.stringify(body)).not.toContain("secret");
    expect(JSON.stringify(body)).not.toContain("connection refused");

    consoleSpy.mockRestore();
  });
});
