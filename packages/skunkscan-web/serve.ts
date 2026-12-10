// Minimal standalone static file server for this Railway service. Mirrors
// packages/agent/src/api/static-file-server.ts's serveSkunkScanWeb SPA-
// fallback logic (any non-asset path gets index.html so React Router's
// client-side routing works on a hard refresh/deep link) but standalone -
// this service has no dependency on @elizaos/agent at all, it only talks to
// it over HTTP (VITE_SKUNKSCAN_API_BASE_URL, baked in at build time).
import { existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const DIST_DIR = resolve(import.meta.dir, "dist");
const PORT = Number(process.env.PORT) || 4466;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

if (!existsSync(join(DIST_DIR, "index.html"))) {
  console.error(`[skunkscan-web] dist/index.html not found at ${DIST_DIR} - build before serving.`);
  process.exit(1);
}

// The site lives at this origin. Any request that arrives on a Railway-
// generated hostname (*.up.railway.app - the pre-custom-domain address) is
// sent here permanently, same path and query.
const CANONICAL_ORIGIN = "https://skunkscan.net";
const RAILWAY_HOST_SUFFIX = ".up.railway.app";

// --- Security headers -------------------------------------------------------
// The browser may only call the API the site was built to call: the same
// VITE_SKUNKSCAN_API_BASE_URL the build used (the Dockerfile passes it to this
// stage too). Only its origin matters to the policy.
const DEFAULT_API_ORIGIN = "https://api.skunkscan.net";

function resolveApiOrigin(): string {
  const configured = process.env.VITE_SKUNKSCAN_API_BASE_URL?.trim();
  if (!configured) return DEFAULT_API_ORIGIN;
  try {
    const url = new URL(configured);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // Not a URL - reported below.
  }
  console.error(
    `[skunkscan-web] VITE_SKUNKSCAN_API_BASE_URL is not a http(s) URL - the content policy allows ${DEFAULT_API_ORIGIN}`,
  );
  return DEFAULT_API_ORIGIN;
}

const CONTENT_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  `connect-src 'self' ${resolveApiOrigin()}`,
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS: Record<string, string> = {
  // Enforced: the browser blocks anything the policy does not allow. A page
  // that needs a new source (an outside script, font, image or API, or a
  // library that writes its own <style> tag) must add it above.
  "Content-Security-Policy": CONTENT_POLICY,
  "X-Frame-Options": "DENY",
  // One day (browsers remember it), and without includeSubDomains or preload.
  "Strict-Transport-Security": "max-age=86400",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

function withSecurityHeaders(response: Response): Response {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
}

// The HTML for a page address: the home page, a public page's own file (its own
// title and canonical, see seo.ts), or else the noindex copy - sign-in, account,
// report and unknown paths. All of them run the same app.
function pageFile(pathname: string): string {
  const page = pathname.replace(/\/+$/, "").slice(1);
  if (page === "" || page === "index.html") return join(DIST_DIR, "index.html");
  const own = join(DIST_DIR, "pages", `${page}.html`);
  if (/^(guides\/)?[a-z-]+$/.test(page) && existsSync(own)) return own;
  return join(DIST_DIR, "pages", "noindex.html");
}

function handleRequest(req: Request): Response {
  const url = new URL(req.url);
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  // Railway's healthcheck must keep getting a 200 on whatever host it uses,
  // so /health is exempt from the redirect.
  if (pathname === "/health") {
    return new Response("ok", { status: 200 });
  }

  if (url.hostname.toLowerCase().endsWith(RAILWAY_HOST_SUFFIX)) {
    return new Response(null, {
      status: 301,
      headers: { Location: `${CANONICAL_ORIGIN}${url.pathname}${url.search}` },
    });
  }

  const candidatePath = resolve(join(DIST_DIR, pathname));
  if (
    candidatePath !== DIST_DIR &&
    !candidatePath.startsWith(DIST_DIR + "/") &&
    !candidatePath.startsWith(DIST_DIR + "\\")
  ) {
    return new Response("Forbidden", { status: 403 });
  }

  try {
    const stat = statSync(candidatePath);
    if (stat.isFile()) {
      const ext = extname(candidatePath).toLowerCase();
      const cacheControl = pathname.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=0, must-revalidate";
      return new Response(Bun.file(candidatePath), {
        headers: {
          "Content-Type": MIME[ext] ?? "application/octet-stream",
          "Cache-Control": cacheControl,
        },
      });
    }
  } catch {
    // Not a file on disk - fall through to the SPA index fallback below.
  }

  // Single-page app - any non-asset request (no extension, or .html)
  // gets the app's HTML (see pageFile) so React Router's client-side routes
  // (/pricing, /check, ...) work on a direct navigation/refresh.
  const ext = extname(pathname).toLowerCase();
  if (ext && ext !== ".html") {
    return new Response("Not found", { status: 404 });
  }

  return new Response(Bun.file(pageFile(pathname)), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  // Every response goes through here, so none leaves without the headers.
  fetch(req) {
    return withSecurityHeaders(handleRequest(req));
  },
  error(error) {
    console.error(`[skunkscan-web] request failed: ${error.message}`);
    return withSecurityHeaders(new Response("Internal error", { status: 500 }));
  },
});

console.log(`[skunkscan-web] listening on :${PORT}, serving ${DIST_DIR}`);
