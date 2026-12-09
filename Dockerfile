FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54 AS build
WORKDIR /app

ARG APP_VERSION=dev

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

COPY . .
RUN echo "VITE_APP_VERSION=${APP_VERSION#v}" > .env.production
RUN yarn build

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0

RUN apk upgrade --no-cache

ARG APP_VERSION=dev
LABEL org.opencontainers.image.title="InfraOrgIT Web" \
      org.opencontainers.image.description="SPA InfraOrgIT servita da Caddy" \
      org.opencontainers.image.version=$APP_VERSION \
      org.opencontainers.image.source="https://github.com/SenseiKiritof/InfraOrgITWeb"

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv

EXPOSE 80 443 443/udp
