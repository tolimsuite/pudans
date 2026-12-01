FROM node:24-alpine AS build

WORKDIR /app

ARG PUDANS_API_ORIGIN=http://api:8090
ENV PUDANS_API_ORIGIN=$PUDANS_API_ORIGIN \
    NEXT_TELEMETRY_DISABLED=1

COPY . .

RUN npm ci
RUN npm run build

FROM node:24-alpine

WORKDIR /app

ARG PUDANS_API_ORIGIN=http://api:8090
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    PUDANS_API_ORIGIN=$PUDANS_API_ORIGIN

COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public

EXPOSE 3000

CMD ["node", "server.js"]
