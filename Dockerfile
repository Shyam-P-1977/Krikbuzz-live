FROM node:22-alpine

WORKDIR /app

COPY client/package*.json ./client/
RUN npm --prefix client ci

COPY client ./client
RUN npm --prefix client run build

COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev

COPY server ./server

ENV NODE_ENV=production
ENV PORT=5000
EXPOSE 5000

CMD ["npm", "--prefix", "server", "start"]
