FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.mjs model.mjs tokenizer.json LICENSE-tokenizer weights.f32 ./
USER node
CMD ["node", "server.mjs"]
