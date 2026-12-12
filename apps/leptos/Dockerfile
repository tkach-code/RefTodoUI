FROM rust:1-slim-bookworm AS build
ARG TRUNK_VERSION=0.22.2
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && rustup target add wasm32-unknown-unknown \
 && asset="trunk-$(uname -m)-unknown-linux-gnu.tar.gz" \
 && base="https://github.com/trunk-rs/trunk/releases/download/v${TRUNK_VERSION}" \
 && curl -fsSLO "$base/$asset" && curl -fsSLO "$base/$asset.sha256" \
 && echo "$(cat "$asset.sha256")  $asset" | sha256sum -c - \
 && tar -xzf "$asset" -C /usr/local/bin trunk \
 && rm "$asset" "$asset.sha256"
WORKDIR /app

COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && touch src/lib.rs \
 && cargo build --release --locked --target wasm32-unknown-unknown \
 && rm -rf src

COPY index.html Trunk.toml styles.css ./
COPY public public
COPY src src
RUN touch src/main.rs src/lib.rs && trunk build --release --locked

RUN perl -0777 -i -pe 's{<script type="module">\s*(.*?)\s*</script>}{open(my $f, ">", "dist/start.js") or die; print $f "$1\n"; close $f; q{<script type="module" src="/start.js"></script>}}se' dist/index.html \
 && test -s dist/start.js && ! grep -q '<script type="module">' dist/index.html

FROM nginxinc/nginx-unprivileged:alpine

ENV TODO_BFF_URL=http://localhost:3000 \
    NGINX_ENVSUBST_FILTER=^TODO_

COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
