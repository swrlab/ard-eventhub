<script setup lang="ts">
import type { FeedCatalogReport, KnownLivestream } from '#types'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { formatStamp } from '../format'
import { tailRoute } from '../tail-state'
import { usePoll } from '../use-poll'

const query = ref('')
const { data, error, loading } = usePoll<FeedCatalogReport>(() => '/api/feed/catalog')

const rows = computed(() => {
	const entries = data.value?.entries ?? []
	const needle = query.value.trim().toLowerCase()
	if (!needle) return entries
	return entries.filter((entry) =>
		[
			entry.title,
			entry.id,
			entry.publisher.id,
			entry.publisher.title,
			entry.institution?.id,
			entry.institution?.title,
		].some((value) => value?.toLowerCase().includes(needle))
	)
})

const feedCount = computed(() => data.value?.entries.filter((entry) => !entry.overlay).length ?? 0)
const overlayCount = computed(() => data.value?.entries.filter((entry) => entry.overlay).length ?? 0)

/**
 * Station label. Publisher title when the feed has one, otherwise the publisher URN.
 * @param entry - Catalog row
 * @returns Label
 */
const publisherLabel = (entry: KnownLivestream): string => entry.publisher.title || entry.publisher.id

/**
 * Where the row came from.
 * @param entry - Catalog row
 * @returns `overlay` or `feed`
 */
const origin = (entry: KnownLivestream): string => (entry.overlay ? 'overlay' : 'feed')

/** Feed item JSON for one livestream, loaded when its row opens. */
type ItemView = { status: 'loading' } | { status: 'ok'; json: string } | { status: 'error'; message: string }

/** Livestream URN whose JSON row is open, or null. */
const expanded = ref<string | null>(null)

/** Loaded feed items by livestream URN. The feed changes rarely, so an item is fetched once per page view. */
const items = ref<Record<string, ItemView>>({})

/**
 * Error text from a JSON error body.
 * @param body - Parsed response
 * @param status - HTTP status, used when the body has no `error`
 * @returns Message for the row
 */
const errorText = (body: unknown, status: number): string =>
	typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
		? body.error
		: `HTTP ${status}`

/**
 * Pretty JSON of a loaded item.
 * @param id - Livestream URN
 * @returns JSON text, or null while loading or after an error
 */
const itemJson = (id: string): string | null => {
	const view = items.value[id]
	return view?.status === 'ok' ? view.json : null
}

/**
 * Error of a failed item load.
 * @param id - Livestream URN
 * @returns Message, or null when the load did not fail
 */
const itemError = (id: string): string | null => {
	const view = items.value[id]
	return view?.status === 'error' ? view.message : null
}

/**
 * Open or close the JSON row of one livestream. Opening loads `/api/feed/item` the first time.
 * @param id - Livestream URN
 */
const toggleItem = async (id: string): Promise<void> => {
	if (expanded.value === id) {
		expanded.value = null
		return
	}
	expanded.value = id
	if (items.value[id]?.status === 'ok' || items.value[id]?.status === 'loading') return
	items.value[id] = { status: 'loading' }
	try {
		const response = await fetch(`/api/feed/item?id=${encodeURIComponent(id)}`)
		const body: unknown = await response.json()
		items.value[id] = response.ok
			? { status: 'ok', json: JSON.stringify(body, null, 2) }
			: { status: 'error', message: errorText(body, response.status) }
	} catch (failure) {
		items.value[id] = { status: 'error', message: failure instanceof Error ? failure.message : 'request failed' }
	}
}
</script>

<template>
	<section>
		<header class="mb-5 max-w-3xl">
			<h1 class="text-xl text-heading">feed</h1>
			<p v-if="data" class="mt-1 font-mono text-sm text-muted">
				built {{ formatStamp(data.generatedAt) }} · fetched {{ formatStamp(data.lastSuccessAt) }}
			</p>
			<p class="mt-2 text-sm text-muted/80">
				Klick auf den Namen, dann siehst du die Live-Ansicht. Die ID ist die Kennung, unter der die Meldungen ankommen.
				„overlay“ heißt: der Sender fehlt im normalen ARD-Verzeichnis und ist nur erlaubt, wenn der Absender stimmt.
			</p>
			<p v-if="data?.note" class="mt-2 text-sm text-muted/70">{{ data.note }}</p>
		</header>
		<p v-if="loading" class="font-mono text-sm text-muted/70">reading…</p>
		<p v-else-if="error" class="font-mono text-sm text-warning">{{ error }}</p>
		<template v-else-if="data">
			<p v-if="data.lastError" class="mb-3 font-mono text-sm text-warning">{{ data.lastError }}</p>
			<div class="mb-4 flex flex-wrap items-baseline gap-4">
				<input v-model="query" class="field w-80 max-w-full" placeholder="station, house, or urn" spellcheck="false" />
				<p class="font-mono text-xs text-muted">
					{{ feedCount }} feed · {{ overlayCount }} overlay · {{ rows.length }} shown
				</p>
			</div>
			<p v-if="!rows.length" class="font-mono text-sm text-muted">no match</p>
			<div v-else class="overflow-x-auto">
				<table class="board">
					<thead>
						<tr>
							<th>livestream</th>
							<th>publisher</th>
							<th>institution</th>
							<th>id</th>
							<th>from</th>
							<th><span class="sr-only">feed item</span></th>
						</tr>
					</thead>
					<tbody>
						<template v-for="entry in rows" :key="`${entry.id}|${entry.publisher.id}`">
							<tr>
								<td>
									<RouterLink class="text-link" :to="tailRoute(entry.id)">{{ entry.title }}</RouterLink>
								</td>
								<td :title="entry.publisher.id">{{ publisherLabel(entry) }}</td>
								<td :title="entry.institution?.id ?? ''">{{ entry.institution?.title || '—' }}</td>
								<td class="max-w-xs break-all font-mono text-xs text-muted">{{ entry.id }}</td>
								<td :class="entry.overlay ? 'text-warning' : 'text-muted'">{{ origin(entry) }}</td>
								<td>
									<button
										v-if="!entry.overlay"
										type="button"
										class="cursor-pointer text-link hover:text-heading"
										:aria-expanded="expanded === entry.id"
										@click="toggleItem(entry.id)"
									>
										{{ expanded === entry.id ? 'hide json' : 'json' }}
									</button>
								</td>
							</tr>
							<tr v-if="expanded === entry.id && !entry.overlay">
								<td colspan="6">
									<p v-if="items[entry.id]?.status === 'loading'" class="text-muted/70">reading…</p>
									<p v-else-if="itemError(entry.id)" class="text-warning">{{ itemError(entry.id) }}</p>
									<pre
										v-else-if="itemJson(entry.id)"
										class="overflow-x-auto font-mono text-xs leading-5 whitespace-pre text-text"
										>{{ itemJson(entry.id) }}</pre>
									<p class="mt-1 text-xs text-muted/70">ohne images und binaries</p>
								</td>
							</tr>
						</template>
					</tbody>
				</table>
			</div>
		</template>
	</section>
</template>
