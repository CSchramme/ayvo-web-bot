# Server-Verwaltung: braucht den Docker-Socket und das Projekt-Verzeichnis (für Updates mit git und docker compose)
FROM node:24-alpine
RUN apk add --no-cache docker-cli docker-cli-compose git openssh-client
WORKDIR /app
COPY lib.js server.js ./
COPY public ./public
ENV PORT=3100
EXPOSE 3100
CMD ["node", "server.js"]
