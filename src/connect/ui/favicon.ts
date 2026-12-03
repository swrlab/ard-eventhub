import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Stages with their own favicon color. Design source: Figma "Connect Dashboard" page, components `Favicon` (SVG, 32px) and `Touch Icon` (180px). */
const FAVICON_STAGES = ['dev', 'test', 'prod'] as const

/** Favicon file name. `local` is the ARD blue icon for a process without a known `STAGE`. */
export type FaviconVariant = (typeof FAVICON_STAGES)[number] | 'local'

/** Icon files of one variant. Safari ignores SVG favicons, so the PNGs are its fallback. */
export type FaviconFiles = {
	/** 32px master as SVG, for browsers that take SVG icons. */
	svg: string
	/** 32×32 PNG, the `icon` fallback and `/favicon.ico`. */
	png32: Uint8Array<ArrayBuffer>
	/** 180×180 PNG for `apple-touch-icon`. */
	png180: Uint8Array<ArrayBuffer>
}

/**
 * Whether a stage has its own favicon.
 * @param stage - `STAGE` of this process
 * @returns True for dev, test, and prod
 */
const isFaviconStage = (stage: string): stage is (typeof FAVICON_STAGES)[number] =>
	FAVICON_STAGES.some((known) => known === stage)

/**
 * Favicon variant for a stage: dev red, test orange, prod green, anything else ARD blue.
 * @param stage - `STAGE` of this process, empty when unset
 * @returns Variant name, which is also the file name prefix under `favicons/`
 */
export const faviconVariant = (stage: string): FaviconVariant => (isFaviconStage(stage) ? stage : 'local')

/**
 * Favicon files for a stage, read from `src/connect/ui/favicons/`.
 * @param stage - `STAGE` of this process, empty when unset
 * @returns SVG and PNG icons of that stage
 */
export const readFavicons = (stage: string): FaviconFiles => {
	const variant = faviconVariant(stage)
	const dir = join(import.meta.dirname, 'favicons')
	return {
		svg: readFileSync(join(dir, `${variant}.svg`), 'utf8'),
		png32: new Uint8Array(readFileSync(join(dir, `${variant}-32.png`))),
		png180: new Uint8Array(readFileSync(join(dir, `${variant}-180.png`))),
	}
}
