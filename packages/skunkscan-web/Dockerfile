# SkunkScan website — standalone Railway service.
#
# Unlike packages/feed (which needs the repo root as build context for its
# workspace:* dependencies), this package has zero workspace dependencies -
# every dependency is a normal npm package (see package.json) - so the build
# context is just this directory. Railway's "Root Directory" for this
# service must be set to packages/skunkscan-web (railway.json's
# dockerfilePath is relative to that).
#
# Dependencies are pinned: an exact Bun image (tag plus digest) and this
# package's own bun.lock, installed with --frozen-lockfile, so a deploy can
# never pick up a newer package on its own. After editing package.json,
# regenerate the lockfile OUTSIDE the repo (inside it, bun uses the root
# workspace instead):
#   mkdir /tmp/web-lock && cp package.json bun.lock /tmp/web-lock/
#   (cd /tmp/web-lock && bun install --lockfile-only) && cp /tmp/web-lock/bun.lock .
# CI (.github/workflows/skunkscan-web-image.yml) fails if the two disagree.
FROM oven/bun:1.3.14@sha256:e10577f0db68676a7024391c6e5cb4b879ebd17188ab750cf10024a6d700e5c4 AS build

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .

# Vite bakes import.meta.env values into the bundle at BUILD time, not
# runtime - so VITE_SKUNKSCAN_API_BASE_URL (see TrustCheckWidget.tsx) must
# be available here, not just when serve.ts runs later. Railway injects a
# service's configured environment variables as build args automatically
# for Dockerfile builds, matching this ARG's name - set
# VITE_SKUNKSCAN_API_BASE_URL as a variable on this Railway service.
ARG VITE_SKUNKSCAN_API_BASE_URL
ENV VITE_SKUNKSCAN_API_BASE_URL=$VITE_SKUNKSCAN_API_BASE_URL

RUN bun run build

FROM oven/bun:1.3.14@sha256:e10577f0db68676a7024391c6e5cb4b879ebd17188ab750cf10024a6d700e5c4
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/serve.ts ./serve.ts

# serve.ts reads the same setting the build used, to name the API in its
# Content-Security-Policy.
ARG VITE_SKUNKSCAN_API_BASE_URL
ENV VITE_SKUNKSCAN_API_BASE_URL=$VITE_SKUNKSCAN_API_BASE_URL

# Run as the image's built-in unprivileged user (bun, uid 1000), not root. The
# server only reads /app (root-owned, read-only to it) and writes nothing.
# CI checks the uid of the running server (.github/workflows/skunkscan-web-image.yml).
USER bun

EXPOSE 4466
CMD ["bun", "run", "serve.ts"]
