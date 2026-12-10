import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PluginsPanel, pluginUiPath } from "../components/PluginsPanel";
import type { PluginManifest } from "../api/types";

const withUi = { id: "auto-flow-cal.reaplugin", name: "Auto Flow Calibration", version: "2.0.4", loaded: true,
  api: [{ id: "status", type: "http" }, { id: "ui", type: "http" }] } as unknown as PluginManifest;
const noUi = { id: "bookoo-mini.reaplugin", name: "BooKoo", version: "0.3.0", loaded: true,
  api: [{ id: "status", type: "http" }] } as unknown as PluginManifest;

describe("PluginsPanel", () => {
  it("lists only plugins that declare a ui endpoint, linking to the plugin page", async () => {
    render(<PluginsPanel listPlugins={vi.fn().mockResolvedValue([withUi, noUi])} />);

    const link = await screen.findByRole("link", { name: "Open page" });
    expect(link).toHaveAttribute("href", expect.stringMatching(/\/api\/v1\/plugins\/auto-flow-cal\.reaplugin\/ui$/));
    expect(screen.getByText("Auto Flow Calibration")).toBeInTheDocument();
    expect(screen.queryByText("BooKoo")).toBeNull();
  });

  it("says so when no plugin has a page", async () => {
    render(<PluginsPanel listPlugins={vi.fn().mockResolvedValue([noUi])} />);
    await waitFor(() => expect(screen.getByText("No installed plugin has a web page.")).toBeInTheDocument());
  });

  it("reports a failed list call", async () => {
    render(<PluginsPanel listPlugins={vi.fn().mockRejectedValue(new Error("offline"))} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load plugins: offline");
  });

  it("builds the ui path only when the endpoint is declared", () => {
    expect(pluginUiPath(withUi)).toBe("/api/v1/plugins/auto-flow-cal.reaplugin/ui");
    expect(pluginUiPath(noUi)).toBeUndefined();
  });
});
