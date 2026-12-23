# Vanilla JS demo

```sh
cp .env.example .env
npm run dev
```

```sh
node test/e2e/stub-bff.js 3100 http://localhost:8081
TODO_BFF_URL=http://localhost:3100 npm run dev
```

```sh
npm test
```

```sh
npm install
npx playwright install chromium
npm run test:e2e
```

```sh
docker compose up --build
```

```sh
make -C ../.. vanilla-js-up
make -C ../.. up
make -C ../.. vanilla-js-logs
make -C ../.. vanilla-js-down
```

```sh
BFF_PORT=3191 make -C ../.. vanilla-js-up
E2E_BASE_URL=http://localhost:8081 npm run test:e2e
make -C ../.. vanilla-js-down
```

- [../../openapi.yaml](../../openapi.yaml)
- [../../bff/openapi.yaml](../../bff/openapi.yaml)
- [../../README.md](../../README.md)
