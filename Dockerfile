# syntax=docker/dockerfile:1

FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS base
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS development
ENV NODE_ENV=development
EXPOSE 3000
CMD ["npm", "run", "dev", "--", "--hostname", "0.0.0.0"]

FROM dependencies AS monitor-worker
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production
COPY --chown=node:node LICENSE NOTICE ./
COPY --chown=node:node scripts/monitor-worker.mjs scripts/check-config.mjs scripts/security-cleanup.mjs scripts/migrate.mjs scripts/manage-users.mjs ./scripts/
COPY --chown=node:node src/lib/ai.mjs src/lib/smtp.mjs src/lib/security.mjs src/lib/redaction.mjs src/lib/analysisLimits.mjs ./src/lib/
COPY --chown=node:node database ./database/
USER node
CMD ["sh", "-c", "node scripts/check-config.mjs --worker && exec node scripts/monitor-worker.mjs"]

FROM dependencies AS builder
COPY . .
RUN npm run lint && npm run build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg

COPY --from=builder --chown=nextjs:nodejs /app/LICENSE /app/NOTICE ./
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/scripts/log-collector.py ./scripts/log-collector.py

COPY --from=builder --chown=nextjs:nodejs /app/scripts/check-config.mjs ./scripts/check-config.mjs
COPY --from=builder --chown=nextjs:nodejs /app/src/lib/security.mjs ./src/lib/security.mjs

USER nextjs
EXPOSE 3000
CMD ["sh", "-c", "node scripts/check-config.mjs && exec node server.js"]
