# PatchPilot frontend (React + Vite).
# Build from the repo root:  docker compose build frontend
FROM node:22-slim

WORKDIR /srv/patchpilot/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./

# The browser calls the backend at this address (baked in at build time)
ARG VITE_API_BASE_URL=http://localhost:8000
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

EXPOSE 5173
CMD ["npm", "run", "preview", "--", "--host", "0.0.0.0", "--port", "5173"]
