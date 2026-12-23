# BFF for ToDo API

```sh
npm install
cp .env.example .env
npm run dev
```

```sh
npm start
```

```sh
npm test
```

```sh
curl localhost:3000/bff/health
curl "localhost:3000/bff/todos?view=today&today=2026-12-11"
curl localhost:3000/api/v1/todos
```

```sh
docker compose up --build
```

```sh
make -C .. bff-up
make -C .. bff-logs
make -C .. bff-down
make -C .. up
```

- [openapi.yaml](openapi.yaml)
- [../openapi.yaml](../openapi.yaml)
- [../README.md](../README.md)
