# Dependencies are pinned: an exact Bun image (tag plus digest) and the root
# bun.lock, installed with --frozen-lockfile, so a deploy never picks up a newer
# package on its own. After changing any package.json, regenerate bun.lock with
# the SAME Bun version (`bun install --lockfile-only`) and commit it.
FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS builder

RUN apt-get update && apt-get install -y \
    python3 \
    make \
    g++ \
    build-essential

WORKDIR /app

COPY . .

# packages/os is not shipped (.dockerignore), but the lockfile needs its
# manifest, and packages/os/setup has a postinstall that would run a download
# script that isn't here. Give it an empty one.
RUN mkdir -p packages/os/setup/vendor \
    && echo '// not shipped in the backend image' > packages/os/setup/vendor/download.mjs
RUN bun install --frozen-lockfile
RUN bun run generate:action-search-keywords
RUN bun run --cwd packages/core build
RUN bun run --cwd plugins/plugin-sql build

# Final runtime stage
FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS runner
WORKDIR /app

COPY --from=builder /app /app

# Load only what SkunkScan needs: the lean plugin set, plus /app/eliza.json,
# which disables the remaining optional plugins (shell, coding, browser,
# workflow, ...). A Railway variable with the same name overrides these.
ENV ELIZA_PLUGIN_SET=lean-chat
ENV ELIZA_CONFIG_PATH=/app/eliza.json

# Serve only SkunkScan: every other path answers 404, even with the API token
# (src/api/skunkscan-only-mode.ts). Rollback: set SKUNKSCAN_ONLY_API=0.
ENV SKUNKSCAN_ONLY_API=1

# Run as the image's built-in unprivileged user (bun, uid 1000), not root.
# Everything under /app stays root-owned and read-only to the server: a local
# run of both modes (account flow, SkunkScan-only checks) wrote nothing there,
# nothing in the Bun cache and nothing to eliza.json. The server writes only
# below its state folder, $HOME/.local/state/eliza (HOME=/home/bun): the vault
# database, secret-salt, models, telemetry, audit log, skills.json, workspace,
# plugins and cache folders (and the local database, if no POSTGRES_URL is set).
# That folder is created here, owned by bun, so it exists even over a fresh
# volume. Temp files go to /tmp, logs to stdout.
RUN install -d -o bun -g bun /home/bun/.local /home/bun/.local/state /home/bun/.local/state/eliza
USER bun

EXPOSE 3000

CMD ["sh","-c","echo Starting Eliza && bun run start"]
