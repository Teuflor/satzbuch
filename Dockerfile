# ── Stage 1: Build (Client + Server) ──
FROM node:22 AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
# Dev-Dependencies wieder entfernen; node_modules wird aus dieser Stage
# übernommen (better-sqlite3 ist hier bereits nativ gebaut – glibc/Bookworm).
RUN npm prune --omit=dev

# ── Stage 2: Runtime (schlank, ohne Build-Tools/Python) ──
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server-dist ./server-dist
# /data für das Volume – Owner node, damit der Non-Root-User schreiben kann
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK CMD node -e "fetch('http://127.0.0.1:8080/api/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server-dist/index.js"]