FROM nginxinc/nginx-unprivileged:alpine

ENV TODO_BFF_URL=http://localhost:3000 \
    NGINX_ENVSUBST_FILTER=^TODO_

COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY public /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
