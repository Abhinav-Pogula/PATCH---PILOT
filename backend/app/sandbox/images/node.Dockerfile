# PatchPilot Node sandbox. Repo code runs here, never on the host.
FROM node:22-slim

ENV NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    CI=true

# The base image already has a non-root user "node" (uid 1000).
RUN mkdir /work && chown node:node /work

USER node
WORKDIR /work