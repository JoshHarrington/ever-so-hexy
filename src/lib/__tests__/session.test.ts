import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createAdminSessionToken,
  createDraftSessionToken,
  verifyAdminCredentials,
  verifyToken,
} from "../session";

describe("session tokens and credentials", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.SESSION_SECRET = "test-session-secret-that-is-at-least-32-chars-long";
    process.env.ADMIN_USERNAME = "admin";
    process.env.ADMIN_PASSWORD = "super-secret-password";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("signs and verifies valid draft tokens", () => {
    const token = createDraftSessionToken(42);
    const verified = verifyToken<{ kind: string; hexId: number; exp: number }>(token);
    expect(verified?.kind).toBe("draft");
    expect(verified?.hexId).toBe(42);
  });

  it("signs and verifies valid admin tokens", () => {
    const token = createAdminSessionToken("admin");
    const verified = verifyToken<{ kind: string; username: string; exp: number }>(token);
    expect(verified?.kind).toBe("admin");
    expect(verified?.username).toBe("admin");
  });

  it("rejects tampered tokens", () => {
    const token = createDraftSessionToken(42);
    const tampered = `${token.slice(0, -2)}xx`;
    expect(verifyToken(tampered)).toBeNull();
  });

  it("rejects tokens signed with a different secret", () => {
    const token = createDraftSessionToken(42);
    process.env.SESSION_SECRET = "another-completely-different-secret-over-32-chars";
    expect(verifyToken(token)).toBeNull();
  });

  it("verifies admin credentials securely and fails closed when unconfigured", () => {
    expect(verifyAdminCredentials("admin", "super-secret-password")).toEqual({
      ok: true,
      username: "admin",
    });
    expect(verifyAdminCredentials("admin", "wrong")).toEqual({
      ok: false,
      misconfigured: false,
    });

    delete process.env.ADMIN_PASSWORD;
    expect(verifyAdminCredentials("admin", "super-secret-password")).toEqual({
      ok: false,
      misconfigured: true,
    });
  });
});
