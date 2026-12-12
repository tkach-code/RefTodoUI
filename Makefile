COMPOSE := docker compose

.PHONY: help up down restart ps logs bff-up bff-down bff-logs vanilla-js-up vanilla-js-down vanilla-js-logs leptos-up leptos-down leptos-logs

help:
	@echo Targets:
	@echo   up        build and start the BFF and every Frontend App
	@echo   down      stop and remove every container
	@echo   restart   down, then up
	@echo   ps        show running containers
	@echo   logs      follow the logs of every container
	@echo   bff-up    build and start the BFF only
	@echo   bff-down  stop and remove the BFF container
	@echo   bff-logs  follow the BFF logs
	@echo   vanilla-js-up    build and start the plain JavaScript app only, on localhost:8081
	@echo   vanilla-js-down  stop and remove the plain JavaScript app container
	@echo   vanilla-js-logs  follow the plain JavaScript app logs
	@echo   leptos-up        build and start the Rust + Leptos app only, on localhost:8082
	@echo   leptos-down      stop and remove the Rust + Leptos app container
	@echo   leptos-logs      follow the Rust + Leptos app logs

up:
	$(COMPOSE) up --build -d

down:
	$(COMPOSE) down

restart: down up

ps:
	$(COMPOSE) ps

logs:
	$(COMPOSE) logs -f

bff-up:
	$(COMPOSE) up --build -d bff

bff-down:
	$(COMPOSE) rm --stop --force bff

bff-logs:
	$(COMPOSE) logs -f bff

vanilla-js-up:
	$(COMPOSE) up --build -d vanilla-js

vanilla-js-down:
	$(COMPOSE) rm --stop --force vanilla-js

vanilla-js-logs:
	$(COMPOSE) logs -f vanilla-js

leptos-up:
	$(COMPOSE) up --build -d leptos

leptos-down:
	$(COMPOSE) rm --stop --force leptos

leptos-logs:
	$(COMPOSE) logs -f leptos
