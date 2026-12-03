FROM node:22-alpine AS base
WORKDIR /app
COPY --chmod=0644 package.json package-lock.json ./

FROM node:22-alpine AS frontend-build
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM base AS test
RUN npm ci --no-audit --no-fund
COPY src ./src
COPY tests ./tests
COPY tdd ./tdd
COPY scripts ./scripts
COPY database ./database
COPY compose*.yaml ./
COPY .github/workflows ./.github/workflows
COPY jest*.cjs ./
COPY docs/auditoria/catalogo-eventos.v1.json docs/auditoria/schema-L0.sql ./docs/auditoria/
CMD ["npm", "run", "test:coverage"]

FROM base AS production
ENV NODE_ENV=production
RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force
COPY --chown=node:node src ./src
COPY --from=frontend-build --chown=node:node /web/dist ./frontend/dist
COPY --chown=node:node scripts/migrate.js scripts/preflight-deploy.js scripts/check-release-http.js ./scripts/
COPY --chown=node:node scripts/audit-transition.js scripts/prepare-audit-readonly.js ./scripts/
COPY --chown=node:node scripts/lib ./scripts/lib
COPY --chown=node:node database/migrations ./database/migrations
COPY --chown=node:node database/01_schema.sql ./database/01_schema.sql
# Fotos (P3): volume persistente montado aqui no deploy; o volume nomeado herda o dono node.
RUN mkdir -p /var/lib/hospedja/media && chown node:node /var/lib/hospedja/media && chmod 0700 /var/lib/hospedja/media
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
