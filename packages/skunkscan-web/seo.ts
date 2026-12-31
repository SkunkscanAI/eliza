// What search engines and link previews read. They mostly do not run
// JavaScript, so the build writes one HTML file per public page with its own
// title, description and address (see seoPages() below and serve.ts).
// Wording follows what the pages themselves say; no new claims.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Plugin } from "vite";

const SITE = "https://skunkscan.net";

const HOME = {
  path: "/",
  title: "Check a Bitcoin Address Before You Send - SkunkScan",
  description:
    "Check a Bitcoin address's public history and screen it against US and UK sanctions lists before you send - an estimate, not a guarantee.",
};

// Public pages only: these are indexed and listed in sitemap.xml. Anything not
// listed (sign-in, account, password reset, reports, unknown paths) gets the
// noindex page.
const PAGES = [
  HOME,
  {
    path: "/check",
    title: "Free Bitcoin Address Check - SkunkScan",
    description:
      "Paste a Bitcoin address to see its public history and screen it against US and UK sanctions lists - a free estimate, not a guarantee.",
  },
  {
    path: "/pricing",
    title: "Pricing — SkunkScan",
    description: "During the beta, the full report is free. Paid plans are not on sale.",
  },
  {
    path: "/how-it-works",
    title: "How SkunkScan works",
    description:
      "Every result is built from real on-chain evidence, and we tell you exactly what that evidence is - and isn't.",
  },
  {
    path: "/about",
    title: "About SkunkScan",
    description:
      "SkunkScan exists for one moment: right before you send Bitcoin to an address you're not sure about, or accept it from one.",
  },
  {
    path: "/faq",
    title: "Frequently asked questions — SkunkScan",
    description: "Frequently asked questions about SkunkScan: public Bitcoin address history facts and a US and UK sanctions screen.",
  },
  {
    path: "/contact",
    title: "Contact — SkunkScan",
    description: "Question about a result, a bug to report, or something else - email us directly.",
  },
  {
    path: "/terms",
    title: "Terms of Service — SkunkScan",
    description: "Terms of Service for SkunkScan, which is in beta and free to use.",
  },
  {
    path: "/privacy",
    title: "Privacy Policy — SkunkScan",
    description: "Privacy Policy for SkunkScan, which is in beta and free to use.",
  },
  {
    path: "/changelog",
    title: "Changelog — SkunkScan",
    description: "What's shipped so far, newest first.",
  },
  {
    path: "/understanding-your-report",
    title: "Understanding Your Report — SkunkScan",
    description:
      "What each part of a SkunkScan Bitcoin report shows, in plain language. A report is not a guarantee.",
  },
  {
    path: "/guides",
    title: "Bitcoin Safety Guides - SkunkScan",
    description:
      "Plain-English guides to staying safe with Bitcoin: check an address before you send, deal with scam emails, and buy and send Bitcoin safely.",
  },
  {
    path: "/guides/bitcoin-email-scam-what-to-do",
    title: "Got an Email Demanding Bitcoin? What to Do - SkunkScan",
    description:
      "Received a threatening email demanding Bitcoin? Learn why it is usually a bluff, what to do first, and how to check the address with SkunkScan.",
  },
  {
    path: "/guides/buy-and-send-bitcoin-safely",
    title: "How to Buy and Send Bitcoin Safely: What to Check - SkunkScan",
    description:
      "A plain-English checklist for buying and sending Bitcoin for the first time: avoid fake sites, protect your account, check the address, and run a free SkunkScan check.",
  },
  {
    path: "/guides/check-bitcoin-address-before-sending",
    title: "How to Check a Bitcoin Address Before You Send - SkunkScan",
    description:
      "A plain-English checklist to use before sending Bitcoin: confirm the address, avoid common scams, send a test, and run a free SkunkScan check.",
  },
];

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BLOCK = /<!--seo:start-->[\s\S]*?<!--seo:end-->/;

/** The tags for one page. `null` is the not-to-be-indexed version. */
function headTags(page: (typeof PAGES)[number] | null): string {
  const title = escapeHtml(page?.title ?? "SkunkScan");
  const description = escapeHtml((page ?? HOME).description);
  const url = page ? `${SITE}${page.path}` : null;
  return [
    "<!--seo:start-->",
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    url ? `<link rel="canonical" href="${url}" />` : `<meta name="robots" content="noindex" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="SkunkScan" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    ...(url ? [`<meta property="og:url" content="${url}" />`] : []),
    `<meta property="og:image" content="${SITE}/og-image.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="SkunkScan — Skunk it before you trust it" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    "<!--seo:end-->",
  ].join("\n    ");
}

export function seoPages(): Plugin {
  let outDir = "dist";
  return {
    name: "skunkscan-seo-pages",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: (html) => html.replace("<!--seo-->", headTags(HOME)),
    // After the build: copy the finished index.html once per page, swapping the
    // tags, and write the sitemap from the same list so the two cannot drift.
    closeBundle() {
      if (this.meta.watchMode) return;
      const index = readFileSync(join(outDir, "index.html"), "utf8");
      if (!BLOCK.test(index)) throw new Error("index.html has no <!--seo--> marker");
      mkdirSync(join(outDir, "pages"), { recursive: true });
      for (const page of PAGES.slice(1)) {
        const file = join(outDir, "pages", `${page.path.slice(1)}.html`);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, index.replace(BLOCK, () => headTags(page)));
      }
      writeFileSync(join(outDir, "pages", "noindex.html"), index.replace(BLOCK, () => headTags(null)));
      const urls = PAGES.map((page) => `  <url><loc>${SITE}${page.path}</loc></url>`).join("\n");
      writeFileSync(
        join(outDir, "sitemap.xml"),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      );
    },
  };
}
