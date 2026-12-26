# Image Docker de production pour le backend VEENEM – BlocMonde TV 26
# Compatible avec Render Free (sans carte bancaire) et tout hébergeur Node.js/Docker.
# Inclut FFmpeg pour préserver intégralement la radio en direct, le transcodage HLS/MP3 et l'enregistrement.

FROM node:22-bookworm-slim AS base

# Installer FFmpeg pour le studio radio en direct et les certificats CA pour les appels HTTPS sortants
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Installer les dépendances Node.js de façon reproductible
COPY package.json package-lock.json* bun.lock* ./
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps; else npm install --legacy-peer-deps; fi

# Copier le code source (exclusions sécurisées gérées par .dockerignore)
COPY . .

# Compiler le frontend (vite build) et le serveur (dist/server.cjs via esbuild)
RUN npm run build

# Répertoires de travail runtime pour les données et enregistrements radio
RUN mkdir -p /app/data/radio-recordings /app/data/distribution-packages

ENV NODE_ENV=production
ENV PORT=10000

EXPOSE 10000

# Démarrer le serveur compilé (rapide et compatible sur tout environnement Node 22)
CMD ["node", "dist/server.cjs"]
