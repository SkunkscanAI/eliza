// Runs after both builds. Writes the real text of each public page (the pages
// in sitemap.xml, which seo.ts writes from its own list) into the page's HTML
// file, inside <div id="root">. Nothing else in the file is touched, so titles,
// descriptions and canonicals stay exactly as seo.ts wrote them. The browser
// replaces this text when the app starts (src/main.tsx uses createRoot).
// Sign-in, account, report and unknown-path pages are not in the sitemap, so
// they keep their empty root.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = resolve(import.meta.dir, "..");
const DIST = join(ROOT, "dist");
const EMPTY_ROOT = '<div id="root"></div>';

const { render } = (await import(pathToFileURL(join(ROOT, "dist-ssr", "entry-server.js")).href)) as {
  render: (path: string) => string;
};

const sitemap = readFileSync(join(DIST, "sitemap.xml"), "utf8");
const paths = [...sitemap.matchAll(/<loc>https:\/\/skunkscan\.net([^<]*)<\/loc>/g)].map((m) => m[1]);
if (paths.length === 0) throw new Error("[prerender] no pages found in dist/sitemap.xml");

for (const path of paths) {
  const file = path === "/" ? join(DIST, "index.html") : join(DIST, "pages", `${path.slice(1)}.html`);
  const html = readFileSync(file, "utf8");
  if (html.split(EMPTY_ROOT).length !== 2) throw new Error(`[prerender] ${file} must contain exactly one empty root`);
  const body = render(path);
  if (!/<h1[\s>]/.test(body)) throw new Error(`[prerender] ${path} rendered without a heading`);
  writeFileSync(file, html.replace(EMPTY_ROOT, () => `<div id="root">${body}</div>`));
  console.log(`[prerender] ${path} (${body.length} bytes)`);
}
