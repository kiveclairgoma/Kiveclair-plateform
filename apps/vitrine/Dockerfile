# Build stage
FROM node:20-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY packages/db ./packages/db
COPY packages/design-system ./packages/design-system
COPY apps/vitrine ./apps/vitrine
RUN pnpm install --frozen-lockfile=false
RUN pnpm --filter @kiveclair/vitrine build

# Serve stage (static)
FROM nginx:alpine
COPY --from=build /app/apps/vitrine/dist /usr/share/nginx/html
# Les espaces sont sur des sous-domaines : un conteneur par app, chacun écoute :80
# Dokploy gère le reverse-proxy + le routing par sous-domaine (kiveclair.com, academy.*, hub.*, ...)
EXPOSE 80
