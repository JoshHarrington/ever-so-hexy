import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultTrixels } from "@/lib/trixels";
import { HexEditor } from "../HexEditor";

const mockPanzoomFactory = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@panzoom/panzoom", () => ({
  default: (...args: unknown[]) => {
    mockPanzoomFactory(...args);
    return {
      zoom: vi.fn(),
      pan: vi.fn(),
      destroy: vi.fn(),
    };
  },
}));

describe("HexEditor", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPanzoomFactory.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("completes draft creation and exits loading state under React StrictMode with a single POST", async () => {
    const draftHex = {
      empty: false as const,
      order: 1,
      draft: true,
      top: 3,
      left: 3,
      createdAt: new Date("2026-12-30T17:00:00.000Z").toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        draftHex,
        layers: [[draftHex]],
        wrapperSize: { width: 12.6, height: 13.7 },
      }),
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <React.StrictMode>
        <HexEditor
          initialLayers={[]}
          initialWrapperSize={{ width: 12.6, height: 13.7 }}
          initialDraftHex={null}
        />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("palette-picker")).toBeInTheDocument();
    });

    expect(screen.queryByRole("status", { name: "Loading hexagons" })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/hexes/draft",
      expect.objectContaining({ method: "POST" }),
    );
    expect(mockPanzoomFactory).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        noBind: true,
        disablePan: true,
        disableZoom: true,
      }),
    );
  });

  it("paints trixels on pointer down/drag and persists changes via PATCH", async () => {
    const draftHex = {
      empty: false as const,
      order: 1,
      draft: true,
      top: 3,
      left: 3,
      createdAt: new Date("2026-12-30T17:00:00.000Z").toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "success" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <HexEditor
        initialLayers={[[draftHex]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftHex}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("palette-picker")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("palette-button--blue-500"));

    const pathA1 = container.querySelector('svg#id-1 path[data-position="a1"]');
    const pathA2 = container.querySelector('svg#id-1 path[data-position="a2"]');
    expect(pathA1).not.toBeNull();
    expect(pathA2).not.toBeNull();

    fireEvent.pointerDown(pathA1!, { pointerId: 1, pointerType: "mouse" });
    fireEvent.pointerMove(pathA2!, { pointerId: 1, pointerType: "mouse" });
    fireEvent.pointerUp(pathA2!, { pointerId: 1, pointerType: "mouse" });

    expect(pathA1).toHaveAttribute("fill", "#3B82F6");
    expect(pathA2).toHaveAttribute("fill", "#3B82F6");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/hexes/1",
        expect.objectContaining({
          method: "PATCH",
        }),
      );
    });

    const patchCall = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/hexes/1",
    );
    const body = JSON.parse(patchCall?.[1]?.body as string) as {
      trixels: Record<string, string>;
    };
    expect(body.trixels.a1).toBe("#3B82F6");
    expect(body.trixels.a2).toBe("#3B82F6");
  });

  it("renders all 21 palette swatches in a non-scrolling 7x3 mobile grid", async () => {
    const draftHex = {
      empty: false as const,
      order: 1,
      draft: true,
      top: 3,
      left: 3,
      createdAt: new Date("2026-12-30T17:00:00.000Z").toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    render(
      <HexEditor
        initialLayers={[[draftHex]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftHex}
      />,
    );

    const picker = await screen.findByTestId("palette-picker");
    const swatches = picker.querySelectorAll('[data-testid^="palette-button--"]');
    expect(swatches).toHaveLength(21);

    const grid = swatches[0]!.parentElement;
    expect(grid).toHaveClass(
      "grid",
      "grid-flow-col",
      "grid-cols-7",
      "grid-rows-3",
      "sm:grid-flow-row",
      "sm:grid-cols-3",
      "sm:grid-rows-none",
    );
    expect(grid).not.toHaveClass("overflow-x-auto");
  });

  it("shows untouched expiry warning in the last 3 minutes and resets via keep-alive", async () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const draftHex = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 2 * 60 * 1000).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: "ok",
        touched: false,
        expiresAt: new Date(baseTime.getTime() + 10 * 60 * 1000).toISOString(),
        serverNow: baseTime.toISOString(),
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <HexEditor
        initialLayers={[[draftHex]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftHex}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "Still working on this hexagon?" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("draft-expiry-countdown")).toHaveTextContent(
      "2 minutes and 0 seconds",
    );
    expect(screen.queryByTestId("expiry-publish-button")).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId("expiry-continue-button"));
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/hexes/1/keep-alive",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ reason: "continue" }),
      }),
    );
    expect(
      screen.queryByRole("dialog", { name: "Still working on this hexagon?" }),
    ).not.toBeInTheDocument();
  });

  it("shows Save and add to grid and muted Delete draft for publishable drafts in warning window", () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const trixels = createDefaultTrixels();
    trixels.a1 = "#FB7185";
    trixels.a2 = "#3B82F6";

    const draftHex = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: true,
      expiresAt: new Date(baseTime.getTime() + 5 * 60 * 1000).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels,
    };

    render(
      <HexEditor
        initialLayers={[[draftHex]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftHex}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "Still working on this hexagon?" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("expiry-continue-button")).toBeInTheDocument();
    expect(screen.getByTestId("expiry-publish-button")).toHaveTextContent(
      "Save and add to grid",
    );
    expect(screen.getByTestId("expiry-delete-button")).toHaveTextContent(
      "Delete draft",
    );
  });

  it("recovers an expired edited draft in a new spot while preserving painted trixels", async () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const trixels = createDefaultTrixels();
    trixels.c5 = "#FB7185";

    const expiredDraft = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: true,
      expiresAt: new Date(baseTime.getTime() + 500).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels,
    };

    const newDraft = {
      empty: false as const,
      order: 2,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 10 * 60 * 1000).toISOString(),
      top: 3,
      left: 10,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/hexes/1?onlyIfExpired=true" && init?.method === "DELETE") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: "deleted", redirectTo: "/" }),
        };
      }
      if (url === "/api/hexes/draft" && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            draftHex: newDraft,
            layers: [[newDraft]],
            wrapperSize: { width: 19.6, height: 13.7 },
            serverNow: baseTime.toISOString(),
          }),
        };
      }
      if (url === "/api/hexes/2" && init?.method === "PATCH") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: "success",
            serverNow: baseTime.toISOString(),
            hex: {
              touched: true,
              expiresAt: new Date(baseTime.getTime() + 30 * 60 * 1000).toISOString(),
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <HexEditor
        initialLayers={[[expiredDraft]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={expiredDraft}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.getByRole("dialog", { name: "Your spot was released" }),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId("expired-recover-button"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const patchCall = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/hexes/2" && call[1]?.method === "PATCH",
    );
    expect(patchCall).toBeDefined();
    const patchBody = JSON.parse(patchCall![1].body as string) as {
      trixels: Record<string, string>;
    };
    expect(patchBody.trixels.c5).toBe("#FB7185");
    expect(
      screen.queryByRole("dialog", { name: "Your spot was released" }),
    ).not.toBeInTheDocument();
    expect(
      container.querySelector('svg#id-2 path[data-position="c5"]'),
    ).toHaveAttribute("fill", "#FB7185");
  });

  it("ignores delayed 404 keep-alive responses from a previous draft generation after recovery", async () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const draftA = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 60_000).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const draftB = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 10 * 60 * 1000).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    let resolveStaleKeepAlive!: (value: Response) => void;
    const staleKeepAlivePromise = new Promise<Response>((resolve) => {
      resolveStaleKeepAlive = resolve;
    });

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/hexes/1/keep-alive" && init?.method === "POST") {
        return staleKeepAlivePromise;
      }
      if (url === "/api/hexes/1?onlyIfExpired=true" && init?.method === "DELETE") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: "deleted", redirectTo: "/" }),
        };
      }
      if (url === "/api/hexes/draft" && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            draftHex: draftB,
            layers: [[draftB]],
            wrapperSize: { width: 12.6, height: 13.7 },
            serverNow: baseTime.toISOString(),
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <HexEditor
        initialLayers={[[draftA]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftA}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    // Trigger keep-alive on Draft A (left pending)
    await act(async () => {
      fireEvent.click(screen.getByTestId("expiry-continue-button"));
      await Promise.resolve();
    });

    // Draft A expires while keep-alive is in flight
    await act(async () => {
      vi.advanceTimersByTime(61_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      screen.getByRole("dialog", { name: "Your spot was released" }),
    ).toBeInTheDocument();

    // Recover into Draft B (even reusing order 1)
    await act(async () => {
      fireEvent.click(screen.getByTestId("expired-restart-button"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      screen.queryByRole("dialog", { name: "Your spot was released" }),
    ).not.toBeInTheDocument();

    // Delayed 404 from Draft A resolves — must NOT mark Draft B expired
    await act(async () => {
      resolveStaleKeepAlive({
        ok: false,
        status: 404,
        json: async () => ({ error: "not found" }),
      } as Response);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.queryByRole("dialog", { name: "Your spot was released" }),
    ).not.toBeInTheDocument();
  });

  it("preserves local edits on recovery even when the first PATCH failed", async () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const untouchedDraft = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 10 * 60 * 1000).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const newDraft = {
      empty: false as const,
      order: 2,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 10 * 60 * 1000).toISOString(),
      top: 3,
      left: 10,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/hexes/1" && init?.method === "PATCH") {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: "expired" }),
        };
      }
      if (url === "/api/hexes/draft" && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            draftHex: newDraft,
            layers: [[newDraft]],
            wrapperSize: { width: 19.6, height: 13.7 },
            serverNow: baseTime.toISOString(),
          }),
        };
      }
      if (url === "/api/hexes/2" && init?.method === "PATCH") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: "success",
            serverNow: baseTime.toISOString(),
            hex: {
              touched: true,
              expiresAt: new Date(baseTime.getTime() + 30 * 60 * 1000).toISOString(),
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <HexEditor
        initialLayers={[[untouchedDraft]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={untouchedDraft}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    const pathC5 = container.querySelector('svg#id-1 path[data-position="c5"]');
    expect(pathC5).not.toBeNull();

    await act(async () => {
      fireEvent.pointerDown(pathC5!, { pointerId: 1, pointerType: "mouse" });
      fireEvent.pointerUp(pathC5!, { pointerId: 1, pointerType: "mouse" });
      await Promise.resolve();
      await Promise.resolve();
    });

    // Server returned 404 on first PATCH -> touched stayed false, yet recovery must keep local paint
    expect(
      screen.getByRole("dialog", { name: "Your spot was released" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/timed out after 10 minutes of inactivity/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("expired-recover-button")).toHaveTextContent(
      "Continue in a new spot",
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId("expired-recover-button"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const patchCall = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/hexes/2" && call[1]?.method === "PATCH",
    );
    expect(patchCall).toBeDefined();
    const patchBody = JSON.parse(patchCall![1].body as string) as {
      trixels: Record<string, string>;
    };
    expect(patchBody.trixels.c5).toBe("#FB7185");
    expect(
      container.querySelector('svg#id-2 path[data-position="c5"]'),
    ).toHaveAttribute("fill", "#FB7185");
  });

  it("moves focus into the expiry warning modal when it opens", () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const draftHex = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 60_000).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    render(
      <HexEditor
        initialLayers={[[draftHex]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftHex}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    const continueBtn = screen.getByTestId("expiry-continue-button");
    expect(continueBtn).toHaveFocus();
  });

  it("opens recovery and stops retrying when conditional expiry DELETE returns 401", async () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const draftHex = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 500).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: "Draft session required" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <HexEditor
        initialLayers={[[draftHex]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftHex}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.getByRole("dialog", { name: "Your spot was released" }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(5000);
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("skips automatic expiry while publish is pending and resets isPublishing on recovery", async () => {
    const baseTime = new Date("2027-01-01T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(baseTime);

    const trixels = createDefaultTrixels();
    trixels.c5 = "#FB7185";
    trixels.b5 = "#3B82F6";

    const draftA = {
      empty: false as const,
      order: 1,
      draft: true,
      touched: true,
      expiresAt: new Date(baseTime.getTime() + 1500).toISOString(),
      top: 3,
      left: 3,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels,
    };

    const draftB = {
      empty: false as const,
      order: 2,
      draft: true,
      touched: false,
      expiresAt: new Date(baseTime.getTime() + 10 * 60 * 1000).toISOString(),
      top: 3,
      left: 10,
      createdAt: baseTime.toISOString(),
      countryCode: "GB",
      trixels: createDefaultTrixels(),
    };

    let resolvePublish!: (value: Response) => void;
    const publishPromise = new Promise<Response>((resolve) => {
      resolvePublish = resolve;
    });

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === "/api/hexes/1/publish" && init?.method === "POST") {
        return publishPromise;
      }
      if (url === "/api/hexes/draft" && init?.method === "POST") {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            draftHex: draftB,
            layers: [[draftB]],
            wrapperSize: { width: 19.6, height: 13.7 },
            serverNow: baseTime.toISOString(),
          }),
        };
      }
      if (url === "/api/hexes/2" && init?.method === "PATCH") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: "success",
            serverNow: baseTime.toISOString(),
            hex: {
              touched: true,
              expiresAt: new Date(baseTime.getTime() + 30 * 60 * 1000).toISOString(),
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <HexEditor
        initialLayers={[[draftA]]}
        initialWrapperSize={{ width: 12.6, height: 13.7 }}
        initialDraftHex={draftA}
        initialServerNow={baseTime.toISOString()}
      />,
    );

    // Start publish just before deadline
    await act(async () => {
      fireEvent.click(screen.getByTestId("expiry-publish-button"));
      await Promise.resolve();
    });

    // Deadline passes while publish is pending -> conditional DELETE must NOT fire
    await act(async () => {
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
      await Promise.resolve();
    });
    const deleteCalls = fetchMock.mock.calls.filter(
      (call) =>
        String(call[0]).includes("onlyIfExpired=true") &&
        call[1]?.method === "DELETE",
    );
    expect(deleteCalls).toHaveLength(0);

    // Publish fails with 404 -> recovery opens -> recovering resets isPublishing
    await act(async () => {
      resolvePublish({
        ok: false,
        status: 404,
        json: async () => ({ error: "not found" }),
      } as Response);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      screen.getByRole("dialog", { name: "Your spot was released" }),
    ).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByTestId("expired-recover-button"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("add-hex-button")).toBeEnabled();
    expect(screen.getByTestId("add-hex-button")).toHaveTextContent(
      "Save and add to grid",
    );
  });
});
