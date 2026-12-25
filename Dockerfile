FROM node:22-alpine AS base
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/rules/package.json packages/rules/
COPY services/api/package.json services/api/
COPY services/realtime/package.json services/realtime/
RUN npm ci --omit=dev --ignore-scripts --workspace=@rift/api
COPY packages ./packages
COPY services/runtime.ts ./services/runtime.ts
USER node
FROM base AS api
COPY --chown=node:node services/api ./services/api
COPY --chown=node:node services/notifier ./services/notifier
COPY --chown=node:node services/realtime ./services/realtime
COPY --chown=node:node services/workers ./services/workers
COPY --chown=node:node fixtures/chores ./fixtures/chores
ENV PORT=3000
EXPOSE 3000
CMD ["node", "--experimental-strip-types", "services/api/src/main.ts"]
FROM base AS workers
COPY --chown=node:node services/workers ./services/workers
ENV PORT=3001
EXPOSE 3001
CMD ["node", "--experimental-strip-types", "services/workers/src/main.ts"]
FROM base AS notifier
COPY --chown=node:node services/notifier ./services/notifier
ENV PORT=3002
EXPOSE 3002
CMD ["node", "--experimental-strip-types", "services/notifier/src/main.ts"]
FROM base AS realtime
COPY --chown=node:node services/realtime ./services/realtime
ENV PORT=3003
EXPOSE 3003
CMD ["node", "--experimental-strip-types", "services/realtime/src/main.ts"]
