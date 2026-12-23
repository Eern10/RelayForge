FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force && mkdir /app/data && chown node:node /app/data
COPY src ./src
COPY public ./public
USER node
ENV NODE_ENV=production RELAY_CLUSTER=1
EXPOSE 4173 4443
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+(process.env.PORT||4173)+'/readyz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","src/server.mjs"]
