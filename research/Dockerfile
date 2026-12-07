FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node public ./public
COPY --chown=node:node data ./data
COPY --chown=node:node docs ./docs
COPY --chown=node:node vendor ./vendor
RUN mkdir -p /app/var && chown node:node /app/var
USER node
ENV HOST=0.0.0.0 PORT=8787 SYSTEMIC_PYTHON=/usr/bin/python3
EXPOSE 8787
CMD ["node","--use-system-ca","src/server.mjs"]
