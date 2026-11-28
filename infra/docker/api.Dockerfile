FROM node:22-alpine AS build
ENV CI=true
RUN apk add --no-cache openssl
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @voice/db db:generate
RUN pnpm turbo run build --filter=@voice/api

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
