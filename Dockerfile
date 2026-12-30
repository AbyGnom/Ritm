# Closed beta image: committed frontend assets + compiled NestJS/Prisma.
# Runtime migrations run via the same release gate as Render.
FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
COPY backend/package.json backend/package-lock.json ./backend/
WORKDIR /app/backend
RUN npm ci --include=dev
COPY backend/prisma ./prisma
COPY backend/tsconfig.json ./tsconfig.json
COPY backend/src ./src
COPY backend/*.mjs ./
RUN npm run build
WORKDIR /app
COPY index.html mini.html logo.svg version.txt ./
COPY css ./css
COPY js ./js
COPY assets ./assets
WORKDIR /app/backend
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3100 FRONTEND_DIR=/app
EXPOSE 3100
USER node
# Readiness checks use the live DB; keep separate from the container liveness probe.
HEALTHCHECK --interval=30s --timeout=8s --start-period=60s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health',{signal:AbortSignal.timeout(6000)}).then(r=>r.ok?r.json():Promise.reject()).then(b=>{if(b.ok!==true)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node","render-start.mjs"]
