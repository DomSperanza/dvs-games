# DVS Games

Small browser games from DVS Solutions LLC, served at
**https://games.dvssolutionsllc.com**.

Each game is plain HTML, CSS and JavaScript, with no build step.

## Play locally

```bash
make dev
```

Then open http://localhost:8000.

## Add a game

1. Create `site/games/<name>/index.html`. Copy an existing game's page for the
   header and shared `/styles.css`.
2. Put the game's code next to it, e.g. `site/games/<name>/game.js`.
3. Add a card for it to `site/index.html`.

## Deploy

**Pushing to `main` deploys automatically.** The home server (`dvs-server`)
checks GitHub every minute; when `main` has a new commit, it pulls it and
rebuilds the containers. Nothing on GitHub can reach into the server, and no
deploy keys or secrets are stored on GitHub.

```bash
git push          # live within about a minute
make deploy       # push and deploy right away (needs SSH to the server)
make deploy-log   # see recent deploys
```

If a build fails, the previous version keeps running and the failure is logged
in `~/dvs-games-deploy.log` on the server. The next push tries again, or run
`make redeploy`.

One-time server setup (already done): `make setup-server` turns
`~/dvs-games` on the server into a clone of this repo and installs the cron job
that runs [scripts/server-deploy.sh](scripts/server-deploy.sh).

The server runs one container, **web**: Caddy serving `site/`. It joins the
shared `edge` Docker network as `games-web`. The shared Cloudflare Tunnel (see
the server-infra repo) routes games.dvssolutionsllc.com to
`http://games-web:80`, so no router ports are open. On Tailscale it's also
reachable at http://dvs-server:8080.

`make status` shows the containers; `make logs` follows their logs.
