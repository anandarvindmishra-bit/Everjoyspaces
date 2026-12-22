FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DB_FILE=/data/everjoy.db
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
