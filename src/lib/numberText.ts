/*
 * The text a person types into a number field, read the forgiving way: a leading minus (or the typographic
 * one), one decimal mark written as a point or a comma, and spaces or apostrophes as digit grouping
 * ("1 400,50", "1'400.50"). A field never commits text this refuses.
 */

export type NumberTextReading =
   | { kind: 'empty' }
   | { kind: 'number'; value: number }
   | { kind: 'invalid' }

const GROUPING = /[\s'\u00A0\u202F]/g
const NUMBER_PATTERN = /^-?(\d+([.,]\d*)?|[.,]\d+)$/

/** What a typed text holds: nothing, a finite number, or text that is not a number. */
export function readNumberText(text: string): NumberTextReading {
   const compact = text.trim().replace(GROUPING, '').replace('\u2212', '-')
   if (compact === '') return { kind: 'empty' }
   if (!NUMBER_PATTERN.test(compact)) return { kind: 'invalid' }
   const value = Number(compact.replace(',', '.'))
   return Number.isFinite(value) ? { kind: 'number', value } : { kind: 'invalid' }
}

/** A typed percent: a number read as above, with one optional percent sign after it ("50", "50 %", "50%"). */
export function readPercentText(text: string): NumberTextReading {
   return readNumberText(text.trim().replace(/\s*%$/, ''))
}

/** Rounds away float noise from a step (0.1 + 0.2) without losing a real decimal. */
export function shedFloatNoise(value: number): number {
   return Math.round(value * 1e9) / 1e9
}

export interface NumberBounds {
   min?:     number
   max?:     number
   /** Whole numbers only: a typed decimal rounds. */
   integer?: boolean
}

/** A value brought inside the bounds. */
export function boundNumber(value: number, bounds: NumberBounds): number {
   let bounded = bounds.integer ? Math.round(value) : value
   if (bounds.min !== undefined) bounded = Math.max(bounds.min, bounded)
   if (bounds.max !== undefined) bounded = Math.min(bounds.max, bounded)
   return shedFloatNoise(bounded)
}

/** The value one arrow press away: `step` up or down from `current` (0 when there is none), then bounded. */
export function stepNumber(current: number | null, step: number, direction: 1 | -1, bounds: NumberBounds): number {
   return boundNumber((current ?? 0) + step * direction, bounds)
}

/** A number as the field shows it for editing: plain, a point for the decimal mark, no grouping. */
export function numberEditText(value: number | null): string {
   return value === null ? '' : String(shedFloatNoise(value))
}
