import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Printloom is an authenticated app: almost every page reads the session cookie,
  // so we use classic dynamic rendering instead of Cache Components.
  cacheComponents: false,
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    ];
    return [
      { source: "/:path*", headers: base },
      // The preview is a sandboxed frame with no origin of its own, so public fonts must be readable from anywhere.
      { source: "/fonts/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }, { key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  serverExternalPackages: ["exceljs", "puppeteer-core", "pg-boss", "@node-rs/argon2", "docx"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
