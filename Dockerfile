FROM registry-1.docker.io/library/golang:1.26-bookworm AS gateway
WORKDIR /src
COPY backend/go/go.mod backend/go/go.sum ./
RUN go mod download
COPY backend/go/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ink-server .

FROM registry-1.docker.io/library/node:22-bookworm-slim AS browser
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --include=dev --include=optional
COPY app app
COPY backend backend
COPY components components
COPY engine engine
COPY game game
COPY hooks hooks
COPY lib lib
COPY public public
COPY server server
COPY vendor vendor
COPY postcss.config.mjs tsconfig.json ./
RUN INK_CANDIDATE_FAME2015=1 INK_DATA_DIR=/tmp/ink-build node backend/build-ui.mjs

FROM registry-1.docker.io/library/node:22-bookworm-slim
WORKDIR /app
RUN install -d -m 0700 -o node -g node /var/lib/ink
COPY --from=gateway /out/ink-server /usr/local/bin/ink-server
COPY --from=browser /app/node_modules ./node_modules
COPY --chown=node:node --from=browser /app/package.json ./package.json
COPY --chown=node:node --from=browser /app/tsconfig.json ./tsconfig.json
COPY --chown=node:node --from=browser /app/game ./game
COPY --chown=node:node --from=browser /app/lib ./lib
COPY --chown=node:node --from=browser /app/server ./server
COPY --chown=node:node --from=browser /app/backend/*.ts /app/backend/*.mjs ./backend/
COPY --chown=node:node --from=browser /tmp/ink-build/ui ./ui
COPY --chown=node:node drizzle drizzle
USER node
ENV NODE_ENV=production \
    INK_CANDIDATE_FAME2015=1 \
    INK_DATA_DIR=/var/lib/ink \
    INK_GO_BINARY=/usr/local/bin/ink-server \
    INK_UI_DIR=/app/ui \
    INK_LISTEN=0.0.0.0:3180
EXPOSE 3180
CMD ["node","backend/start.mjs"]
