SERVER ?= dvs-server
REMOTE_DIR ?= dvs-games
REPO_URL ?= https://github.com/DomSperanza/dvs-games.git
PORT ?= 8000

# compose.yaml requires TUNNEL_TOKEN. Before the server has a .env, use a
# placeholder so web-only commands still work (the tunnel isn't started then).
NO_TOKEN_OK = [ -f .env ] || export TUNNEL_TOKEN=unset;

CRON_LINE = * * * * * $$HOME/$(REMOTE_DIR)/scripts/server-deploy.sh >/dev/null 2>&1

.PHONY: help dev deploy redeploy status logs deploy-log setup-server

help:
	@echo "make dev           Play the games locally at http://localhost:$(PORT)"
	@echo "make deploy        Push main to GitHub and deploy it right away"
	@echo "                   (pushing alone also deploys, within about a minute)"
	@echo "make redeploy      Rebuild on the server even if nothing changed"
	@echo "make status        Show the containers running on $(SERVER)"
	@echo "make logs          Follow the server's container logs"
	@echo "make deploy-log    Show recent automatic deploys"
	@echo "make setup-server  One-time: make the server pull from GitHub every minute"

dev:
	python3 -m http.server $(PORT) --directory site

# The server deploys whatever is on GitHub's main branch. This pushes, then
# asks the server to check now instead of waiting for its next minute.
deploy:
	git push origin main
	ssh $(SERVER) '$(REMOTE_DIR)/scripts/server-deploy.sh'

redeploy:
	ssh $(SERVER) '$(REMOTE_DIR)/scripts/server-deploy.sh --force'

status:
	ssh $(SERVER) 'cd $(REMOTE_DIR) && $(NO_TOKEN_OK) docker compose ps && echo && echo "Deployed commit: $$(git log -1 --format="%h %s" $$(cat .deployed-commit))"'

logs:
	ssh -t $(SERVER) 'cd $(REMOTE_DIR) && $(NO_TOKEN_OK) docker compose logs -f --tail=50'

deploy-log:
	ssh $(SERVER) 'tail -n 30 dvs-games-deploy.log'

# Turns ~/dvs-games on the server into a clone of the public GitHub repo
# (keeping .env), then installs the every-minute cron job. Safe to re-run.
setup-server:
	ssh $(SERVER) 'set -e; mkdir -p $(REMOTE_DIR) && cd $(REMOTE_DIR) && \
		if [ ! -d .git ]; then git init -q -b main && git remote add origin $(REPO_URL); fi && \
		git fetch -q origin main && git reset -q --hard origin/main && \
		chmod +x scripts/server-deploy.sh && \
		( crontab -l 2>/dev/null | grep -vF "scripts/server-deploy.sh"; echo "$(CRON_LINE)" ) | crontab - && \
		echo "Cron installed:" && crontab -l | grep -F server-deploy.sh && \
		scripts/server-deploy.sh --force'
