# 在仓库根目录构建：docker build -f web/Dockerfile -t suishoupai-web .
# 网页版复用 cloudfunctions/api/lib 里的逻辑，所以构建上下文是仓库根目录
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
WORKDIR /app
COPY cloudfunctions/api/lib ./cloudfunctions/api/lib
COPY web ./web
RUN rm -rf web/data web/test && mkdir -p /data && chown node:node /data
USER node
WORKDIR /app/web
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
