import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ZOOM_LEVEL,
  HEX_ZOOM_LEVEL,
  MAX_ZOOM_LEVEL,
  MIN_ZOOM_LEVEL,
} from "@/lib/constants";
import {
  HEX_SYNC_ACTIVE_INTERVAL_MS,
  HEX_SYNC_VISIBILITY_MIN_GAP_MS,
} from "@/lib/hex-sync";
import { createDefaultTrixels } from "@/lib/trixels";
import { HomeCanvas } from "../HomeCanvas";

const panzoomState = {
  scale: 1,
  pan: { x: 0, y: 0 },
};

const mockZoom = vi.fn((scale: number) => {
  panzoomState.scale = scale;
});
const mockZoomIn = vi.fn(() => {
  panzoomState.scale = Math.min(MAX_ZOOM_LEVEL, panzoomState.scale + 0.2);
});
const mockZoomOut = vi.fn(() => {
  panzoomState.scale = Math.max(MIN_ZOOM_LEVEL, panzoomState.scale - 0.2);
});
const mockPan = vi.fn((x: number, y: number) => {
  panzoomState.pan = { x, y };
});
const mockGetScale = vi.fn(() => panzoomState.scale);
const mockGetPan = vi.fn(() => ({ ...panzoomState.pan }));

vi.mock("@panzoom/panzoom", () => ({
  default: () => ({
    zoom: mockZoom,
    zoomIn: mockZoomIn,
    zoomOut: mockZoomOut,
    zoomWithWheel: vi.fn(),
    pan: mockPan,
    getScale: mockGetScale,
    getPan: mockGetPan,
    destroy: vi.fn(),
  }),
}));

function dispatchPointerEvent(
  target: EventTarget,
  type: "pointerdown" | "pointermove" | "pointerup",
  init: {
    pointerId: number;
    pointerType?: string;
    clientX: number;
    clientY: number;
    button?: number;
  },
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: init.pointerId },
    pointerType: { value: init.pointerType ?? "touch" },
    clientX: { value: init.clientX },
    clientY: { value: init.clientY },
    button: { value: init.button ?? 0 },
  });
  act(() => {
    target.dispatchEvent(event);
  });
}

describe("HomeCanvas", () => {
  const sampleHex = {
    empty: false as const,
    order: 1,
    draft: false,
    top: 3,
    left: 3,
    createdAt: new Date("2026-12-30T17:00:00.000Z").toISOString(),
    countryCode: "GB",
    trixels: createDefaultTrixels(),
  };

  const secondHex = {
    empty: false as const,
    order: 2,
    draft: false,
    top: 3,
    left: 10,
    createdAt: new Date("2026-12-30T17:05:00.000Z").toISOString(),
    countryCode: "US",
    trixels: createDefaultTrixels(),
  };

  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    panzoomState.scale = 1;
    panzoomState.pan = { x: 0, y: 0 };
    mockZoom.mockClear();
    mockZoomIn.mockClear();
    mockZoomOut.mockClear();
    mockPan.mockClear();
    mockGetScale.mockClear();
    mockGetPan.mockClear();
  });

  async function renderAndFocusFirstHex() {
    const utils = render(
      <HomeCanvas
        layers={[[sampleHex, secondHex]]}
        hexWrapperSize={{ width: 20, height: 13.7 }}
      />,
    );

    const hideInfoButton = await screen.findByRole("button", {
      name: "Hide info",
    });
    fireEvent.click(hideInfoButton);

    const hex1 = utils.container.querySelector("svg#id-1");
    const hex2 = utils.container.querySelector("svg#id-2");
    expect(hex1).not.toBeNull();
    expect(hex2).not.toBeNull();

    fireEvent.click(hex1!);

    await waitFor(() => {
      expect(window.location.hash).toBe("#1");
      expect(hex2).toHaveClass("opacity-50");
      expect(
        screen.getByRole("button", { name: "Zoom out" }),
      ).toBeInTheDocument();
      expect(screen.getByText("#1")).toBeInTheDocument();
      expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
    });

    const parent =
      utils.container.querySelector('[data-testid="hex-wrapper"]')
        ?.parentElement ?? null;
    expect(parent).not.toBeNull();

    return { ...utils, hex1: hex1!, hex2: hex2!, parent: parent! };
  }

  it("places top-bar tooltips below buttons on mobile and above on desktop with edge-safe alignment", async () => {
    const { container } = render(
      <HomeCanvas
        layers={[[sampleHex]]}
        hexWrapperSize={{ width: 12.6, height: 13.7 }}
      />,
    );

    const hideInfoButton = await screen.findByRole("button", {
      name: "Hide info",
    });
    const hideInfoTooltip = hideInfoButton.parentElement?.querySelector(
      '[role="tooltip"]',
    );
    expect(hideInfoTooltip).toHaveClass("right-0");

    // Dismiss info card so top-bar actions appear
    fireEvent.click(hideInfoButton);

    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: "Create Hexagon" }),
      ).toBeInTheDocument();
    });

    const createLink = screen.getByRole("link", { name: "Create Hexagon" });
    const createTooltip = createLink.parentElement?.querySelector(
      '[role="tooltip"]',
    );
    expect(createTooltip).toHaveClass(
      "top-full",
      "sm:bottom-full",
      "left-1/2",
      "-translate-x-1/2",
    );

    const showInfoButton = screen.getByRole("button", { name: "Show info" });
    const showInfoTooltip = showInfoButton.parentElement?.querySelector(
      '[role="tooltip"]',
    );
    expect(showInfoTooltip).toHaveClass(
      "top-full",
      "sm:bottom-full",
      "right-0",
    );

    // Click the hex to show the Zoom out button as well
    const hexSvg = container.querySelector("svg#id-1");
    expect(hexSvg).not.toBeNull();
    fireEvent.click(hexSvg!);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Zoom out" }),
      ).toBeInTheDocument();
    });

    const zoomOutButton = screen.getByRole("button", { name: "Zoom out" });
    const zoomOutTooltip = zoomOutButton.parentElement?.querySelector(
      '[role="tooltip"]',
    );
    expect(zoomOutTooltip).toHaveClass(
      "top-full",
      "sm:bottom-full",
      "left-0",
    );
  });

  it("clears focus on wheel zoom-out without resetting zoom, while keeping focus on zoom-in", async () => {
    const { hex2, parent } = await renderAndFocusFirstHex();

    // Zoom in via wheel should keep focus
    fireEvent.wheel(parent, { deltaY: -100, clientX: 300, clientY: 200 });
    expect(window.location.hash).toBe("#1");
    expect(hex2).toHaveClass("opacity-50");
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();
    const zoomedInScale = panzoomState.scale;
    expect(zoomedInScale).toBeGreaterThan(HEX_ZOOM_LEVEL);

    // Zoom out via wheel should immediately clear focus without resetting zoom
    fireEvent.wheel(parent, { deltaY: 100, clientX: 300, clientY: 200 });

    await waitFor(() => {
      expect(window.location.hash).toBe("");
      expect(hex2).toHaveClass("opacity-100");
      expect(hex2).not.toHaveClass("opacity-50");
      expect(
        screen.queryByRole("button", { name: "Zoom out" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("#1")).not.toBeInTheDocument();
    });

    expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
    expect(panzoomState.scale).not.toBeCloseTo(DEFAULT_ZOOM_LEVEL, 1);
  });

  it("clears focus on ctrl+wheel pinch-out without resetting zoom, while keeping focus on pinch-in", async () => {
    const { hex2, parent } = await renderAndFocusFirstHex();

    // Trackpad pinch-in keeps focus
    fireEvent.wheel(parent, {
      deltaY: -20,
      ctrlKey: true,
      clientX: 300,
      clientY: 200,
    });
    expect(window.location.hash).toBe("#1");
    expect(hex2).toHaveClass("opacity-50");
    expect(panzoomState.scale).toBeGreaterThan(HEX_ZOOM_LEVEL);

    // Trackpad pinch-out immediately clears focus without resetting zoom
    fireEvent.wheel(parent, {
      deltaY: 20,
      ctrlKey: true,
      clientX: 300,
      clientY: 200,
    });

    await waitFor(() => {
      expect(window.location.hash).toBe("");
      expect(hex2).toHaveClass("opacity-100");
      expect(hex2).not.toHaveClass("opacity-50");
      expect(
        screen.queryByRole("button", { name: "Zoom out" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("#1")).not.toBeInTheDocument();
    });

    expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
    expect(panzoomState.scale).not.toBeCloseTo(DEFAULT_ZOOM_LEVEL, 1);
  });

  it("clears focus on two-finger touch pinch-out without resetting zoom, while keeping focus on pinch-in", async () => {
    const { hex2, parent } = await renderAndFocusFirstHex();

    dispatchPointerEvent(parent, "pointerdown", {
      pointerId: 1,
      clientX: 200,
      clientY: 300,
    });
    dispatchPointerEvent(parent, "pointerdown", {
      pointerId: 2,
      clientX: 300,
      clientY: 300,
    });

    // Spread fingers apart (zoom in) keeps focus
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 1,
      clientX: 190,
      clientY: 300,
    });
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 2,
      clientX: 310,
      clientY: 300,
    });

    expect(window.location.hash).toBe("#1");
    expect(hex2).toHaveClass("opacity-50");
    expect(panzoomState.scale).toBeGreaterThan(HEX_ZOOM_LEVEL);

    // Pinch fingers closer (zoom out) clears focus without resetting zoom
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 1,
      clientX: 210,
      clientY: 300,
    });

    await waitFor(() => {
      expect(window.location.hash).toBe("");
      expect(hex2).toHaveClass("opacity-100");
      expect(hex2).not.toHaveClass("opacity-50");
      expect(
        screen.queryByRole("button", { name: "Zoom out" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("#1")).not.toBeInTheDocument();
    });

    expect(panzoomState.scale).toBeGreaterThan(3);
    expect(panzoomState.scale).not.toBeCloseTo(DEFAULT_ZOOM_LEVEL, 1);

    dispatchPointerEvent(window, "pointerup", {
      pointerId: 1,
      clientX: 210,
      clientY: 300,
    });
    dispatchPointerEvent(window, "pointerup", {
      pointerId: 2,
      clientX: 310,
      clientY: 300,
    });
  });

  it("clears focus on Ctrl/Cmd+- keyboard zoom-out without resetting view", async () => {
    const { hex2 } = await renderAndFocusFirstHex();
    mockZoom.mockClear();

    fireEvent.keyDown(window, { key: "-", ctrlKey: true });

    await waitFor(() => {
      expect(window.location.hash).toBe("");
      expect(hex2).toHaveClass("opacity-100");
      expect(hex2).not.toHaveClass("opacity-50");
      expect(
        screen.queryByRole("button", { name: "Zoom out" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("#1")).not.toBeInTheDocument();
    });

    expect(mockZoomOut).toHaveBeenCalledTimes(1);
    expect(mockZoom).not.toHaveBeenCalled();
    expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL - 0.2, 4);
  });

  it("clears focus on mobile single-finger touch drag without resetting zoom, while ignoring tiny jitter", async () => {
    const { hex2, parent } = await renderAndFocusFirstHex();
    const panBeforeDrag = { ...panzoomState.pan };

    dispatchPointerEvent(parent, "pointerdown", {
      pointerId: 1,
      pointerType: "touch",
      clientX: 200,
      clientY: 300,
    });

    // Tiny jitter (< 3px) keeps focus
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 1,
      pointerType: "touch",
      clientX: 202,
      clientY: 300,
    });
    expect(window.location.hash).toBe("#1");
    expect(hex2).toHaveClass("opacity-50");
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeInTheDocument();

    // Dragging away (>= 3px) immediately clears focus while panning and keeping zoom
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 1,
      pointerType: "touch",
      clientX: 160,
      clientY: 260,
    });

    await waitFor(() => {
      expect(window.location.hash).toBe("");
      expect(hex2).toHaveClass("opacity-100");
      expect(hex2).not.toHaveClass("opacity-50");
      expect(
        screen.queryByRole("button", { name: "Zoom out" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("#1")).not.toBeInTheDocument();
    });

    expect(panzoomState.pan.x).toBeLessThan(panBeforeDrag.x);
    expect(panzoomState.pan.y).toBeLessThan(panBeforeDrag.y);
    expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
    expect(panzoomState.scale).not.toBeCloseTo(DEFAULT_ZOOM_LEVEL, 1);

    dispatchPointerEvent(window, "pointerup", {
      pointerId: 1,
      pointerType: "touch",
      clientX: 160,
      clientY: 260,
    });
  });

  it("clears focus on mobile pure two-finger pan without resetting zoom", async () => {
    const { hex2, parent } = await renderAndFocusFirstHex();
    const panBefore = { ...panzoomState.pan };

    dispatchPointerEvent(parent, "pointerdown", {
      pointerId: 1,
      pointerType: "touch",
      clientX: 200,
      clientY: 300,
    });
    dispatchPointerEvent(parent, "pointerdown", {
      pointerId: 2,
      pointerType: "touch",
      clientX: 300,
      clientY: 300,
    });

    // Shift both fingers equally (pure pan, same finger distance)
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 1,
      pointerType: "touch",
      clientX: 190,
      clientY: 300,
    });
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 2,
      pointerType: "touch",
      clientX: 290,
      clientY: 300,
    });

    await waitFor(() => {
      expect(window.location.hash).toBe("");
      expect(hex2).toHaveClass("opacity-100");
      expect(hex2).not.toHaveClass("opacity-50");
      expect(
        screen.queryByRole("button", { name: "Zoom out" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("#1")).not.toBeInTheDocument();
    });

    expect(panzoomState.pan.x).toBeLessThan(panBefore.x);
    expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
    expect(panzoomState.scale).not.toBeCloseTo(DEFAULT_ZOOM_LEVEL, 1);

    dispatchPointerEvent(window, "pointerup", {
      pointerId: 1,
      pointerType: "touch",
      clientX: 190,
      clientY: 300,
    });
    dispatchPointerEvent(window, "pointerup", {
      pointerId: 2,
      pointerType: "touch",
      clientX: 290,
      clientY: 300,
    });
  });

  it("clears focus on desktop mouse drag without resetting zoom, while ignoring tiny jitter", async () => {
    const { hex2, parent } = await renderAndFocusFirstHex();
    const panBefore = { ...panzoomState.pan };

    dispatchPointerEvent(parent, "pointerdown", {
      pointerId: 1,
      pointerType: "mouse",
      clientX: 300,
      clientY: 300,
      button: 0,
    });

    // Tiny mouse jitter (< 3px) keeps focus
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 1,
      pointerType: "mouse",
      clientX: 302,
      clientY: 300,
      button: 0,
    });
    expect(window.location.hash).toBe("#1");
    expect(hex2).toHaveClass("opacity-50");
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();

    // Dragging away (>= 3px) clears focus while panning and keeping zoom
    dispatchPointerEvent(window, "pointermove", {
      pointerId: 1,
      pointerType: "mouse",
      clientX: 220,
      clientY: 240,
      button: 0,
    });
    dispatchPointerEvent(window, "pointerup", {
      pointerId: 1,
      pointerType: "mouse",
      clientX: 220,
      clientY: 240,
      button: 0,
    });

    await waitFor(() => {
      expect(window.location.hash).toBe("");
      expect(hex2).toHaveClass("opacity-100");
      expect(hex2).not.toHaveClass("opacity-50");
      expect(
        screen.queryByRole("button", { name: "Zoom out" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByText("#1")).not.toBeInTheDocument();
    });

    expect(panzoomState.pan.x).toBeLessThan(panBefore.x);
    expect(panzoomState.pan.y).toBeLessThan(panBefore.y);
    expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
    expect(panzoomState.scale).not.toBeCloseTo(DEFAULT_ZOOM_LEVEL, 1);
  });

  it("renders Josh Harrington as plain text and links Sam Lester to samlester.net", async () => {
    render(
      <HomeCanvas
        layers={[[sampleHex]]}
        hexWrapperSize={{ width: 12.6, height: 13.7 }}
      />,
    );

    await screen.findByRole("heading", { name: "Ever So Hexy" });

    const joshLabel = screen.getByText("Josh Harrington");
    expect(joshLabel).toBeInTheDocument();
    expect(joshLabel.closest("a")).toBeNull();
    expect(
      screen.queryByRole("link", { name: /Josh Harrington/i }),
    ).not.toBeInTheDocument();

    const samLink = screen.getByRole("link", { name: "Sam Lester" });
    expect(samLink).toHaveAttribute("href", "https://www.samlester.net/");
    expect(samLink).toHaveAttribute("target", "_blank");
    expect(samLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  describe("live syncing", () => {
    const originalFetch = global.fetch;
    let mockFetch: ReturnType<typeof vi.fn>;

    function setVisibilityState(state: DocumentVisibilityState) {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => state,
      });
    }

    beforeEach(() => {
      vi.useFakeTimers();
      mockFetch = vi.fn();
      global.fetch = mockFetch as unknown as typeof fetch;
      setVisibilityState("visible");
    });

    afterEach(() => {
      vi.useRealTimers();
      global.fetch = originalFetch;
      setVisibilityState("visible");
    });

    async function flushSync(ms: number) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    }

    it("sends If-None-Match from initialEtag and leaves view untouched on 304", async () => {
      mockFetch.mockResolvedValue(
        new Response(null, { status: 304, headers: { ETag: '"etag-v1"' } }),
      );

      render(
        <HomeCanvas
          layers={[[sampleHex, secondHex]]}
          hexWrapperSize={{ width: 20, height: 13.7 }}
          initialEtag='"etag-v1"'
        />,
      );

      await flushSync(50);
      const zoomCallsBeforeSync = mockZoom.mock.calls.length;
      const panCallsBeforeSync = mockPan.mock.calls.length;

      await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/hexes",
        expect.objectContaining({
          method: "GET",
          cache: "no-store",
          headers: expect.objectContaining({
            "If-None-Match": '"etag-v1"',
          }),
        }),
      );
      expect(mockZoom.mock.calls.length).toBe(zoomCallsBeforeSync);
      expect(mockPan.mock.calls.length).toBe(panCallsBeforeSync);
    });

    it("renders newly published hex without resetting zoom and focuses it via the pill", async () => {
      const thirdTrixels = createDefaultTrixels();
      thirdTrixels.a1 = "#3B82F6";
      const thirdHex = {
        empty: false as const,
        order: 3,
        draft: false,
        top: 9,
        left: 6.5,
        createdAt: new Date("2026-12-30T17:10:00.000Z").toISOString(),
        countryCode: "DE",
        trixels: thirdTrixels,
      };

      mockFetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            layers: [[sampleHex, secondHex, thirdHex]],
            wrapperSize: { width: 20, height: 19.7 },
            etag: '"etag-v2"',
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              ETag: '"etag-v2"',
            },
          },
        ),
      );

      const { container } = render(
        <HomeCanvas
          layers={[[sampleHex, secondHex]]}
          hexWrapperSize={{ width: 20, height: 13.7 }}
          initialEtag='"etag-v1"'
        />,
      );

      await flushSync(50);

      // Zoom in manually before sync arrives
      const parent = container.querySelector('[data-testid="hex-wrapper"]')?.parentElement;
      expect(parent).not.toBeNull();
      fireEvent.wheel(parent!, { deltaY: -100, clientX: 300, clientY: 200 });
      const zoomedScale = panzoomState.scale;
      expect(zoomedScale).toBeGreaterThan(DEFAULT_ZOOM_LEVEL);
      mockZoom.mockClear();
      mockPan.mockClear();

      await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS);

      expect(container.querySelector("svg#id-3")).not.toBeNull();
      expect(panzoomState.scale).toBeCloseTo(zoomedScale, 4);
      expect(mockZoom).not.toHaveBeenCalled();
      expect(mockPan).not.toHaveBeenCalled();

      const badgeButton = screen.getByRole("button", {
        name: "New hexagon",
      });
      expect(badgeButton).toBeInTheDocument();
      expect(badgeButton).toHaveTextContent("");
      expect(
        badgeButton.querySelector('span[aria-hidden="true"]'),
      ).toBeInTheDocument();
      expect(screen.queryByText("View")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", {
          name: "Dismiss new hexagon notification",
        }),
      ).not.toBeInTheDocument();
      const tooltip = badgeButton.parentElement?.querySelector(
        '[role="tooltip"]',
      );
      expect(tooltip).toHaveTextContent("New hexagon");
      expect(tooltip).toHaveClass("top-full", "right-0");
      expect(badgeButton.parentElement?.parentElement).toHaveClass(
        "fixed",
        "top-0",
        "right-0",
      );

      fireEvent.click(badgeButton);
      await flushSync(50);

      expect(window.location.hash).toBe("#3");
      expect(
        screen.queryByRole("button", { name: "New hexagon" }),
      ).not.toBeInTheDocument();
    });

    it("transitions a draft placeholder into a published hex and announces it", async () => {
      const draftHex = {
        empty: false as const,
        order: 3,
        draft: true as const,
        top: 9,
        left: 6.5,
      };
      const publishedTrixels = createDefaultTrixels();
      publishedTrixels.b2 = "#FB7185";
      const publishedHex = {
        empty: false as const,
        order: 3,
        draft: false,
        top: 9,
        left: 6.5,
        createdAt: new Date("2026-12-30T17:12:00.000Z").toISOString(),
        countryCode: "FR",
        trixels: publishedTrixels,
      };

      mockFetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            layers: [[sampleHex, secondHex, publishedHex]],
            wrapperSize: { width: 20, height: 19.7 },
            etag: '"etag-v2"',
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              ETag: '"etag-v2"',
            },
          },
        ),
      );

      const { container } = render(
        <HomeCanvas
          layers={[[sampleHex, secondHex, draftHex]]}
          hexWrapperSize={{ width: 20, height: 19.7 }}
          initialEtag='"etag-v1"'
        />,
      );

      await flushSync(50);
      expect(
        container.querySelector('svg#id-3 path[fill="#FB7185"]'),
      ).toBeNull();

      await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS);

      expect(
        container.querySelector('svg#id-3 path[fill="#FB7185"]'),
      ).not.toBeNull();
      expect(
        screen.getByRole("button", { name: "New hexagon" }),
      ).toBeInTheDocument();
    });

    it("clears focus without resetting zoom when the focused hex is removed by sync", async () => {
      mockFetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            layers: [[sampleHex]],
            wrapperSize: { width: 12.6, height: 13.7 },
            etag: '"etag-v2"',
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              ETag: '"etag-v2"',
            },
          },
        ),
      );

      const { container } = render(
        <HomeCanvas
          layers={[[sampleHex, secondHex]]}
          hexWrapperSize={{ width: 20, height: 13.7 }}
          initialEtag='"etag-v1"'
        />,
      );

      await flushSync(50);
      fireEvent.click(screen.getByRole("button", { name: "Hide info" }));
      fireEvent.click(container.querySelector("svg#id-2")!);
      await flushSync(50);

      expect(window.location.hash).toBe("#2");
      expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
      mockZoom.mockClear();

      await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS);

      expect(container.querySelector("svg#id-2")).toBeNull();
      expect(window.location.hash).toBe("");
      expect(panzoomState.scale).toBeCloseTo(HEX_ZOOM_LEVEL, 4);
      expect(mockZoom).not.toHaveBeenCalled();
    });

    it("pauses polling when hidden and syncs immediately when returning after min gap", async () => {
      mockFetch.mockResolvedValue(
        new Response(null, { status: 304, headers: { ETag: '"etag-v1"' } }),
      );

      render(
        <HomeCanvas
          layers={[[sampleHex]]}
          hexWrapperSize={{ width: 12.6, height: 13.7 }}
          initialEtag='"etag-v1"'
        />,
      );

      await flushSync(50);

      setVisibilityState("hidden");
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });

      await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS * 3);
      expect(mockFetch).not.toHaveBeenCalled();

      setVisibilityState("visible");
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await flushSync(HEX_SYNC_VISIBILITY_MIN_GAP_MS > 0 ? 10 : 0);

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it("renders a compact circular badge in the mobile top bar instead of the desktop pill", async () => {
      const originalInnerWidth = window.innerWidth;
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        writable: true,
        value: 390,
      });

      try {
        const thirdTrixels = createDefaultTrixels();
        thirdTrixels.a1 = "#3B82F6";
        const thirdHex = {
          empty: false as const,
          order: 3,
          draft: false,
          top: 9,
          left: 6.5,
          createdAt: new Date("2026-12-30T17:10:00.000Z").toISOString(),
          countryCode: "DE",
          trixels: thirdTrixels,
        };

        mockFetch.mockResolvedValue(
          new Response(
            JSON.stringify({
              layers: [[sampleHex, secondHex, thirdHex]],
              wrapperSize: { width: 20, height: 19.7 },
              etag: '"etag-v2"',
            }),
            {
              status: 200,
              headers: {
                "Content-Type": "application/json",
                ETag: '"etag-v2"',
              },
            },
          ),
        );

        render(
          <HomeCanvas
            layers={[[sampleHex, secondHex]]}
            hexWrapperSize={{ width: 20, height: 13.7 }}
            initialEtag='"etag-v1"'
          />,
        );

        await flushSync(50);
        fireEvent.click(screen.getByRole("button", { name: "Hide info" }));
        await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS);

        const badgeButton = screen.getByRole("button", {
          name: "New hexagon",
        });
        expect(badgeButton).toBeInTheDocument();
        expect(badgeButton).toHaveTextContent("");
        expect(
          badgeButton.querySelector('span[aria-hidden="true"]'),
        ).toBeInTheDocument();
        expect(screen.queryByText("View")).not.toBeInTheDocument();
        expect(
          screen.queryByRole("button", {
            name: "Dismiss new hexagon notification",
          }),
        ).not.toBeInTheDocument();

        const createLink = screen.getByRole("link", { name: "Create Hexagon" });
        const showInfoButton = screen.getByRole("button", {
          name: "Show info",
        });
        expect(badgeButton.parentElement?.parentElement).toBe(
          createLink.parentElement?.parentElement,
        );
        expect(badgeButton.parentElement?.parentElement).toBe(
          showInfoButton.parentElement?.parentElement,
        );

        fireEvent.click(badgeButton);
        await flushSync(50);

        expect(window.location.hash).toBe("#3");
        expect(
          screen.queryByRole("button", { name: "New hexagon" }),
        ).not.toBeInTheDocument();
      } finally {
        Object.defineProperty(window, "innerWidth", {
          configurable: true,
          writable: true,
          value: originalInnerWidth,
        });
      }
    });

    it("auto-dismisses notification when user pans and zooms onto the new hex (desktop)", async () => {
      const originalInnerWidth = window.innerWidth;
      const originalInnerHeight = window.innerHeight;
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        writable: true,
        value: 1280,
      });
      Object.defineProperty(window, "innerHeight", {
        configurable: true,
        writable: true,
        value: 720,
      });

      const thirdTrixels = createDefaultTrixels();
      thirdTrixels.a1 = "#3B82F6";
      const thirdHex = {
        empty: false as const,
        order: 3,
        draft: false,
        top: 9,
        left: 6.5,
        createdAt: new Date("2026-12-30T17:10:00.000Z").toISOString(),
        countryCode: "DE",
        trixels: thirdTrixels,
      };

      mockFetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            layers: [[sampleHex, secondHex, thirdHex]],
            wrapperSize: { width: 20, height: 19.7 },
            etag: '"etag-v2"',
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              ETag: '"etag-v2"',
            },
          },
        ),
      );

      try {
        const { container } = render(
          <HomeCanvas
            layers={[[sampleHex, secondHex]]}
            hexWrapperSize={{ width: 20, height: 13.7 }}
            initialEtag='"etag-v1"'
          />,
        );

        await flushSync(50);
        await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS);

        const hex3 = container.querySelector("svg#id-3")!;
        expect(hex3).not.toBeNull();
        expect(
          screen.getByRole("button", { name: "New hexagon" }),
        ).toBeInTheDocument();

        // Zoomed in, but hex #3 is off-center -> notification stays
        panzoomState.scale = HEX_ZOOM_LEVEL;
        vi.spyOn(hex3, "getBoundingClientRect").mockReturnValue({
          left: 950,
          top: 150,
          right: 1370,
          bottom: 640,
          width: 420,
          height: 490,
          x: 950,
          y: 150,
          toJSON: () => ({}),
        });
        const wrapper = container.querySelector('[data-testid="hex-wrapper"]')!;
        act(() => {
          wrapper.dispatchEvent(new Event("panzoompan"));
        });
        await flushSync(50);
        expect(
          screen.getByRole("button", { name: "New hexagon" }),
        ).toBeInTheDocument();

        // Pan onto hex #3 (centered at >= 75% of target zoom) -> auto-dismisses
        panzoomState.scale = HEX_ZOOM_LEVEL * 0.8;
        vi.spyOn(hex3, "getBoundingClientRect").mockReturnValue({
          left: 430,
          top: 110,
          right: 850,
          bottom: 600,
          width: 420,
          height: 490,
          x: 430,
          y: 110,
          toJSON: () => ({}),
        });
        act(() => {
          wrapper.dispatchEvent(new Event("panzoompan"));
        });
        await flushSync(50);

        expect(
          screen.queryByRole("button", { name: "New hexagon" }),
        ).not.toBeInTheDocument();
      } finally {
        Object.defineProperty(window, "innerWidth", {
          configurable: true,
          writable: true,
          value: originalInnerWidth,
        });
        Object.defineProperty(window, "innerHeight", {
          configurable: true,
          writable: true,
          value: originalInnerHeight,
        });
      }
    });

    it("auto-dismisses notification when user zooms onto the new hex on mobile", async () => {
      const originalInnerWidth = window.innerWidth;
      const originalInnerHeight = window.innerHeight;
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        writable: true,
        value: 390,
      });
      Object.defineProperty(window, "innerHeight", {
        configurable: true,
        writable: true,
        value: 844,
      });

      const thirdTrixels = createDefaultTrixels();
      thirdTrixels.a1 = "#3B82F6";
      const thirdHex = {
        empty: false as const,
        order: 3,
        draft: false,
        top: 9,
        left: 6.5,
        createdAt: new Date("2026-12-30T17:10:00.000Z").toISOString(),
        countryCode: "DE",
        trixels: thirdTrixels,
      };

      mockFetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            layers: [[sampleHex, secondHex, thirdHex]],
            wrapperSize: { width: 20, height: 19.7 },
            etag: '"etag-v2"',
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              ETag: '"etag-v2"',
            },
          },
        ),
      );

      try {
        const { container } = render(
          <HomeCanvas
            layers={[[sampleHex, secondHex]]}
            hexWrapperSize={{ width: 20, height: 13.7 }}
            initialEtag='"etag-v1"'
          />,
        );

        await flushSync(50);
        await flushSync(HEX_SYNC_ACTIVE_INTERVAL_MS);

        const hex3 = container.querySelector("svg#id-3")!;
        expect(
          screen.getByRole("button", { name: "New hexagon" }),
        ).toBeInTheDocument();

        // Mobile targetZoom is 3 -> scale 2.3 (>= 75%) centered dismisses badge
        panzoomState.scale = 2.3;
        vi.spyOn(hex3, "getBoundingClientRect").mockReturnValue({
          left: 35,
          top: 232,
          right: 355,
          bottom: 612,
          width: 320,
          height: 380,
          x: 35,
          y: 232,
          toJSON: () => ({}),
        });
        const wrapper = container.querySelector('[data-testid="hex-wrapper"]')!;
        act(() => {
          wrapper.dispatchEvent(
            new CustomEvent("panzoomzoom", { detail: { scale: 2.3 } }),
          );
        });
        await flushSync(50);

        expect(
          screen.queryByRole("button", { name: "New hexagon" }),
        ).not.toBeInTheDocument();
      } finally {
        Object.defineProperty(window, "innerWidth", {
          configurable: true,
          writable: true,
          value: originalInnerWidth,
        });
        Object.defineProperty(window, "innerHeight", {
          configurable: true,
          writable: true,
          value: originalInnerHeight,
        });
      }
    });
  });
});
