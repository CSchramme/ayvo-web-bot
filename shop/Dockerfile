# Ayvo Shop als eigener Container: baut das Repository ayvohome/ayvo-shop (liegt auf dem Server in /opt/ayvo-shop, dort als Build-Ordner).
# Dieses Dockerfile liegt hier, weil das Shop-Repository keins hat. Daten (Datenbank, Uploads) liegen im Volume /data.
FROM node:24-slim
WORKDIR /app
COPY . .
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; elif grep -q '"dependencies"' package.json; then npm install --omit=dev; fi
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
EXPOSE 3000
CMD ["node", "server.js"]
