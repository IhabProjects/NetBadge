# NetBadge API for hosting (Railway, Render, any Docker host).
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --ignore-scripts && npx prisma generate
COPY . .
ENV HOST=0.0.0.0 STORAGE_DIR=/app/storage
# Apply migrations, then start. PORT comes from the host.
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx src/server.ts"]
