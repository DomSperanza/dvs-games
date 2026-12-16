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

```bash
make deploy
```

This copies the repo to the home server (`dvs-server`, over SSH via Tailscale)
and rebuilds the containers there:

- **web**: Caddy serving `site/`. Also reachable on the tailnet at
  http://dvs-server:8080.
- **tunnel**: Cloudflare Tunnel that publishes `web` as
  games.dvssolutionsllc.com. No router ports are opened.

The tunnel token lives only on the server, in `~/dvs-games/.env`
(`TUNNEL_TOKEN=...`). It is never committed. Without it, `make deploy` starts the
web server only.

`make status` shows the containers; `make logs` follows their logs.
