import { beforeEach, describe, expect, it } from "vitest";
import { PANEL_MAX, PANEL_MIN, dragPanel, endPanelDrag, useNav } from "./navigation";

const panel = () => {
  const { panelCollapsed, panelWidth } = useNav.getState();
  return { panelCollapsed, panelWidth };
};

describe("dragging the left panel's edge", () => {
  beforeEach(() => useNav.setState({ panelCollapsed: false, panelWidth: 256 }));

  it("sizes the panel within its limits", () => {
    dragPanel(300);
    expect(panel()).toEqual({ panelCollapsed: false, panelWidth: 300 });
    dragPanel(5000);
    expect(panel().panelWidth).toBe(PANEL_MAX);
    dragPanel(PANEL_MIN - 20);
    expect(panel()).toEqual({ panelCollapsed: false, panelWidth: PANEL_MIN });
  });

  it("collapses it far enough left and opens it again on the way back", () => {
    dragPanel(300);
    dragPanel(40);
    expect(panel().panelCollapsed).toBe(true);
    dragPanel(250);
    expect(panel()).toEqual({ panelCollapsed: false, panelWidth: 250 });
  });

  it("opens a panel dragged shut at the width it had before the drag", () => {
    // On its way left the panel narrows to its minimum before it collapses.
    dragPanel(150);
    dragPanel(40);
    endPanelDrag(256);
    expect(panel()).toEqual({ panelCollapsed: true, panelWidth: 256 });
    // A drag that ends open keeps its new width.
    dragPanel(400);
    endPanelDrag(256);
    expect(panel()).toEqual({ panelCollapsed: false, panelWidth: 400 });
  });
});
