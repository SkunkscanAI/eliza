// Build-time only: renders a page to plain HTML for scripts/prerender.ts.
// Never loaded by the browser and never shipped in the live image.
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { AppShell } from "./App";

export function render(path: string): string {
  return renderToString(
    <StaticRouter location={path}>
      <AppShell />
    </StaticRouter>,
  );
}
