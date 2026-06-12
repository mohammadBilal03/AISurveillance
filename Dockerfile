FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Install dependencies
FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY lib/db/package.json ./lib/db/
COPY lib/api-spec/package.json ./lib/api-spec/
COPY lib/api-zod/package.json ./lib/api-zod/
COPY lib/api-client-react/package.json ./lib/api-client-react/
COPY artifacts/api-server/package.json ./artifacts/api-server/
COPY artifacts/surveillance-ui/package.json ./artifacts/surveillance-ui/
RUN pnpm install --frozen-lockfile

# Build libs
FROM deps AS lib-builder
COPY tsconfig.json tsconfig.base.json ./
COPY lib/ ./lib/
RUN pnpm run typecheck:libs

# Build API server
FROM lib-builder AS api-builder
COPY artifacts/api-server/ ./artifacts/api-server/
RUN pnpm --filter @workspace/api-server run build

# Build frontend
FROM lib-builder AS ui-builder
COPY artifacts/surveillance-ui/ ./artifacts/surveillance-ui/
RUN pnpm --filter @workspace/surveillance-ui run build

# Production API image
FROM node:24-alpine AS api
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY lib/db/package.json ./lib/db/
COPY artifacts/api-server/package.json ./artifacts/api-server/
RUN pnpm install --frozen-lockfile --prod
COPY --from=api-builder /app/artifacts/api-server/dist ./artifacts/api-server/dist
COPY --from=lib-builder /app/lib/db/dist ./lib/db/dist
ENV NODE_ENV=production
ENV PORT=5000
EXPOSE 5000
CMD ["node", "artifacts/api-server/dist/index.js"]

# Nginx for frontend
FROM nginx:alpine AS ui
COPY --from=ui-builder /app/artifacts/surveillance-ui/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
