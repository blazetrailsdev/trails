# syntax=docker/dockerfile:1
# Build from a clean staged copy of the trails monorepo (no node_modules, no storage/) after `pnpm build`:
# the workspace packages arrive already built (dist/), so the image only installs npm deps.
ARG NODE_VERSION=26.13.0
FROM node:${NODE_VERSION}-slim

WORKDIR /trails

RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y ffmpeg && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives

RUN npm install -g corepack@latest && corepack enable && corepack prepare pnpm@12.3.4 --activate

COPY . .
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "@blazetrails/example-chat..."

WORKDIR /trails/examples/chat
ENV TRAILS_ENV=production NODE_ENV=production
RUN SECRET_KEY_BASE_DUMMY=1 pnpm build:views && \
    SECRET_KEY_BASE_DUMMY=1 bin/trails assets:precompile && \
    rm -rf storage tmp log && \
    mkdir -p storage tmp log && \
    chown -R node:node storage tmp log

ARG GIT_REVISION
ENV GIT_REVISION=$GIT_REVISION

USER node

EXPOSE 5000
CMD ["bin/trails", "server", "-b", "0.0.0.0", "-p", "5000"]
