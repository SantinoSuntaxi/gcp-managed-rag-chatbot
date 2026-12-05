# Multi-stage: build con dev-deps, runtime mínimo. Imagen distroless en Fase 6.
FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY package.json tsconfig.json ./
COPY src ./src
RUN pnpm install --prod=false && pnpm build && pnpm install --prod

FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Cloud Run inyecta PORT; el código lee BFF_PORT — alineados vía env en deploy.
EXPOSE 8080
USER node
CMD ["node", "dist/index.js"]
