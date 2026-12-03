import { useEffect, useState } from "react";
import { apiBaseUrl } from "../api/reaprime";
import type { PluginManifest } from "../api/types";

/** Installed plugins that serve a web UI (an http endpoint named "ui"). */
export function pluginUiPath(plugin: PluginManifest): string | undefined {
  const declares = plugin.api?.some((endpoint) => endpoint.id === "ui" && endpoint.type === "http");
  return declares ? `/api/v1/plugins/${encodeURIComponent(plugin.id)}/ui` : undefined;
}

export function PluginsPanel({ listPlugins }: { listPlugins: () => Promise<PluginManifest[]> }) {
  const [plugins, setPlugins] = useState<PluginManifest[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listPlugins()
      .then((items) => { if (alive) setPlugins(items); })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : String(err)); });
    return () => { alive = false; };
  }, [listPlugins]);

  if (error) return <p role="alert" className="muted">Could not load plugins: {error}</p>;
  if (!plugins) return <p className="muted">Loading plugins…</p>;

  const withUi = plugins.filter((plugin) => pluginUiPath(plugin));
  if (!withUi.length) return <p className="muted">No installed plugin has a web page.</p>;

  return (
    <ul className="plugin-list" aria-label="Plugin pages">
      {withUi.map((plugin) => (
        <li key={plugin.id} className="list-row">
          <div>
            <strong>{plugin.name}</strong> <span className="muted">{plugin.version}</span>
            {!plugin.loaded && <span className="muted"> · not loaded</span>}
          </div>
          {/* A same-tab link: plugin pages refuse to be framed by other origins. */}
          <a className="ghost-button compact-button" href={`${apiBaseUrl()}${pluginUiPath(plugin)}`}>
            Open page
          </a>
        </li>
      ))}
    </ul>
  );
}
