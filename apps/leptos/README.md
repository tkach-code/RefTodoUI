```sh
rustup target add wasm32-unknown-unknown
cargo install --locked trunk
trunk serve
```

```sh
TODO_BFF_URL=http://localhost:3100 trunk serve
```

```sh
npm run stub
TODO_BFF_URL=http://localhost:3100 trunk serve
```

```sh
cargo test
cargo test draft
```

```sh
npm install
npx playwright install chromium
npm run test:e2e
```

```sh
npx playwright test -g "keyboard"
```

```sh
docker compose up --build
```

```sh
make -C ../.. leptos-up
make -C ../.. up
make -C ../.. leptos-logs
make -C ../.. leptos-down
```

```sh
BFF_PORT=3192 make -C ../.. leptos-up
E2E_BASE_URL=http://localhost:8082 npx playwright test
make -C ../.. leptos-down
```

- https://leptos.dev
- https://trunk-rs.github.io/trunk/
- [../../openapi.yaml](../../openapi.yaml)
- [../../bff/openapi.yaml](../../bff/openapi.yaml)
- [../../README.md](../../README.md)
