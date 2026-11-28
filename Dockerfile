# syntax=docker/dockerfile:1
# docker build --secret id=CONTENT_KEY,env=CONTENT_KEY --build-arg SITE_URL=https://example.com .
# Everything below that has an ARG is printed on static pages, so set it here and not at run time. The server refuses to start if they differ.
# It needs 1 GB of memory: unpacking the content takes about 400 MB for a moment.
# The key is mounted only while pages are rendered. The image holds the public pages and the encrypted vault, not the paid content.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ARG SITE_URL
ARG BRAND_NAME
ARG OPERATOR_NAME
ARG SUPPORT_EMAIL
ARG GUIDE_PRICE_CENTS
ARG GUIDE_CURRENCY
ARG PUBLISH_STATES
ARG STRIPE_CHECKOUT_ORIGIN
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data SITE_URL=$SITE_URL BRAND_NAME=$BRAND_NAME OPERATOR_NAME=$OPERATOR_NAME SUPPORT_EMAIL=$SUPPORT_EMAIL GUIDE_PRICE_CENTS=$GUIDE_PRICE_CENTS GUIDE_CURRENCY=$GUIDE_CURRENCY PUBLISH_STATES=$PUBLISH_STATES STRIPE_CHECKOUT_ORIGIN=$STRIPE_CHECKOUT_ORIGIN
RUN --mount=type=secret,id=CONTENT_KEY CONTENT_KEY=$(cat /run/secrets/CONTENT_KEY) CI=1 node scripts/build.mjs && rm -rf content
EXPOSE 8080
CMD ["sh", "-c", "node scripts/vault.mjs open --force && exec node server/node.mjs"]
