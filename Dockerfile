# Single-stage: the app has zero native dependencies (uses node:sqlite, Node's built-in
# fetch) so there's nothing to compile. Kept ready for whichever host (Render/Railway/Fly)
# is chosen for the live deploy.
FROM node:22-slim

WORKDIR /app/server
COPY server/package*.json ./
RUN npm install --omit=dev
COPY server/ ./
COPY web/ ../web/

ENV PORT=4000
EXPOSE 4000
CMD ["node", "src/index.js"]
