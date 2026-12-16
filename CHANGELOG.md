# ARD Eventhub / Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [3.0.0-beta.5] - 2026-12-16

### Added

- feat: Eventhub Connect validation logs include the event type and inbox subject
- feat: show the package version in the operator UI footer
- feat: set `REGION` on eventhub-connect from the machine zone
- feat: Vector pushes pod logs to an external target
- chore: one Connect MCP server per stage (dev, test, prod) in `.mcp.json`, and the `eventhub-logs-mcp` skill

### Changed

- build: pin Bun 1.4.5 and raise the Node floor to 26
- chore: update npm packages and upgrade hono to v5
- chore: switch sops recipients to post-quantum age keys and rotate data keys
- chore: switch the NixOS flake to nixos-26.11

### Fixed

- fix: map the current 1LIVE DIGGI livestream `urn:ard:permanent-livestream:4c43fede80d6b508` to Radioplayer; the old ID stays until WDR switches

## [3.0.0-beta.4] - 2026-12-03

### Added

- feat: `MQTT_BROKER_URL` accepts a comma-separated zone list; ingest keeps one connection and fails over when the current gateway drops
- feat: switch zone and stage in the operator UI header (`AVAILABLE_ZONES`, `AVAILABLE_STAGES`)
- feat: allow hr-info to publish the cooperation livestream `urn:ard:permanent-livestream:5edfe1cef52b1e2c` (`crid://hr-online/radio/hr-info/koop/`)

### Changed

- **BREAKING:** feat!: `radio.control` `state` is an object `{ isActive, details? }`; top-level `details` moves into `state`
- **BREAKING:** feat!: drop RT+ (`rtdlplus`) from `radio.data`; `data[].type` is `radiotext` or `dynlabel`
- **BREAKING:** feat!: drop `data[].id` from `radio.data`; an item with `id` is rejected
- docs: `radio.data` is optional, for publishers who need radiotext or dynamic label
- feat: `radio.control` `name` is `TA` or `REGIO`; optional `details` string
- docs: drop `radio.control` and `radio.data` from OpenAPI; both stay in AsyncAPI
- docs: send each event on HTTPS or MQTT, not both, so subscribers do not see it twice

### Fixed

- fix: update allowed livestreams for ard hitnacht

## [3.0.0-beta.3] - 2026-10-30

### Added

- docs: schema page for the retained `feedback/{institutionId}` body
- docs: event overview — Now and Control are mandatory, Next and Data are optional
- docs: move external-ID guidance to the user guides; v3 events carry the hashed ARD Core livestream URN
- docs: v3 drops firehose topics; subscribers use an MQTT wildcard filter instead

### Changed

- docs: mark every HTTPS ingest operation deprecated in the OpenAPI spec; Eventhub Connect (MQTT) replaces them

### Fixed

- fix: `allowed-livestreams.json` takes a `publisherIds` array; ARD Musikclub is accepted from SWR1 BW and SWR1 RP on HTTPS ingest and Eventhub Connect
- fix: restore the temporary publisher-id remap (`TEMP_PUBLISHER_MAPPING`) on HTTPS ingest; Eventhub Connect still requires the feed URN
- fix: publish NATS WebSocket `:9222` from `just nats-up-docker` so the operator UI live tail reaches the broker from the host
- fix: expand nested OpenAPI schemas (`mediaItem`, `reference`, `contributor`, …) in the docs API reference
- fix: ingest sets Bun `idleTimeout` to 60 s, so a slow `GET /subscriptions` returns a response instead of an empty reply after 10 s
- fix: `GET /subscriptions` skips subscriptions that fail to map (logged as warning) instead of failing the whole list with 500

## [3.0.0-beta.2] - 2026-10-19

### Added

- docs: publisher migration guide, MQTT topic tree, and ACL reference for Eventhub Connect
- feat: add `radio.control` and `radio.data` Zod schemas (Eventhub Connect / MQTT; rejected on HTTPS POST)
- feat: generate AsyncAPI 3 spec from those Zod schemas (`just asyncapi`, Blume `/events`)
- feat: dual-write accepted HTTPS events to MQTT `inbox/{institutionId}` as `svc-ingest` on the CN gateway (Pub/Sub unchanged)
- feat: emit `services[].institutionId` and guarantee URN-shaped `id`/`publisherId` on ingest (`externalId`/`type` still populated, now deprecated; `id` or `externalId`+`type` is required)
- feat: trust optional `MQTT_TLS_CA` (PEM or file path) when connecting to a private mqtts:// hop
- feat: gate plugins Pub/Sub dispatch with `INGEST_PUBLISH_PLUGINS` (exact string `true`; off otherwise)
- ci: start NATS in ingest test jobs so `MQTT_BROKER_URL` connects to the gateway
- feat: NATS-native access layer for eventhub-connect (`src/utils/nats/`, `just connect`) with local JetStream + MQTT gateway
- ci: separate NATS job (`just nats-up-docker`) so MQTT→NATS inbox translation is required
- feat: local NATS auth (RFC §7 users, bcrypt, `allowed_connection_types`, institution-bound ACLs; `just nats-check` / `just nats-reload`)
- feat: keep the ARD core feed in JetStream KV `KV_ARD_FEED`: every connect process reads it on boot (downloading `ARD_FEED_URL` only into an empty bucket), follows new revisions in memory, and `POST /api/update-feed` re-downloads it for the hourly CronJob, keeping the last good revision when the fetch fails
- feat: Connect events (track, control, data) require `creator`, set by the publisher; validation sets `created` to the delivery time and replaces any value sent

### Changed

- feat: read the NATS login from `NATS_USER` and `NATS_PASSWORD`; `NATS_URL` is the server address only
- feat: rename the connect NATS user to `svc-eventhub-connect`, drop unused `svc-operator` and `svc-adapter-radioplayer`, and let that user subscribe to `feedback.>` and `plugin.>`
- refactor: rename the connect sidecar to validation (`src/connect/validation/`, log source `connect.validation`, logs `validation accepted` / `validation rejected` / `validation publish failed`, metric `connect.validation.rejection`); the durable consumer keeps the name `sidecar`
- feat: log the full inbox payload on every `validation rejected` line (prefix past 64 KiB)
- feat: log the full accepted event on every `validation accepted` line, and on `validation publish failed` (same 64 KiB prefix)
- feat: `feedback/{institutionId}` carries the full rejected event as `event` (previously only its type string); each rejections board row expands to it
- feat: `feedback/{institutionId}` follows the HTTPS API errors: `errors[]` with `path`, `message`, `errorCode` replaces `cause`, `message`, `issues`, `disagreed`, and `livestreamId`, and `created` replaces `at`; ownership failures name the offending `services` field, and the board no longer lists deprecated fields
- chore: upgrade dependencies (Google clients, firebase-admin 14, TypeScript 7, Blume 2, Knip 6)

### Fixed

- fix: connect starts validation only once the ARD feed is in KV, so a cold start no longer drops valid events silently once `max_deliver` naks run out
- fix: drop the AsyncAPI `scalar` options Blume 2.2 rejects, so the docs build runs
- fix: start ingest when `MQTT_BROKER_URL` is unset (MQTT hop stays off; Pub/Sub unchanged)

### Removed

- chore: remove the temporary publisher-id remap (`TEMP_PUBLISHER_MAPPING`); the old rbb/hr URNs are listed in the v3 migration guide
- feat: drop the shipped gzip ARD feed fallback and the `.local/ard-feed.json` disk copy; cold start uses KV, else downloads
- chore: remove Datadog `dd-trace` (`DD_TRACE_ENABLED` / `DD_TRACER_ENABLED`)
- chore: remove NanoMQ (local broker, Kubernetes manifest, CI hop)

## [3.0.0-beta.1] - 2026-08-10

### Added

- feat: add integration API testing with `hurl`
- feat: add `mise` for local and CI setup

### Changed

- **BREAKING:** refactor!: remove radiotext event type
- **BREAKING:** refactor!: drop `x-ard-eventhub-uid` header
- refactor: migrate express to hono; use zod for validation
- refactor: lookup users in file not database
- refactor: replace `bun:test` for more universal testing
- chore: improved logging to debug failing events and requests

### Fixed

- **BREAKING:** fix!: adding explicit details about usage of `length` field
- fix: deprecate `trace`
- fix: post with missing header returns correct 401 as documented
- fix: more strict publisher validation; add allowlist for non-core livestreams

## [2.4.0] - 2026-08-07

- docs: migrate documentation site from docsify to Blume (GitHub Pages static build)
- refactor: replace in-service Swagger UI with redirect to docs API reference

## [2.3.4] - 2026-05-12

- refact: remove barrel files

## [2.3.3] - 2026-05-12

- fix: improve error handling for ARD feed download

## [2.3.2] - 2026-02-12

- chore: add a hint for radioplayer
- fix: ensure duration is an integer for radioplayer
- fix: add missing mappings for radioplayer
- chore: add ARD Musikclub to docs

## [2.3.1] - 2026-02-12

- fix: only run radioplayer in non-prod or when requested
- fix: only post dts and radioplayer queues for now playing events

## [2.3.0] - 2026-02-10

- fix: ignore blocked services in common topic
- feat: add radioplayer plugin
- feat: add sops encryption logic

## [2.2.0] - 2026-02-05

- feat: add optional `isFallback` flag to media elements to mark fallback content

## [2.1.2] - 2025-11-27

- feat: enforce endpoint standards
- chore: translate docs into german
- chore: make docs more approachable

## [2.1.1] - 2025-11-27

- fix: temporary publisher mapping for the ARD feed during the migration period
- chore: update dependencies

## [2.1.0] - 2025-11-04

- fix: prevent multiple downloads of the ard feed
- fix: proper publisher lookup
- refact: replace logger import
- refact: migrate tests from jest to `bun:test`
- chore: allow higher expired offset for events

## [2.0.2] - 2025-10-28

- fix: change dockerfile to use bun instead of node

## [2.0.1] - 2025-10-28

- chore: redeploy

## [2.0.0] - 2025-10-16

- refactor: use bun with typescript instead of javascript and node
- refactor: use bun instead of npm to test
- fix: retrieve the feed at the application start
- chore: rename application version

## [1.10.2] - 2025-03-13

- feat: use ard feed api for livestreams, publishers and institutions instead of a local file

## [1.10.1] - 2025-02-21

- chore: remove event duplication for service migrations

## [1.10.0] - 2025-01-07

- refactor: change new radio text event description and sophora tag
- feat: add new radio text event

## [1.9.3] - 2025-01-23

- fix: update publisher `radio3`
- chore: migrate to Bun text lockfile

## [1.9.2] - 2024-10-28

- feat: stop storing the message in the datastore

## [1.9.1] - 2024-09-04

- chore: apply linter suggestions
- feat: add more event duplication IDs

## [1.9.0] - 2024-08-19

- feat: enable event duplication for service migrations

## [1.8.1] - 2024-07-23

- feat: extend contributor roles

## [1.8.0] - 2024-06-26

- chore: upgrade to Node.js v22
- feat: switch subscription names from UUIDv4 to ULID
- chore: swap yarn for bun (package manager only)
- chore: swap eslint for biome (experimental)
- chore: remove table of contents from docs
- chore: add docs about plugins
- chore: add docs about pubsub defaults

## [1.7.3] - 2024-04-23

- chore: updated lots of dependencies

## [1.7.2] - 2023-12-18

- feat: activate `dts` plugin for all institutions

## [1.7.1] - 2023-12-12

- feat: added allow list by institution for `dts` plugin

## [1.7.0] - 2023-10-27

- refactor: drop `contentId` mapping from `dts` plugin

## [1.6.0] - 2023-09-22

- feat: prepare feature flat to toggle `dts` plugin to be opt-out
- feat: add common pubsub topic
- refactor: migrate DTS APIs

## [1.5.2] - 2023-08-08

- fix: replace docker-scan with docker-scout
- fix: remove data from bad-request response
- chore: update dd-trace to `v4`
- chore: update license-compliance to `v2`

## [1.5.1] - 2023-04-04

- feat: add `references` to external broadcast series and shows

## [1.5.0] - 2023-03-14

- fix: stop logging requests on dev
- fix: spelling of `SWR Audio Lab`
- fix: handle invalid format definition
- feat: add `IS_LOCAL` env for local-specific logs and actions
- feat: enable multiple user accounts for DTS plugin
- feat: add test for invalid timestamps
- feat: add custom attributes to pubsub messages
- refactor: move DTS keys from GCP Secrets to env
- refactor: move some event functions to utils
- refactor: replace `moment` with `luxon`
- refactor: remove info logging for sent pubsub events

## [1.4.1] - 2022-12-23

- chore: update `jsonwebtoken` to mitigate CVE-2022-23529

## [1.4.0] - 2022-11-24

- chore: update `express-openapi-validator` to `v5`
- chore: update `google-github-actions` to `v1`
- chore: refactor env check and add google-auth
- chore: add env var checks to mocha-tests
- chore: migrate GitHub Actions from `::set-output` to new format
- chore: migrate to new `google-github-actions/auth` authentication
- fix: decouple logger init from config loading

## [1.3.9] - 2022-10-04

- chore: update dd-trace to `v3`
- chore: update slug to `v8`
- chore: update uuid to `v9`

## [1.3.8] - 2022-08-22

- chore: code-format and linting
- chore: update node-dependencies
- feat: license-compliance with js

## [1.3.7] - 2022-07-25

- chore: update Node.js to `v18`
- chore: update node-utils to `v1.0.0`
- fix: resolve ESLint errors
- fix: reorder core-dump (alphabetically institutions)
- feat: update docker version tag from `package.json`
- feat: add ESLint check to GitHub Actions

## [1.3.6] - 2022-07-18

- chore: add publisherId to logs

## [1.3.5] - 2022-06-21

- update: GitHub Actions to use latest versions
- update: @google-cloud/secret-manager to `v4.0.0`
- update: @google-cloud/datastore to `v7.0.0`
- update: firebase-admin to `v11.0.0`
- use node-crc from `@swrlab/utils`

## [1.3.4] - 2022-06-07

- update: actions/setup-node to `v3.2.0`
- update: @google-cloud/pubsub to `v3.0.1`

## [1.3.3] - 2022-05-10

- add: BR channel `BR Heimat`
- update: dd-trace to `v2.7.0`
- update: google-auth-library to `v8.0.2`

## [1.3.2] - 2022-05-03

- chore: update Node.js to `v16.15`
- fix: require service-name
- update: mocha to `v10.0.0`
- update: /create-or-update-comment to `v2.0.0`

## [1.3.1] - 2022-04-26

- add: SR channels `UNSERDING` and `AntenneSaar`
- update: actions/checkout to `v3.0.2`
- update: actions/setup-node to `v3.1.1`
- update: actions/setup-gcloud to `v0.6.0`

## [1.3.0] - 2022-03-28

- chore: update Node.js to `v16.14.2`
- chore: change name of `Dockerfile`
- chore: update node-crc to `v2`
- add: `rustup` to build process
- fix: `setup-gcloud` default branch

## [1.2.9] - 2022-03-17

- add: new deploy-process for prod
- chore: remove `eslint-plugin-swr`
- chore: update peer-dependencies

## [1.2.8] - 2022-03-15

- chore: update checkout to `v3`
- chore: update dependencies

## [1.2.7] - 2022-03-01

- chore: update setup-node to `v3`
- chore: update dependencies

## [1.2.6] - 2022-02-14

- chore: update Node.js to `v16.14`
- chore: update dependencies
- replace `undici-wrapper` with `@swrlab/utils`

## [1.2.5] - 2022-01-31

- Add: Bremen NEXT channel
- Fix: IDs of new MDR channels

## [1.2.4] - 2022-01-24

- chore: update dependencies
- chore: update README
- Rename NDR `Plus` to `Schlager`

## [1.2.3] - 2021-12-13

- Fix IDs of two MDR channels
- Update Node.js to `v16.13.1`
- Update project dependencies

## [1.2.2] - 2021-11-30

- Add two missing MDR channels
- Update project dependencies
- Update GitHub Actions

## [1.2.1] - 2021-11-16

- Update project dependencies
- Update GitHub Actions

## [1.2.0] - 2021-10-19

- Update Node.js to [v16.11.1](https://nodejs.org/en/blog/vulnerability/oct-2021-security-releases/)
- Update project dependencies
- Update to `python3` in docker
- Swap `node-fetch` for `undici-wrapper`
- Update remaining `console` logs to `logger`
- Update dotenv and config

## [1.1.5] - 2021-09-27

- Update project dependencies
- Update GitHub Actions

## [1.1.4] - 2021-09-13

- Update project dependencies

## [1.1.3] - 2021-07-27

- Update project dependencies

## [1.1.2] - 2021-07-20

- Fix for `dev` and `beta` deployment
- Update project dependencies

## [1.1.1] - 2021-06-30

- Update project dependencies
- Remove deprecated body-parser

## [1.1.0] - 2021-06-01

- Add first external plugin with dts-integration

## [1.0.2] - 2021-05-19

- Minor fixes in Readme and Docs
- Update the OpenAPI specification

## [1.0.1] - 2021-05-10

- Update project dependencies

## [1.0.0] - 2021-04-09

- Fixes in unit tests
- Fixes events checks and errors
- Update project dependencies
- Update OpenApi Docs

## [1.0.0-beta2] - 2021-03-25

- Add trailing 0 in service publisher-ids if number is only 5 digits

## [1.0.0-beta1] - 2021-03-24

🚧 BREAKING CHANGES for `serviceIds` 🚧

- New detailed return output when posting events for each service (`published`, `blocked`, `failed`)
- Improved log output in JSON format for better monitoring
- Now using `services` with required fields `type`, `externalId` and `publisherId` to identify a publishers' channel
- No longer using `serviceIds` as required identification keys
- `event` in the POST body for new events is now called `name` and is no longer required
  - variable is inserted using the event name provided by the URL

## [0.1.7] - 2021-03-23

- Add auth verification for unit tests
- Check `content-type` in unit tests
- Update unit tests for new ESLint config

## [0.1.6] - 2021-03-18

- Allow optional fields in POST /events to be `null`
- Remove field `isInternal` from POST /events

## [0.1.5] - 2021-03-17

- Preventing errors when `institution.name` isn't properly set in the user account
- Enforcing separation between dev/prod topics and subscriptions
- New onboarding and naming docs

## [0.1.4] - 2021-03-17

- Removed `attribution` from required media fields of new events
- Added OpenAPI documentation to the docs
- Update codebase with new ESLint config
- Add necessary ESLint exceptions for project

## [0.1.3] - 2021-03-16

- Hotfix `content-type` bug for error responses
- Updated endpoint structure for `/events`
- Changed order in test.ingest to check topics first, then subscriptions

## [0.1.2] - 2021-03-16

- First deployed prototype
