<script setup lang="ts">
import type { MetaReport, ZoneConnectionsBoard, ZoneUserRow } from '#types'
import { computed } from 'vue'
import { inject, ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { formatAge } from '../format'
import { usePoll } from '../use-poll'
import { loadZoneBoard, zoneSources } from '../zone-connections'

const now = inject<Ref<number>>('now', ref(Date.now()))
const meta = inject<Ref<MetaReport | null>>('meta', ref(null))
const route = useRoute()
const router = useRouter()

const sources = computed(() => zoneSources(meta.value, window.location))
// The poll key changes when meta adds the peer zones, so the board reloads with them.
const { data, error, loading } = usePoll<ZoneConnectionsBoard>(
	() => sources.value.map((source) => source.url).join(' '),
	() => loadZoneBoard(sources.value)
)

const selected = computed(() => (typeof route.query.user === 'string' ? route.query.user : ''))
const localOnly = computed(() => route.query.scope === 'local')
const failedZones = computed(() => (data.value?.zones ?? []).filter((zone) => zone.error && !zone.local))
const localCount = computed(() => (data.value?.connections ?? []).filter((row) => row.local).length)

const connections = computed(() => {
	let rows = data.value?.connections ?? []
	if (localOnly.value) rows = rows.filter((row) => row.local)
	if (selected.value) rows = rows.filter((row) => row.user === selected.value)
	return rows
})

/**
 * What a user may publish or read: its institutions, else its allowed subjects.
 * @param user - Configured user row
 * @returns One entry per line, empty when the user has neither
 */
const permitted = (user: ZoneUserRow): string[] => (user.institutions.length > 0 ? user.institutions : user.allows)

const toggleUser = (username: string): void => {
	const query = { ...route.query }
	if (selected.value === username) delete query.user
	else query.user = username
	void router.replace({ query })
}

const setScope = (scope: 'local' | 'all'): void => {
	const query = { ...route.query }
	if (scope === 'local') query.scope = 'local'
	else delete query.scope
	void router.replace({ query })
}
</script>

<template>
	<section>
		<header class="mb-5 max-w-3xl">
			<h1 class="text-xl text-heading">connections</h1>
			<p class="mt-1 text-sm text-muted/80">
				Alle konfigurierten User mit Verbindungsdetails im Cluster. „local“ zählt den NATS-Knoten dieser Zone, „total“
				alle Zonen, die geantwortet haben.
			</p>
		</header>
		<p v-if="loading" class="font-mono text-sm text-muted/70">reading…</p>
		<p v-else-if="error" class="font-mono text-sm text-warning">{{ error }}</p>
		<template v-else-if="data">
			<p v-if="data.error" class="mb-3 font-mono text-sm text-warning">{{ data.error }}</p>
			<p v-if="data.note" class="mb-3 font-mono text-sm text-warning">{{ data.note }}</p>
			<p class="mb-3 font-mono text-sm text-muted/80">
				zones
				<template v-for="zone in data.zones" :key="zone.zone">
					·
					<span :class="zone.error ? 'text-warning' : ''" :title="zone.error ?? undefined">
						{{ zone.zone || 'local' }}{{ zone.local ? ' (here)' : '' }}{{ zone.error ? ' ✗' : '' }}
					</span>
				</template>
			</p>
			<p v-if="failedZones.length" class="mb-3 text-sm text-warning">
				„total“ ohne {{ failedZones.map((zone) => `${zone.zone} (${zone.error})`).join(', ') }}.
			</p>
			<div class="overflow-x-auto">
				<table class="board">
					<thead>
						<tr>
							<th>user</th>
							<th>issued</th>
							<th>local</th>
							<th>total</th>
							<th>type</th>
							<th>permitted</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="user in data.users" :key="user.username">
							<td>
								<button
									type="button"
									class="cursor-pointer border-0 bg-transparent p-0 text-left font-mono text-[0.8rem]"
									:class="selected === user.username ? 'text-link' : ''"
									@click="toggleUser(user.username)"
								>
									{{ user.username }}
								</button>
							</td>
							<td>{{ user.issued ?? '—' }}</td>
							<td :class="user.local === 0 ? 'text-muted/60' : ''">{{ user.local }}</td>
							<td :class="user.total === 0 ? 'text-muted/60' : ''">{{ user.total }}</td>
							<td>{{ user.connectionTypes.length ? user.connectionTypes.join(' ') : 'any' }}</td>
							<td class="max-w-md break-all">
								<p v-for="(entry, index) in permitted(user)" :key="`${index}-${entry}`">{{ entry }}</p>
								<p v-if="!permitted(user).length">—</p>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
			<div class="mt-8 mb-3 flex flex-wrap items-baseline gap-4">
				<h2 class="text-base text-heading">live sockets{{ selected ? ` · ${selected}` : '' }}</h2>
				<div class="flex gap-3 font-mono text-sm">
					<button
						type="button"
						class="cursor-pointer border-0 bg-transparent p-0"
						:class="localOnly ? 'text-muted/80' : 'text-link'"
						@click="setScope('all')"
					>
						total {{ data.connections.length }}
					</button>
					<button
						type="button"
						class="cursor-pointer border-0 bg-transparent p-0"
						:class="localOnly ? 'text-link' : 'text-muted/80'"
						@click="setScope('local')"
					>
						local {{ localCount }}
					</button>
				</div>
			</div>
			<p v-if="!connections.length" class="font-mono text-sm text-muted">no clients connected</p>
			<div v-else class="overflow-x-auto">
				<table class="board">
					<thead>
						<tr>
							<th>user</th>
							<th>type</th>
							<th>server</th>
							<th>address</th>
							<th>since</th>
							<th>last activity</th>
							<th>client</th>
							<th>subscriptions</th>
						</tr>
					</thead>
					<tbody>
						<tr v-for="row in connections" :key="`${row.server}-${row.cid}`">
							<td>{{ row.user || '—' }}</td>
							<td>{{ row.type ?? '—' }}</td>
							<td>{{ row.server }}</td>
							<td>{{ row.ip || '—' }}</td>
							<td>{{ formatAge(row.connectedAt, now) }}</td>
							<td>{{ formatAge(row.lastActivity, now) }}</td>
							<td>{{ row.mqttClient || row.name || '—' }}</td>
							<td class="max-w-md break-all">
								<p v-for="(subject, index) in row.subscriptions" :key="`${index}-${subject}`">{{ subject }}</p>
								<p v-if="!row.subscriptions.length">—</p>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</template>
	</section>
</template>
