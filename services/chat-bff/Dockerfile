# Multi-stage: build con dev-deps, runtime mínimo. Imagen distroless en Fase 6.
FROM node:20-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY package.json tsconfig.json ./
COPY src ./src
RUN pnpm install --prod=false && pnpm build && pnpm install --prod

FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Cloud Run inyecta PORT; el código lee BFF_PORT — alineados vía env en deploy.
EXPOSE 8080
USER node
CMD ["node", "dist/index.js"]
