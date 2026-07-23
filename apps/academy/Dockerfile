FROM node:20-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/db ./packages/db
COPY packages/design-system ./packages/design-system
COPY apps/academy ./apps/academy
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @kiveclair/academy build

FROM node:20-alpine AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321
WORKDIR /app
RUN addgroup -S kiveclair && adduser -S kiveclair -G kiveclair
COPY --from=build --chown=kiveclair:kiveclair /app/apps/academy/dist ./dist
USER kiveclair
EXPOSE 4321
CMD ["node", "dist/server/entry.mjs"]
