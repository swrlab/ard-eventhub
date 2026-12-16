---
name: eventhub-logs-mcp
description: >-
  Investigate ARD Eventhub Connect events, validation rejections, NATS broker errors, and cluster state across all three k3s zones (`bad`, `mnz`, `stg`) using the VictoriaLogs and Connect MCP servers from `.mcp.json`. Covers LogsQL field maps, multi-zone querying, JSON-stringified payload filtering, and v2-vs-v3 ownership diagnostics. Use when the user says "check eventhub logs", "use MCP to check events or logs", "why are events rejected", "check VictoriaLogs", or asks to investigate a station, livestream URN, publisher, or MQTT error in Eventhub Connect.
license: MIT
metadata:
  author: frytg
  created-by-agent: fx
  category: ard
updated: 2026-12-16
---

# Eventhub Logs via MCP

Produce an evidence-backed diagnosis of Eventhub Connect traffic: accepted vs. rejected counts across all three zones, exact rejection paths and causes, affected namespaces and time windows, NATS broker errors, and whether a failure belongs to the publisher payload or Eventhub validation.

## When to use

- Checking whether a livestream, publisher, or institution is publishing cleanly on `eventhub-prod`, `eventhub-test`, or `eventhub-dev`.
- Investigating `validation rejected` spikes, `ownership` or `schema` errors, or missing events for a specific program or URN.
- Tracing NATS MQTT gateway errors (for example malformed subscribe topics or client disconnects).
- Combining live `on-air` / `cluster` state from the `ard-eventhub` MCP server with historical logs from VictoriaLogs.

## Not for

- Querying `swr-radiohub-ingest` logs in Datadog (use `eventhub-id-lookup` or `eventhub-active-publishers`).
- Changing cluster state (`kubectl apply`, `delete`, `rollout restart`, `exec`). This workflow is strictly read-only.

## MCP servers and prerequisites

`.mcp.json` defines four HTTP MCP servers:

- `victorialogs-bad` (`http://127.0.0.1:9431/mcp`)
- `victorialogs-mnz` (`http://127.0.0.1:9432/mcp`)
- `victorialogs-stg` (`http://127.0.0.1:9433/mcp`)
- `ard-eventhub` (Connect `/mcp`, exposing `cluster` and `on-air`)

Each host runs its own independent k3s cluster and VictoriaLogs instance. The JetStream durable consumer (`sidecar`) distributes inbox messages across all three `eventhub-connect` pods (roughly one third per zone). Always query all three `victorialogs-*` servers together; checking only one zone misses roughly two thirds of traffic and can hide single-zone NATS errors.

## Log pipeline and field map

Vector (`infra/kubernetes/services/observability/vector/vector.yaml`) ships container logs to VictoriaLogs with stream fields `machine`, `k8s_namespace`, `k8s_pod_name`, and `k8s_container_name`.

Namespaces of interest: `eventhub-prod`, `eventhub-test`, `eventhub-dev` (shared infrastructure namespaces are `observability`, `radar`, `registry`, `beszel`, `kube-system`).

Vector parses JSON log lines with `parse_json(.message, max_depth: 3)` and merges keys into the top level (`is_json:"true"`). Arrays and objects deeper than depth 3, notably `data.payload.services` and `data.errors`, are stored as JSON-encoded strings rather than nested fields.

**`eventhub-connect` (`is_json:"true"`, `@frytg/logger`)**

- Envelope fields: `_msg`, `_time`, `level` (`info`, `warning`, `error`), `source` (`connect.validation`, `connect.ard-feed`, `connect.ui`, `connect`), `stage`, `zone`, `machine`, `version`.
- Common `_msg` values: `validation accepted`, `validation rejected`, `ard feed swapped`, `validation publish failed`, `validation consuming`, `nats ready`, `nats connect failed`, `operator ui listening`.
- Validation fields: `data.subject` (`inbox.urn:ard:institution:<16-hex>`), `data.seq`, `data.plugins`, `data.cause` (`ownership`, `schema`, `json`), `data.errors` (JSON string array of `{errorCode, message, path}`), `data.metric` (`connect.validation.rejection`).
- Payload fields: `data.payload.event`, `data.payload.creator`, `data.payload.title`, `data.payload.artist`, `data.payload.type`, `data.payload.playlistItemId`, `data.payload.start`, `data.payload.created`, `data.payload.services` (JSON string array of `{id, institutionId, publisherId}`).

**`nats` (`is_json:"false"`, plain text)**

- Fields: `_msg`, `_time`, `k8s_namespace`, `k8s_pod_name`, `k8s_container_name`, `machine`, `zone`.
- Everything (MQTT `[ERR]` lines, invalid topic subscriptions, disconnects, client IDs) lives in `_msg` with `level:""`.

## Workflow

1. **Verify MCP tools are loaded.** If `victorialogs_bad`, `victorialogs_mnz`, and `victorialogs_stg` are missing from the tool catalog, ask the user to run `just k8s-logs-mcp` (or `just k8s-logs-mcp <zone>` for a single host) and stop until the servers connect. Do not fall back to scraping pods with `kubectl` unless the user asks.
2. **Resolve the target URN before querying.** Check `src/config/allowed-livestreams.json` and `docs/user/common-ids.md` for joint night broadcasts, or call `ard-eventhub` `on-air` (when connected) with a publisher or institution name to obtain exact livestream and publisher URNs. Searching only by human-readable show name can match unrelated radiotext.
3. **Anchor the time range in UTC.** Read the current UTC time (`date -u +%Y-%m-%dT%H:%M:%SZ`) and pass explicit RFC3339 `start` and `end` timestamps to every VictoriaLogs call.
4. **Count across all three zones first.** Run `hits` in parallel on `bad`, `mnz`, and `stg` with an explicit `step` (`1h`, `1d`, or `7d`), grouped by `k8s_namespace`, `level`, and `_msg` (or `data.cause`).
5. **Group distinct causes and payloads.** Before pulling raw log lines, call `field_values` on `data.errors` and `data.payload.services` to see every unique error path and service bundle without burning context on duplicates.
6. **Sample raw entries with a hard limit.** Run `query` with `| sort by (_time) desc` and `limit: 20` to `50`. Inspect the exact `services[]` entry at the index named in `data.errors` (`.body.services.<N>.publisherId` or `.id`), not only the URN you searched for.
7. **Check whether accepted traffic is truly zero.** Query `_msg:"validation accepted"` explicitly across all three zones over a wider window (for example 7d or 30d). Do not infer zero accepted traffic from `NOT _msg:"validation rejected"`, because plain-text NATS `[ERR]` lines can fill the result limit.
8. **Cross-check validation code when diagnosing rejections.** Compare what failed against:
   - `src/connect/validation/ownership.ts` (`checkServiceOwnership` enforces `subjectInstitutionId === owner.institutionId`, `service.institutionId === subjectInstitutionId`, and `service.publisherId === owner.publisherId`).
   - `src/connect/validation/plan.ts` (`planInboxMessage` rejects the entire event when any single entry in `services[]` fails).
   - `src/utils/feed/known-livestreams.ts` (`allowed-livestreams.json` only applies to URNs absent from the ARD Core feed; core-feed URNs ignore overlay entries).
   - `src/utils/events/process-services.ts` (HTTPS ingest only checks publisher existence and institution match, not per-livestream publisher match; payloads can pass v2 HTTPS ingest and still fail on Connect dual-write).

## LogsQL cookbook

All examples use synthetic placeholder URNs. Quote every URN or value containing colons or hyphens.

```logsql
# 1. All logs touching a livestream URN across every field (Connect + NATS)
*:"0000aaaa1111bbbb"

# 2. Accepted events only for a specific livestream URN
data.payload.services:"0000aaaa1111bbbb" AND _msg:"validation accepted"

# 3. Ownership rejections for one institution in prod
k8s_namespace:"eventhub-prod" AND data.subject:"inbox.urn:ard:institution:0000cccc2222dddd" AND _msg:"validation rejected" AND data.cause:"ownership"

# 4. Rejections failing on a specific service index
*:"0000aaaa1111bbbb" AND data.errors:"services.1.publisherId" | sort by (_time) desc

# 5. Accepted multi-service events (two or more entries in stringified services[])
k8s_namespace:"eventhub-prod" AND data.subject:"inbox.urn:ard:institution:0000cccc2222dddd" AND _msg:"validation accepted" AND data.payload.services:~".*publisherId.*publisherId.*"

# 6. Plain-text NATS errors for a namespace
k8s_namespace:"eventhub-test" AND k8s_container_name:"nats" AND "[ERR]" | sort by (_time) desc

# 7. Feed swaps and startup events on eventhub-connect
k8s_namespace:"eventhub-prod" AND k8s_container_name:"eventhub-connect" AND NOT _msg:"validation accepted" AND NOT _msg:"validation rejected"
```

## Gotchas (verified live)

- **Bare terms only search `_msg`.** Searching `0000aaaa1111bbbb` without a field prefix misses `data.payload.services` and `data.errors`. Use `*:"0000aaaa1111bbbb"` or target the field directly.
- **Unquoted colons break the parser.** Always wrap URNs and subjects in double quotes (`data.subject:"inbox.urn:ard:institution:0000cccc2222dddd"`).
- **Escaped quotes inside regexes fail with HTTP 400.** Avoid `\"` inside `:~"..."` (`compound token cannot start with "\""`). Match unquoted substrings like `data.payload.services:~".*publisherId.*publisherId.*"`.
- **Quoted wildcards fail on hyphenated pod names.** Use regex `k8s_pod_name:~"eventhub-connect-.*"`, never `k8s_pod_name:"eventhub-connect-*"`.
- **Always pass `step` to `hits`.** Omitting `step` can fail with `cannot parse duration from the arg 'step='`.
- **`stats_query` requires `time`.** Prefer `stats_query_range` with `start`, `end`, and `step` for `| stats` pipes.
- **Multi-service failures blame a sibling entry.** When a joint broadcast bundles multiple livestreams in `services[]` with one studio's `publisherId`, a target livestream that passes its own rule is still dropped if another index in `services[]` fails. Check the index in `data.errors`.
- **Text search picks up radiotext noise.** Searching a broadcast title (for example `*:"ShowName"`) returns unrelated stations mentioning that text in `data.payload.data`. Always filter by the livestream URN hash for accurate counts.
- **Empty results return an empty string, not an error.** Treat empty `query` output or `{"hits":[]}` as zero matches for that zone and window.

## Checklist before reporting

- Queried all three zones (`bad`, `mnz`, `stg`) and reported per-zone plus combined totals.
- Separated stages (`eventhub-prod`, `eventhub-test`, `eventhub-dev`) and stated the exact UTC window.
- Verified accepted counts directly with `_msg:"validation accepted"` rather than assuming zero from rejection samples.
- Named the exact `data.cause`, failing `path` in `data.errors`, `services[]` shape, and whether the fix belongs to the publisher, Eventhub validation, or both.
