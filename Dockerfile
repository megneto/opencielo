FROM node:24-alpine
WORKDIR /app
RUN mkdir /app/data && chown node:node /app/data
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node web ./web
COPY --chown=node:node scripts ./scripts
USER node
ENV HOST=0.0.0.0 PORT=4317
EXPOSE 4317
CMD ["node","src/server.js"]
