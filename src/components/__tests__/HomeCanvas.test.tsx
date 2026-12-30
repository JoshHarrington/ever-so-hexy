import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultTrixels } from "@/lib/trixels";
import { HomeCanvas } from "../HomeCanvas";

vi.mock("@panzoom/panzoom", () => ({
  default: () => ({
    zoom: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    zoomWithWheel: vi.fn(),
    pan: vi.fn(),
    destroy: vi.fn(),
  }),
}));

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

  beforeEach(() => {
    window.history.replaceState(null, "", "/");
  });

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
});
