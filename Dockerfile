# Printloom — one image runs both the web app and the background worker.
FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
# Chromium renders PDFs; the document fonts ship in public/fonts, these cover other scripts and emoji.
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-dejavu-core fonts-noto-color-emoji ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM base AS runtime
ENV NODE_ENV=production CHROME_PATH=/usr/bin/chromium PORT=3200 CHROME_NO_SANDBOX=1
COPY --from=build /app /app
RUN useradd --create-home --uid 1001 printloom && mkdir -p /data && chown printloom /data
USER printloom
EXPOSE 3200
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=5 CMD node -e "fetch('http://127.0.0.1:3200/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["sh", "-c", "node scripts/migrate.mjs && npx tsx scripts/seed.ts && npx next start -p 3200"]
