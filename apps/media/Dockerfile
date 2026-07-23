FROM node:20-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY packages/db ./packages/db
COPY packages/design-system ./packages/design-system
COPY apps/media ./apps/media
RUN pnpm install --frozen-lockfile=false
RUN pnpm --filter @kiveclair/media build
FROM nginx:alpine
COPY --from=build /app/apps/media/dist /usr/share/nginx/html
EXPOSE 80
