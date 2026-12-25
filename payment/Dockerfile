# Ayvo Payment: Dashboard, API, Webhooks und Doku in einem Container
FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# Prisma für "migrate deploy" beim Start, getrennt vom schlanken Server
FROM node:24-alpine AS migrate
WORKDIR /app/migrate
ENV CHECKPOINT_DISABLE=1
RUN apk add --no-cache openssl
COPY package.json package-lock.json /tmp/
# Gleiche Prisma-Version und dieselben "overrides" (Sicherheitskorrekturen) wie im Projekt
RUN node -e "const p=require('/tmp/package.json'),l=require('/tmp/package-lock.json');require('fs').writeFileSync('package.json',JSON.stringify({private:true,dependencies:{prisma:l.packages['node_modules/prisma'].version},overrides:p.overrides}))" \
  && npm install --no-audit --no-fund
COPY prisma ./prisma
COPY prisma.config.ts ./
# Holt die Migrations-Engine schon hier. Im Betrieb darf der Container nichts nachladen müssen.
RUN DATABASE_URL=postgresql://x:x@127.0.0.1:1/x node node_modules/prisma/build/index.js version && ls node_modules/@prisma/engines/schema-engine-*

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
RUN apk add --no-cache openssl
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=migrate --chown=node:node /app/migrate ./migrate
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "scripts/start.mjs"]
