# Étape 1 : build de production Angular
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx ng build

# Étape 1b : fichiers de Swagger UI (paquet npm swagger-ui-dist)
FROM node:22-alpine AS swagger
WORKDIR /app
RUN npm init -y >/dev/null && npm install --no-audit --no-fund swagger-ui-dist

# Étape 2 : nginx sert l'application et relaie /api vers la web gateway (même origine, donc pas de CORS)
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/pharma-ui/browser /usr/share/nginx/html
# Swagger UI (toutes les API REST de l'instance) : http://localhost:4304/swagger/
COPY swagger/index.html /usr/share/nginx/html/swagger/index.html
COPY --from=swagger /app/node_modules/swagger-ui-dist/swagger-ui.css /app/node_modules/swagger-ui-dist/swagger-ui-bundle.js /app/node_modules/swagger-ui-dist/swagger-ui-standalone-preset.js /usr/share/nginx/html/swagger/swagger-ui/
