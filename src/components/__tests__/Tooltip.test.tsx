import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tooltip } from "../Tooltip";

describe("Tooltip", () => {
  it("uses top center placement and viewport-safe wrapping by default", () => {
    render(
      <Tooltip content="Use at least three colours to enable saving">
        <button type="button">Save</button>
      </Tooltip>,
    );

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveClass(
      "bottom-full",
      "mb-2",
      "left-1/2",
      "-translate-x-1/2",
      "w-max",
      "max-w-[calc(100vw-2rem)]",
      "whitespace-normal",
      "text-center",
    );
    expect(tooltip).not.toHaveClass("whitespace-nowrap");
  });

  it("supports responsive placement overrides and edge alignments", () => {
    const { rerender } = render(
      <Tooltip
        content="Zoom out"
        placement="bottom"
        smPlacement="top"
        align="start"
      >
        <button type="button">Zoom out</button>
      </Tooltip>,
    );

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveClass(
      "top-full",
      "mt-2",
      "sm:top-auto",
      "sm:bottom-full",
      "sm:mt-0",
      "sm:mb-2",
      "left-0",
    );

    rerender(
      <Tooltip
        content="Create Hexagon"
        placement="bottom"
        smPlacement="top"
        align="center"
      >
        <button type="button">Create</button>
      </Tooltip>,
    );
    expect(tooltip).toHaveClass(
      "top-full",
      "sm:bottom-full",
      "left-1/2",
      "-translate-x-1/2",
    );

    rerender(
      <Tooltip
        content="Show info"
        placement="bottom"
        smPlacement="top"
        align="end"
      >
        <button type="button">Info</button>
      </Tooltip>,
    );
    expect(tooltip).toHaveClass(
      "top-full",
      "sm:bottom-full",
      "right-0",
    );
  });
});
