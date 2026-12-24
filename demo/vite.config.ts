import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * Pages can't send headers, so the policy travels in the page. Styles stay open because the document
 * themes are inline CSS; scripts come from this site only, and nothing may be fetched or submitted.
 */
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' blob: data:",
  "connect-src 'none'", "base-uri 'none'", "form-action 'none'",
].join("; ");
const policy = (): Plugin => ({
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
});

/** The app's own screens and logic, with the four places that need a server swapped for browser versions. */
export default defineConfig({
  root: here("."),
  base: "/printloom/",
  publicDir: here("../public"),
  plugins: [tailwind(), policy()],
  resolve: {
    alias: [
      { find: "next/link", replacement: here("./router.tsx") },
      { find: "next/navigation", replacement: here("./router.tsx") },
      { find: /^(@\/lib|\.\.)\/urls$/, replacement: here("./urls.ts") },
      { find: /^\.\/actions$/, replacement: here("./actions.ts") },
      { find: "@", replacement: here("../src") },
    ],
  },
  build: { outDir: here("../out"), emptyOutDir: true, sourcemap: false, target: "es2022", modulePreload: { polyfill: false }, chunkSizeWarningLimit: 1200,
    rolldownOptions: { onLog: (level, log, say) => { if (log.code !== "MODULE_LEVEL_DIRECTIVE") say(level, log); } }, // "use client" means nothing here
  },
});
