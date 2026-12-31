# Ayvo Bot und Team-Panel
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY assets ./assets
COPY web ./web
COPY vorlagen ./vorlagen
COPY ayvo-code ./ayvo-code
COPY README.md ./
# Paketlisten von Desktop-App und Payment, nur für den Sicherheits-Check (src/secscan.js)
COPY desktop/package-lock.json ./desktop/
COPY payment/package-lock.json ./payment/
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
CMD ["node", "src/index.js"]
