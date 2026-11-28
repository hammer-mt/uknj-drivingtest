# syntax=docker/dockerfile:1
# docker build --secret id=CONTENT_KEY,env=CONTENT_KEY --build-arg SITE_URL=https://example.com .
# The key is mounted only while pages are rendered. The image holds the public pages and the encrypted vault, not the paid content.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ARG SITE_URL
ARG BRAND_NAME
ARG GUIDE_PRICE_CENTS
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data SITE_URL=$SITE_URL BRAND_NAME=$BRAND_NAME
RUN --mount=type=secret,id=CONTENT_KEY CONTENT_KEY=$(cat /run/secrets/CONTENT_KEY) CI=1 node scripts/build.mjs && rm -rf content
EXPOSE 8080
CMD ["sh", "-c", "node scripts/vault.mjs open --force && exec node server/node.mjs"]
