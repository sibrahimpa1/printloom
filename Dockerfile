# Printloom — one image runs both the web app and the background worker.
FROM node:22-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
# Chromium renders PDFs; fonts give good fallbacks when Google Fonts are unreachable.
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
ENV NODE_ENV=production CHROME_PATH=/usr/bin/chromium PORT=3200
COPY --from=build /app /app
RUN useradd --create-home --uid 1001 printloom && mkdir -p /data && chown printloom /data
USER printloom
EXPOSE 3200
CMD ["sh", "-c", "node scripts/migrate.mjs && npx tsx scripts/seed.ts && npx next start -p 3200"]
