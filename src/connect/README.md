# ARD Eventhub Connect

NATS-native access layer for Eventhub Connect. This process talks to NATS on `:4222`. Publishers speak MQTT; the NATS MQTT gateway rewrites `inbox/{institutionId}` to `inbox.{institutionId}`.

`just dev` (same as `just connect`) ensures the `INBOX` and `PLUGINS` JetStream streams and the durable validation consumer, runs validation, and serves the operator UI on `:4173`. Keep the consumer's durable name `sidecar`: a new name creates a fresh consumer that replays the whole `INBOX` stream.

Validation ([`validation/`](validation/)) pulls `inbox.>`, checks the URN-only schema and feed ownership, retains accepted events on `radio/{livestreamId}/…`, and fans them out to `plugin.{target}.{livestreamId}.{class}`. Rejections are retained on `feedback/{institutionId}` in the HTTPS API's 400 `errors[]` shape, plus the rejected `event`. A schema rejection is logged at error: it is the alert for a bridged event that no longer has the URN-only shape. Validation starts only once `KV_ARD_FEED` holds a revision; until then inbox messages wait in the stream.

Connect reads its own vars from [`env.ts`](env.ts). Do not put `NATS_URL` on the ingest env module.

NATS users are in [`infra/nats/nats-users.conf`](../../infra/nats/nats-users.conf) locally and in the encrypted [`nats-users.sops.conf`](../../infra/kubernetes/services/nats/users/nats-users.sops.conf) on Kubernetes. Service users and `sub-ui` must keep the same permissions in both. Rotate a publisher by issuing a new `pub-{label}-{date}` user. Hash a password with `just nats-passwd`, then `just nats-reload`.

## Environment

- OPTIONAL `NATS_URL` — default `nats://127.0.0.1:4222`. Server address only; userinfo in the URL is stripped.
- OPTIONAL `NATS_USER` / `NATS_PASSWORD` — login for NATS and the MQTT gateway. Empty means no credentials.
- OPTIONAL `NATS_MQTT_URL` — MQTT gateway for retained publishes. Default is the `NATS_URL` host on `1883`. Set `POD_NAME` when more than one connect process runs, so MQTT client ids stay unique.
- OPTIONAL `ARD_FEED_URL` — ARD core livestream feed. Unset, the process never downloads and serves what another process wrote to KV.

`just env` injects these from sops.

### ARD feed

The bucket `KV_ARD_FEED` holds the latest feed. Every connect process watches it, so a write by one reaches all.

1. **Boot.** Read the latest KV revision. Only when the bucket is empty, download `ARD_FEED_URL` and write it.
2. **Refresh.** `just update-feed` ([`src/cli/update-feed.ts`](../cli/update-feed.ts)) downloads and writes a newer document to KV. A Kubernetes CronJob runs it hourly. It exits `1` when the fetch failed, the document was rejected, or NATS is down.
3. **Read.** [`feed/current-feed.ts`](feed/current-feed.ts) holds the serving revision in memory.

A failed fetch, a malformed body, a dropped institution count, a missing connected institution, or a `generatedAt` that is not newer keeps the previous revision. `/api/feed` reports staleness (`warn` at 3h, `alert` at 12h, `page` at 48h).

`svc-eventhub-connect` needs publish on `$KV.ARD_FEED.>` and subscribe on `feedback.>`. A running cluster needs the users file reapplied before the first write succeeds.

Ingest dual-writes to NATS only when `MQTT_BROKER_URL` is set (`mqtt://user:password@host:1883`). A comma-separated list is a failover set across zones. Unset, ingest stays on Pub/Sub.

## Local NATS (Mac / Homebrew)

```sh
brew install nats-server
brew install nats-io   # optional: `nats` CLI
just nats-up
just nats-sub          # one institution (default SWR example URN)
just nats-sub --all    # inbox.>
just ui-build
just dev               # http://127.0.0.1:4173
```

## Operator UI

Stats are plain HTTP, polled every 8 seconds. The live tail opens a NATS WebSocket (port 9222, or `NATS_WS_URL`) from the browser as `sub-ui`, which has no password and may only subscribe to `radio.>`. The UI never sends a password to the browser. Connect serves the Vite build from `static/dist` and returns the HTML shell for every other GET.

Hot reload: `USE_HMR=true just dev` in one terminal and `just ui` in another. The page stays on `:4173` and loads scripts from Vite on `:5173`.

Panels:

- **On-air.** Last retained message per `radio.{livestream}`, quietest station first, with feed titles. The station name opens its tail.
- **Feed.** The serving feed plus the `allowed-livestreams.json` overlay. A row's id is the item `externalId`, the livestream URN publishers send. Overlay rows grant a publisher a topic the core feed lacks.
- **Connections.** Users from `NATS_USERS_CONF` plus `/connz`. Each zone only sees its own NATS node, so the browser also reads `/api/connections` from the other zones in `AVAILABLE_ZONES` and merges them.
- **Rejections.** Retained `feedback.>` plus what arrived while this process was up, with station and event details. `?institution=` filters one house.
- **Cluster.** `/varz`, `/connz`, `/routez`, `/jsz`. Peers on other machines have no stats of their own. Only the meta leader reports raft replicas.
- **Tail.** MQTT topic filter, rewritten to a NATS subject. Closes after 2 minutes idle or 30 minutes total.

`UI_HOST` (default `0.0.0.0`), `UI_PORT` (default `4173`). `UI_ALLOW_CIDR` is a comma-separated source allow-list; empty allows every peer. Set it when the UI is reachable on a shared network.

`AVAILABLE_ZONES` and `AVAILABLE_STAGES` fill the header dropdowns; empty hides them. `/api/*` sends CORS headers only to `https://eventhub-connect-<zone>-<stage>.<domain>` for a zone in `AVAILABLE_ZONES`, this process's `STAGE`, and the request's domain.

The favicon is an on-air signal on a tile colored by `STAGE` (dev red, test orange, prod green, otherwise ARD blue). Safari ignores SVG icons, so [`ui/favicons/`](ui/favicons/) also has PNGs: the 32px icon exported from Figma, and the square 180px `apple-touch-icon` from the Figma `Touch Icon` component, which iOS rounds itself.

## MCP

The connect process serves MCP at `/mcp` (`http://127.0.0.1:4173/mcp` locally), stateless per request. `cluster` reads the monitor endpoints. `on-air` takes a publisher or institution URN or title fragment and returns the on-air fields. Cursor, Claude Code, and Factory use it via [`.mcp.json`](../../.mcp.json) while `just dev` runs.

## Cursor Cloud / remote Linux

Without Homebrew, use the official image (same path as CI):

```sh
just nats-up-docker
just nats-sub --all
just dev
```

It runs [`infra/nats/nats-dev.conf`](../../infra/nats/nats-dev.conf) and publishes `:4222`, `:1883`, `:8222`, and `:9222`. Without docker, put a pinned `nats-server` binary from [nats-io/nats-server releases](https://github.com/nats-io/nats-server/releases) on `PATH` and run `just nats-up`. Do not pipe an installer into `sh`.

Kubernetes stages are in [`infra/kubernetes/README.md`](../../infra/kubernetes/README.md). Validate config before a reload with `just nats-check`.

## Verify both protocols

1. `just nats-sub --all` — NATS-native subscribe on `inbox.>`
2. In another terminal, publish MQTT QoS 1 as `pub-swr-2026-06-26` with the sops password to `inbox/urn:ard:institution:a3004ff924ece1a2` on `mqtt://127.0.0.1:1883`
3. The NATS subscriber prints the payload

Stop with `just nats-down` or `just nats-down-docker`.
