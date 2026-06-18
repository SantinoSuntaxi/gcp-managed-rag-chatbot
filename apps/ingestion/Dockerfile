# Next.js standalone para Cloud Run.
# Usa npm (no pnpm): el tracing de 'standalone' de Next no sigue bien los symlinks
# de pnpm y deja módulos fuera. npm tiene node_modules plano → standalone correcto.
FROM node:20-slim AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
# build + asegurar que exista public/ (si no, el COPY del runtime falla)
RUN npm run build && mkdir -p public

FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Cloud Run inyecta PORT; Next standalone lo respeta.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 3000
USER node
CMD ["node", "server.js"]
