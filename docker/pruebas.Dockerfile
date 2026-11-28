# Imagen para correr todas las pruebas sin instalar nada en el equipo:
# Node 22 + PHP 8.2 (con pdo_mysql) + Chromium de Playwright (misma versión que client/package.json).
FROM node:22-bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends php8.2-cli php8.2-mysql php8.2-mbstring ca-certificates \
 && rm -rf /var/lib/apt/lists/*

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
ARG PLAYWRIGHT_VERSION=1.65.1
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/* /root/.npm
