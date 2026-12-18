FROM node:26.15.0-slim

LABEL org.opencontainers.image.title="Lore" \
  org.opencontainers.image.description="Local-first developer knowledge platform by Stale Co." \
  org.opencontainers.image.licenses="Apache-2.0"

WORKDIR /app
ENV NODE_ENV=production

COPY --chown=node:node package.json LICENSE NOTICE ./
COPY --chown=node:node src ./src

USER node

ENTRYPOINT ["node", "/app/src/cli/main.ts"]
CMD ["--help"]
