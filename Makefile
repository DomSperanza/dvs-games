SERVER ?= dvs-server
REMOTE_DIR ?= dvs-games
PORT ?= 8000

# compose.yaml requires TUNNEL_TOKEN. Before the server has a .env, use a
# placeholder so web-only commands still work (the tunnel isn't started then).
NO_TOKEN_OK = [ -f .env ] || export TUNNEL_TOKEN=unset;

.PHONY: help dev deploy status logs

help:
	@echo "make dev     Play the games locally at http://localhost:$(PORT)"
	@echo "make deploy  Copy this repo to $(SERVER) and (re)start the containers"
	@echo "make status  Show the containers running on $(SERVER)"
	@echo "make logs    Follow the server's container logs"

dev:
	python3 -m http.server $(PORT) --directory site

# Copies the repo to the server and rebuilds there. .env (the tunnel token)
# lives only on the server: it's excluded, so --delete never removes it.
# Without a .env, only the web service starts; the tunnel waits for its token.
deploy:
	rsync -az --delete --exclude .git --exclude .env ./ $(SERVER):$(REMOTE_DIR)/
	ssh $(SERVER) 'cd $(REMOTE_DIR) && $(NO_TOKEN_OK) \
		if [ -f .env ]; then docker compose up -d --build --remove-orphans; \
		else echo "No .env on the server yet: starting web only (no public tunnel)."; \
		     docker compose up -d --build web; fi && \
		docker compose ps'

status:
	ssh $(SERVER) 'cd $(REMOTE_DIR) && $(NO_TOKEN_OK) docker compose ps'

logs:
	ssh -t $(SERVER) 'cd $(REMOTE_DIR) && $(NO_TOKEN_OK) docker compose logs -f --tail=50'
