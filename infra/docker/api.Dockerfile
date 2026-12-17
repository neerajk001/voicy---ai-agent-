FROM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
ENV CI=true
RUN apk add --no-cache openssl
RUN corepack enable
WORKDIR /app
COPY . .
# Fail the image build if the ignored deployment environment file enters the context.
RUN test ! -e /app/infra/env/api.env
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @voice/db db:generate
RUN pnpm turbo run build --filter=@voice/api

FROM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS runtime
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
