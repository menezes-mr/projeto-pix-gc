FROM node:22-alpine

WORKDIR /app

RUN apk add --no-cache openssl

COPY package*.json ./

RUN npm ci

COPY . .

RUN npx prisma generate

RUN npm run build && test -f dist/main.js

EXPOSE 3333

CMD ["sh", "-c", "npx prisma migrate deploy && npm run start:prod"]
