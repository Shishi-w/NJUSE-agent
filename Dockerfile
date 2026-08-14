# 多阶段构建：阶段 1 编译 TypeScript，阶段 2 只保留运行时产物。
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --production

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
COPY agent.yaml ./
COPY public ./public

ENTRYPOINT ["node", "dist/cli/index.js"]
CMD ["--help"]
