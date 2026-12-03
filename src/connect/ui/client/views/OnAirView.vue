<script setup lang="ts">
import type { OnAirControl, OnAirStation, OnAirReport } from '#types'
import { inject, ref, type Ref } from 'vue'
import { RouterLink } from 'vue-router'
import { type AgeStatus, ageStatus, formatAge, formatRemain } from '../format'
import { tailRoute } from '../tail-state'
import { usePoll } from '../use-poll'

const now = inject<Ref<number>>('now', ref(Date.now()))
const { data, error, loading } = usePoll<OnAirReport>(() => '/api/on-air')

/** Status dot color per age status. */
const DOT: Record<AgeStatus, string> = { idle: 'bg-muted', ok: 'bg-ok', stale: 'bg-warning', silent: 'bg-danger' }

/** Age text color per age status. No event time at all is a warning, as before. */
const AGE: Record<AgeStatus, string> = {
	idle: 'text-warning',
	ok: 'text-heading',
	stale: 'text-warning',
	silent: 'text-danger',
}

/**
 * Status of one station from its last event.
 * @param station - Board row
 * @returns Age status
 */
const statusOf = (station: OnAirStation): AgeStatus => ageStatus(station.lastEventAt, now.value)

/**
 * Station name: the publisher title from the feed, otherwise the institution title.
 * A livestream without a feed row has neither.
 * @param station - Board row
 * @returns Name for the first line, which links to the tail
 */
const nameOf = (station: OnAirStation): string => station.publisherTitle ?? station.institutionTitle ?? 'not in feed'

/**
 * Second line under the name: the institution, unless the name already is the institution.
 * @param station - Board row
 * @returns Institution title, or null
 */
const subOf = (station: OnAirStation): string | null => (station.publisherTitle ? station.institutionTitle : null)

/**
 * Control flag as text, with the time left while it is valid.
 * @param control - Retained control
 * @returns `ad on · 2m 14s`
 */
const controlLine = (control: OnAirControl): string => {
	const flag = control.name ?? 'control'
	const bit = control.state === null ? '' : control.state ? ' on' : ' off'
	const remain = formatRemain(control.validUntil, now.value)
	return remain ? `${flag}${bit} · ${remain}` : `${flag}${bit}`
}

/**
 * Whether a control flag is on and still valid.
 * @param control - Retained control
 * @returns True while the flag is on and `validUntil` has not passed
 */
const controlActive = (control: OnAirControl): boolean =>
	control.state === true && formatRemain(control.validUntil, now.value) !== 'lapsed'
</script>

<template>
	<section>
		<header class="mb-5 max-w-3xl">
			<h1 class="text-xl text-heading">on-air</h1>
			<p class="mt-1 text-sm text-muted/80">
				Oben stehen die Sender, von denen am längsten nichts mehr kam. Die Liste aktualisiert sich von selbst.
			</p>
		</header>
		<p v-if="loading" class="font-mono text-sm text-muted/70">reading…</p>
		<p v-else-if="error" class="font-mono text-sm text-warning">{{ error }}</p>
		<p v-else-if="data?.error" class="font-mono text-sm text-warning">{{ data.error }}</p>
		<p v-else-if="!data?.stations.length" class="font-mono text-sm text-muted">
			{{ data?.note ?? 'no retained radio subject on this cluster' }}
		</p>
		<div v-else class="overflow-x-auto">
			<p v-if="data.truncated" class="mb-3 font-mono text-sm text-warning">subject list truncated at 200</p>
			<table class="board">
				<thead>
					<tr>
						<th class="w-8"><span class="sr-only">status</span></th>
						<th>station</th>
						<th>last event</th>
						<th>now playing</th>
						<th>next</th>
						<th>control</th>
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="station in data.stations"
						:key="station.livestreamId"
						:class="statusOf(station) === 'silent' ? 'bg-danger/8' : ''"
					>
						<td>
							<span
								class="status-dot mt-1.5 ml-2.5 block h-2 w-2"
								:class="DOT[statusOf(station)]"
								:title="statusOf(station)"
							></span>
						</td>
						<td class="max-w-xs">
							<p class="font-sans text-sm font-medium">
								<RouterLink class="text-link hover:text-heading" :to="tailRoute(station.livestreamId)">
									{{ nameOf(station) }}
								</RouterLink>
							</p>
							<p v-if="subOf(station)" class="text-xs text-muted/80">{{ subOf(station) }}</p>
						</td>
						<td class="whitespace-nowrap" :class="AGE[statusOf(station)]">
							{{ formatAge(station.lastEventAt, now) }}
						</td>
						<td class="max-w-sm">
							<p class="font-sans text-sm">{{ station.playing?.title ?? '—' }}</p>
							<p v-if="station.playing?.artist" class="font-sans text-xs text-muted">{{ station.playing.artist }}</p>
						</td>
						<td class="max-w-xs">
							<p class="font-sans text-sm text-muted">{{ station.next?.title ?? '—' }}</p>
						</td>
						<td>
							<span
								v-if="station.control"
								class="inline-block border px-2 py-0.5 text-xs whitespace-nowrap"
								:class="
									controlActive(station.control) ? 'border-link bg-link/12 text-link' : 'border-border text-muted'
								"
							>
								{{ controlLine(station.control) }}
							</span>
							<span v-else class="text-muted">—</span>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>
</template>
