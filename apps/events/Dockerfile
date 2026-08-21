FROM node:20-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/db/package.json ./packages/db/package.json
COPY packages/auth/package.json ./packages/auth/package.json
COPY packages/design-system/package.json ./packages/design-system/package.json
COPY apps/events/package.json ./apps/events/package.json
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && pnpm install --frozen-lockfile

COPY packages/db ./packages/db
COPY packages/auth ./packages/auth
COPY packages/design-system ./packages/design-system
COPY apps/events ./apps/events
RUN pnpm --filter @kiveclair/events build

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4321 \
    RESSOURCES_DIR=/app/presentations
COPY --from=build --chown=node:node /app/apps/events/dist ./dist
COPY --from=build --chown=node:node /app/apps/events/presentations ./presentations
USER node
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get({host:'127.0.0.1',port:process.env.PORT,path:'/'},r=>process.exit(r.statusCode<500?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "dist/server/entry.mjs"]
