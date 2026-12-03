<script setup lang="ts">
import type { Rejection, RejectionsReport } from '#types'
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { formatClock } from '../format'
import { errorKind, errorPath } from '../rejection-errors'
import { tailRoute } from '../tail-state'
import { usePoll } from '../use-poll'

const route = useRoute()
const router = useRouter()
const institution = computed(() => (typeof route.query.institution === 'string' ? route.query.institution : ''))
const draft = ref(institution.value)

watch(institution, (value) => {
	draft.value = value
})

const { data, error, loading } = usePoll<RejectionsReport>(() => {
	const value = institution.value.trim()
	return value ? `/api/rejections?institution=${encodeURIComponent(value)}` : '/api/rejections'
})

/**
 * Event as the board shows it. Text events (not JSON) stay as they arrived.
 * @param event - Rejected inbox event
 * @returns Indented JSON, or the text
 */
const pretty = (event: unknown): string => (typeof event === 'string' ? event : JSON.stringify(event, null, 2))

/**
 * Station name as on the on-air board: publisher title, then institution title.
 * @param row - Board row
 * @returns Name for the first line, which links to the tail
 */
const nameOf = (row: Rejection): string => row.publisherTitle ?? row.institutionTitle ?? 'not in feed'

/**
 * Second line under the name: the institution title, or its URN when the feed has no title for it.
 * @param row - Board row
 * @returns Institution text, or null when the name already is the institution
 */
const subOf = (row: Rejection): string | null => {
	if (row.publisherTitle) return row.institutionTitle ?? row.institutionId
	if (row.institutionTitle) return null
	return row.institutionId
}

const apply = (): void => {
	const value = draft.value.trim()
	void router.replace(value ? { query: { institution: value } } : { query: {} })
}

const clearFilter = (): void => {
	draft.value = ''
	apply()
}
</script>

<template>
	<section>
		<header class="mb-5 max-w-3xl">
			<h1 class="text-xl text-heading">rejections</h1>
			<p class="mt-1 text-sm text-muted/80">
				Hier stehen die letzten abgelehnten Meldungen, pro Fehler eine Zeile. Der Filter bleibt beim Neuladen erhalten.
			</p>
		</header>
		<form class="mb-5 flex flex-wrap items-end gap-3" @submit.prevent="apply">
			<label class="flex flex-col gap-1 text-sm text-muted/80">
				institution
				<input v-model="draft" class="field w-80 max-w-full" placeholder="urn:ard:institution:…" spellcheck="false" />
			</label>
			<button type="submit" class="press">filter</button>
			<button v-if="institution" type="button" class="press" @click="clearFilter">clear</button>
		</form>
		<p v-if="loading" class="font-mono text-sm text-muted/70">reading…</p>
		<p v-else-if="error" class="font-mono text-sm text-warning">{{ error }}</p>
		<template v-else-if="data">
			<p v-if="data.error" class="mb-3 font-mono text-sm text-warning">{{ data.error }}</p>
			<p v-if="!data.rejections.length && !data.error" class="font-mono text-sm text-muted">
				{{ data.note ?? 'no rejection on feedback.>' }}
			</p>
			<div v-else class="overflow-x-auto">
				<table class="board">
					<thead>
						<tr>
							<th>time</th>
							<th>station</th>
							<th>event</th>
							<th>errors</th>
						</tr>
					</thead>
					<tbody>
						<tr
							v-for="row in data.rejections"
							:key="`${row.created}|${row.subject ?? ''}|${JSON.stringify(row.errors)}`"
						>
							<td class="whitespace-nowrap">{{ formatClock(row.created) }}</td>
							<td class="max-w-xs">
								<p v-if="row.livestreamId" class="font-sans text-sm font-medium">
									<RouterLink
										class="text-link hover:text-heading"
										:to="tailRoute(row.livestreamId)"
										:title="row.livestreamId"
									>
										{{ nameOf(row) }}
									</RouterLink>
								</p>
								<p v-else class="font-sans text-sm text-muted">no livestream</p>
								<p v-if="subOf(row)" class="text-xs break-all text-muted/80">{{ subOf(row) }}</p>
							</td>
							<td class="max-w-sm">
								<p class="whitespace-nowrap">{{ row.eventType ?? '—' }}</p>
								<p v-if="row.title" class="font-sans text-sm">{{ row.title }}</p>
								<p v-if="row.artist" class="font-sans text-xs text-muted">{{ row.artist }}</p>
								<p v-if="row.playlistItemId" class="mt-1 text-xs break-all text-muted/70" title="playlistItemId">
									{{ row.playlistItemId }}
								</p>
							</td>
							<td class="max-w-xl">
								<p v-if="!row.errors.length" class="text-muted">—</p>
								<ul v-else class="space-y-1.5">
									<li v-for="item in row.errors" :key="`${item.path}|${item.message}`">
										<p class="flex flex-wrap items-baseline gap-x-2">
											<span class="break-all text-warning" :title="item.path">{{ errorPath(item.path) }}</span>
											<span
												class="border border-border px-1 text-[0.7rem] leading-4 text-muted"
												:title="item.errorCode"
											>
												{{ errorKind(item.errorCode) }}
											</span>
										</p>
										<p class="font-sans text-sm break-words text-text">{{ item.message }}</p>
									</li>
								</ul>
								<details v-if="row.event !== null || row.subject" class="mt-2">
									<summary class="cursor-pointer text-xs text-link">event json</summary>
									<p v-if="row.subject" class="mt-2 text-xs break-all text-muted/70">{{ row.subject }}</p>
									<pre
										v-if="row.event !== null"
										class="mt-2 overflow-x-auto font-mono text-xs leading-5 break-normal whitespace-pre text-text"
										>{{ pretty(row.event) }}</pre>
								</details>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		</template>
	</section>
</template>
