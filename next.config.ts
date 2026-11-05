import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Printloom is an authenticated app: almost every page reads the session cookie,
  // so we use classic dynamic rendering instead of Cache Components.
  cacheComponents: false,
  devIndicators: false,
  serverExternalPackages: ["exceljs", "puppeteer-core", "pg-boss", "@node-rs/argon2", "hyperformula", "docx"],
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
