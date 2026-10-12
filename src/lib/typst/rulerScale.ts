/*
 * The ticks of the Typst page's rulers: how far apart the minor ticks and the labels sit for a unit at a scale, and
 * the ticks along one edge of a page, counted from the paper's edge in the unit lengths show in. Minor ticks stay at
 * least 5 px apart and labels at least 30 px (46 px in inches, so the usual zooms label whole inches); a half tick
 * marks the middle between two labels when it falls on a minor tick.
 */

// -- Type Imports --
import type { LengthUnit } from '../lengthUnits'

// -- Utils Imports --
import { decimalText, MM_PER_UNIT } from '../lengthUnits'

// #############
// # CONSTANTS #
// #############

/** The rulers' thickness, and the corner box's side. */
export const RULER_SIZE_PX = 20

export const MIN_MINOR_GAP_PX = 5
export const MIN_LABEL_GAP_PX = 30
export const MIN_INCH_LABEL_GAP_PX = 46

/** How far a tick reaches into the ruler from its inner edge. */
export const TICK_LENGTH_PX: Readonly<Record<TickKind, number>> = { label: 9, half: 6, minor: 3 }

// The spacings a ruler picks from, in the unit, finest first.
const SPACINGS: Readonly<Record<LengthUnit, { minors: readonly number[]; labels: readonly number[] }>> = {
   mm: { minors: [0.5, 1, 2, 5, 10, 20, 50], labels: [5, 10, 20, 50, 100, 200] },
   cm: { minors: [0.05, 0.1, 0.2, 0.5, 1, 2, 5], labels: [0.5, 1, 2, 5, 10, 20] },
   in: { minors: [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1], labels: [0.25, 0.5, 1, 2, 5] },
   pt: { minors: [1, 2, 5, 10, 20, 50, 100], labels: [10, 20, 50, 100, 200, 500] },
}

// Two spacings this close in the unit are the same one.
const SAME_VALUE = 1e-6

// #########
// # TYPES #
// #########

export type TickKind = 'label' | 'half' | 'minor'

/** A ruler's spacing at one scale, in the unit: the minor step, the labelled step, and the half step between two
 *  labels (null when it falls between minor ticks). */
export interface TickPlan {
   unit:      LengthUnit
   minorStep: number
   labelStep: number
   halfStep:  number | null
   /** The minor step in millimetres. */
   minorMm:   number
}

/** One tick: its distance from the paper's edge in millimetres, and its value in the unit. */
export interface RulerTick {
   offsetMm: number
   kind:     TickKind
   value:    number
}

// ##############
// # PUBLIC API #
// ##############

/** The spacing of a ruler in `unit` where one millimetre takes `pxPerMm` screen pixels. */
export function tickPlan(unit: LengthUnit, pxPerMm: number): TickPlan {
   const { minors, labels } = SPACINGS[unit]
   const pxPerUnit = MM_PER_UNIT[unit] * pxPerMm
   const minorStep = minors.find(step => step * pxPerUnit >= MIN_MINOR_GAP_PX) ?? minors[minors.length - 1]
   const labelGap = unit === 'in' ? MIN_INCH_LABEL_GAP_PX : MIN_LABEL_GAP_PX
   const labelStep = labels.find(step => step * pxPerUnit >= labelGap && isMultiple(step, minorStep)) ?? labels[labels.length - 1]
   const half = labelStep / 2
   const halfStep = half > minorStep - SAME_VALUE && isMultiple(half, minorStep) ? half : null
   return { unit, minorStep, labelStep, halfStep, minorMm: minorStep * MM_PER_UNIT[unit] }
}

/** The ticks along a page edge `extentMm` long, from its zero. */
export function rulerTicks(extentMm: number, plan: TickPlan): RulerTick[] {
   const count = Math.floor(extentMm / plan.minorMm + SAME_VALUE)
   const ticks: RulerTick[] = []
   for (let index = 0; index <= count; index++) {
      const value = index * plan.minorStep
      const kind: TickKind = isMultiple(value, plan.labelStep) ? 'label'
         : plan.halfStep !== null && isMultiple(value, plan.halfStep) ? 'half'
         : 'minor'
      ticks.push({ offsetMm: index * plan.minorMm, kind, value })
   }
   return ticks
}

/** A length dropped on the ruler's smallest visible tick: the nearest multiple of the plan's minor step, in mm. */
export function quantize(mm: number, plan: TickPlan): number {
   return Math.round(mm / plan.minorMm) * plan.minorMm
}

/** A label's text: the number alone, in the language's decimal mark ("2,5"). */
export function rulerLabelText(value: number, decimalSeparator: string): string {
   return decimalText(value, 2, decimalSeparator)
}

// ###########
// # HELPERS #
// ###########

function isMultiple(value: number, step: number): boolean {
   const ratio = value / step
   return Math.abs(ratio - Math.round(ratio)) < SAME_VALUE
}
