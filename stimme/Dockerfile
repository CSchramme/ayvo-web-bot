# Ayvo Stimme: spricht Texte mit eigenen Stimmen, ohne Kosten pro Zeichen (Pocket TTS von Kyutai, läuft auf dem Prozessor). Anleitung: README.md
FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg && rm -rf /var/lib/apt/lists/*
# Festes Release mit Prüfsumme. Auf PCs mit AVX2 läuft die schnelle Fassung, sonst "alt" (server.mjs wählt beim Start).
RUN set -eu; url=https://github.com/kyutai-labs/pocket-tts/releases/download/v4.0.2; \
  hol() { curl -fsSL -o /tmp/p.tgz "$url/pocket-tts-4.0.1-$1.tar.gz"; echo "$2  /tmp/p.tgz" | sha256sum -c -; mkdir -p "/opt/pocket/$3"; tar xzf /tmp/p.tgz -C "/opt/pocket/$3" --strip-components=1; rm /tmp/p.tgz; }; \
  case "$(uname -m)" in \
    x86_64) hol x86_64-unknown-linux-gnu f89e1d3c85d5290796eb732407f3ef563243504f01473caf2c8640e5402ba79f neu; \
            hol x86_64-unknown-linux-gnu-v2 825da96074cbf78d6e387c6be4987531358ab31374cf8fe0c9dc89a2115f58ad alt ;; \
    aarch64) hol aarch64-unknown-linux-gnu ca370c546733156a4eefddab9755f0e10579f899cd43eafd966335b786f5445a neu ;; \
    *) echo "Prozessor $(uname -m) wird nicht unterstützt"; exit 1 ;; esac
WORKDIR /app
COPY server.mjs ton.mjs zugang.mjs ./
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production DATA=/data HF_HOME=/data/modell
VOLUME /data
EXPOSE 3200
CMD ["node", "server.mjs"]
