FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
# content.vault is unpacked and pages are built at start, so CONTENT_KEY never ends up in an image layer.
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
EXPOSE 8080
CMD ["sh", "-c", "node scripts/build.mjs && exec node server/node.mjs"]
