import { test } from '@cross/test'
import { assertEquals, assertRejects } from '@std/assert'
import { natsAccess } from './_client.ts'
import { inboxMqttTopic, inboxSubject } from './subjects.ts'
import {
	BROKER_PASSWORD,
	MQTT_URL,
	NATS_SERVERS,
	connectMqttUser,
	skipUnlessNats,
	tryConnectService,
} from './test-broker.ts'

const SWR_INSTITUTION_ID = 'urn:ard:institution:a3004ff924ece1a2'
const SHARED_INSTITUTION_ID = 'urn:ard:institution:b71c0e4d9a25f338'
const PUB_SWR = 'pub-swr-2026-06-26'
const PUB_SHARED = 'pub-shared-playout-2026-06-26'
const SUB_ARD_SOUNDS = 'sub-ard-sounds-2026-06-26'
const SUB_ALL = 'sub-all-2026-12-16'
const SVC_INGEST = 'svc-ingest'

const MQTT_V311 = 4

/**
 * Publish MQTT QoS 1 and return whether the client accepted it.
 * @param username - Config user
 * @param institutionId - Inbox institution URN
 * @returns Resolves when publish completes
 */
const mqttPublishInbox = async (username: string, institutionId: string): Promise<void> => {
	const client = await connectMqttUser(username, BROKER_PASSWORD)
	try {
		await Promise.race([
			client.publishAsync(inboxMqttTopic(institutionId), JSON.stringify({ from: username }), {
				qos: 1,
				retain: false,
			}),
			new Promise<never>((_, reject) => setTimeout(() => reject(new Error('mqtt publish timeout')), 4_000)),
		])
	} finally {
		await client.endAsync()
	}
}

/**
 * Wait briefly for an inbox message that must not arrive.
 * @param nc - Service connection
 * @param institutionId - Inbox to watch
 * @returns True when a message arrived
 */
const inboxSawMessage = async (
	nc: NonNullable<Awaited<ReturnType<typeof tryConnectService>>>,
	institutionId: string
): Promise<boolean> => {
	const sub = nc.subscribe(inboxSubject(institutionId), { max: 1 })
	const seen = (async () => {
		for await (const message of sub) {
			void message
			return true
		}
		return false
	})()
	return await Promise.race([seen, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 800))])
}

test('anonymous NATS connect is rejected', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	await natsAccess.drain(nc)
	await assertRejects(() => natsAccess.connect({ servers: NATS_SERVERS }))
})

test('publisher can MQTT-publish to its inbox and not to another institution', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	try {
		const allowed = inboxSawMessage(nc, SWR_INSTITUTION_ID)
		await mqttPublishInbox(PUB_SWR, SWR_INSTITUTION_ID)
		assertEquals(await allowed, true)

		const leaked = inboxSawMessage(nc, SHARED_INSTITUTION_ID)
		await mqttPublishInbox(PUB_SWR, SHARED_INSTITUTION_ID).catch(() => undefined)
		assertEquals(await leaked, false)
	} finally {
		await natsAccess.drain(nc)
	}
})

test('svc-ingest can MQTT-publish to every institution inbox', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	try {
		for (const institutionId of [SWR_INSTITUTION_ID, SHARED_INSTITUTION_ID]) {
			const seen = inboxSawMessage(nc, institutionId)
			await mqttPublishInbox(SVC_INGEST, institutionId)
			assertEquals(await seen, true)
		}
	} finally {
		await natsAccess.drain(nc)
	}
})

test('sub- user cannot publish', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	try {
		const leaked = inboxSawMessage(nc, SWR_INSTITUTION_ID)
		await mqttPublishInbox(SUB_ARD_SOUNDS, SWR_INSTITUTION_ID).catch(() => undefined)
		assertEquals(await leaked, false)
	} finally {
		await natsAccess.drain(nc)
	}
})

test('MQTT radio/# subscription is granted when the ACL allows radio.> and radio', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	await natsAccess.drain(nc)

	const client = await connectMqttUser(SUB_ALL, BROKER_PASSWORD)
	try {
		const granted = await client.subscribeAsync('radio/#', { qos: 1 })
		assertEquals(granted.length, 1)
		// SUBACK 128 (0x80) means the broker denied the filter.
		assertEquals(granted[0]?.qos, 1)
	} finally {
		await client.endAsync()
	}
})

test('MQTT credential is rejected on the NATS port; a WebSocket-only user is rejected on MQTT', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	await natsAccess.drain(nc)

	await assertRejects(() =>
		natsAccess.connect({
			servers: NATS_SERVERS,
			user: PUB_SWR,
			password: BROKER_PASSWORD,
		})
	)

	await assertRejects(() =>
		natsAccess.connect({
			servers: NATS_SERVERS,
			user: SVC_INGEST,
			password: BROKER_PASSWORD,
		})
	)

	await assertRejects(() => connectMqttUser('sub-ui', BROKER_PASSWORD))
})

test('multi-institution publisher can MQTT-publish to each allowed inbox', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	try {
		for (const institutionId of [SWR_INSTITUTION_ID, SHARED_INSTITUTION_ID]) {
			const seen = inboxSawMessage(nc, institutionId)
			await mqttPublishInbox(PUB_SHARED, institutionId)
			assertEquals(await seen, true)
		}
	} finally {
		await natsAccess.drain(nc)
	}
})

test('ACL does not inspect payload — shared publisher can misroute a livestream (validation step 10)', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	try {
		const payload = {
			type: 'de.ard.eventhub.v1.radio.track.playing',
			services: [{ institutionId: SWR_INSTITUTION_ID }],
		}
		const seen = new Promise<string>((resolve, reject) => {
			const sub = nc.subscribe(inboxSubject(SHARED_INSTITUTION_ID), { max: 1 })
			const timer = setTimeout(() => reject(new Error('timeout')), 5_000)
			void (async () => {
				for await (const msg of sub) {
					clearTimeout(timer)
					resolve(msg.string())
				}
			})()
		})
		const client = await connectMqttUser(PUB_SHARED, BROKER_PASSWORD)
		try {
			await client.publishAsync(inboxMqttTopic(SHARED_INSTITUTION_ID), JSON.stringify(payload), {
				qos: 1,
				retain: false,
			})
		} finally {
			await client.endAsync()
		}
		assertEquals(JSON.parse(await seen).services[0].institutionId, SWR_INSTITUTION_ID)
	} finally {
		await natsAccess.drain(nc)
	}
})

test('MQTT URL without credentials cannot use the gateway', async () => {
	const nc = await tryConnectService()
	if (skipUnlessNats(nc)) {
		return
	}
	await natsAccess.drain(nc)
	const mqtt = await import('mqtt')
	await assertRejects(() =>
		mqtt.default.connectAsync(MQTT_URL, {
			protocolVersion: MQTT_V311,
			connectTimeout: 3_000,
		})
	)
})
