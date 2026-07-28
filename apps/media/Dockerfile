FROM node:20-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/db ./packages/db
COPY packages/design-system ./packages/design-system
COPY apps/media ./apps/media
ARG PUBLIC_CHATWOOT_URL=https://support.kiveclair.com
ARG PUBLIC_CHATWOOT_WEBSITE_TOKEN
ENV PUBLIC_CHATWOOT_URL=$PUBLIC_CHATWOOT_URL PUBLIC_CHATWOOT_WEBSITE_TOKEN=$PUBLIC_CHATWOOT_WEBSITE_TOKEN
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @kiveclair/media build
FROM nginx:alpine
COPY --from=build /app/apps/media/dist /usr/share/nginx/html
EXPOSE 80
