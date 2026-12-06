FROM node:24-alpine AS client-builder
WORKDIR /build/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:24-alpine AS server-builder
WORKDIR /build/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3100
ENV DB_PATH=/app/data/app.db
ENV CLIENT_DIST_PATH=/app/client/dist

COPY server/package*.json ./server/
RUN cd /app/server && npm ci --omit=dev

COPY --from=server-builder /build/server/dist ./server/dist
COPY --from=client-builder /build/client/dist ./client/dist

RUN mkdir -p /app/data
EXPOSE 3100
CMD ["node", "/app/server/dist/index.js"]
