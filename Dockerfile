# Tinyfolk for your own computer, next to Claude Code. Start it with: docker compose up -d
FROM node:24-alpine
WORKDIR /app
# Only for Notes: Claude itself, about 500 MB. compose.yaml asks for it when there is a token.
ARG WITH_CLAUDE=
RUN if [ -n "$WITH_CLAUDE" ]; then npm install -g @anthropic-ai/claude-code && npm cache clean --force; fi
COPY package.json ./
COPY server ./server
COPY client ./client
COPY extension ./extension
COPY themes ./themes
COPY sprites ./sprites
COPY models ./models
COPY scripts/setup.js ./scripts/
COPY statusline/own.js ./statusline/
RUN mkdir data && chown node data
# Inside a container it has to listen to more than itself. compose.yaml only opens the port to this computer.
ENV TINYFOLK_HOST=0.0.0.0 TINYFOLK_TRANSCRIPTS=/claude/projects
USER node
EXPOSE 4747
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null "http://127.0.0.1:${TINYFOLK_PORT:-4747}/version" || exit 1
CMD ["node", "server/server.js"]
