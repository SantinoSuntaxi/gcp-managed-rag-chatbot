# Next.js standalone para Cloud Run.
# Usa npm (no pnpm): el tracing de 'standalone' de Next no sigue bien los symlinks
# de pnpm y deja módulos fuera. npm tiene node_modules plano → standalone correcto.
FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
# build + asegurar que exista public/ (si no, el COPY del runtime falla)
RUN npm run build && mkdir -p public

FROM node:26-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Next standalone bindea a $HOSTNAME; Knative/Cloud Run puede inyectar un HOSTNAME
# no-bindeable → "container failed to listen on PORT". Fijarlo a 0.0.0.0 lo evita.
ENV HOSTNAME=0.0.0.0
# Cloud Run inyecta PORT (=container_port=3000); este es el default para correr local.
ENV PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 3000
USER node
CMD ["node", "server.js"]
