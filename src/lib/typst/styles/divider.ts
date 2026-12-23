/*
 * A divider's look: the default of each field, what prints, and the Typst drawing it. The ornaments are shapes, never
 * a font's glyphs. A divider with no look of its own prints a thin rule in the theme's border color.
 */

// -- Utils Imports --
import { resolveColors, styleColorSource, typstRgb, type DocumintColors } from '../documintStyle'

// -- Type Imports --
import type { DividerDash, DividerForm, DividerLook, DividerOrnament, StyleColor } from '../model/types'
import type { ResolvedField } from './resolve'

// #############
// # CONSTANTS #
// #############

/** The color a new divider is stored with, and the one the panel shows as the default. */
export const NEW_DIVIDER_COLOR = '#9ca3af'
export const DIVIDER_WEIGHT_PT = 0.5

// Sizes in points.
const DASHES: Record<Exclude<DividerDash, 'solid'>, string> = {
   dashed: 'dash: (array: (5pt, 3pt))',
   dotted: 'cap: "round", dash: (array: (0pt, 4pt))',
}
const DOUBLE_GAP = 2
const DIAMOND_REACH = 4.2
// Three marks, their centers this far apart, inside a box this tall with this much beyond the outer centers.
const MARK_STEP = 15
const MARK_MARGIN = 5
const DOT_RADIUS = 1.7
const STAR_OUTER = 4.6
const STAR_INNER = 1.9

// ##########
// # VALUES #
// ##########

export interface ResolvedDivider {
   form:     ResolvedField<DividerForm>
   weightPt: ResolvedField<number>
   color:    ResolvedField<StyleColor>
   dash:     ResolvedField<DividerDash>
   ornament: ResolvedField<DividerOrnament>
}

function field<Value>(own: Value | undefined, fallback: Value): ResolvedField<Value> {
   return own === undefined || own === fallback ? { value: fallback, source: 'default' } : { value: own, source: 'set' }
}

export function resolvedDivider(divider: DividerLook | undefined, colors: DocumintColors = resolveColors('light')): ResolvedDivider {
   const color = divider?.color
   return {
      form:     field<DividerForm>(divider?.form, 'line'),
      weightPt: field(divider?.weightPt, DIVIDER_WEIGHT_PT),
      color:    color === undefined ? { value: colors.border, source: 'default' } : { value: color, source: color === NEW_DIVIDER_COLOR ? 'default' : 'set' },
      dash:     field<DividerDash>(divider?.dash, 'solid'),
      ornament: field<DividerOrnament>(divider?.ornament, 'dots'),
   }
}

/** Whether any field is off its default. */
export function isDividerChanged(divider: DividerLook | undefined): boolean {
   return Object.values(resolvedDivider(divider)).some(entry => (entry as ResolvedField<unknown>).source === 'set')
}

/** A divider look as it is stored: its fields in their fixed order, the defaults left out, undefined when none is left. */
export function storedDivider(divider: {
   form?: DividerForm; weightPt?: number; color?: StyleColor; dash?: DividerDash; ornament?: DividerOrnament
}): DividerLook | undefined {
   const { form, weightPt, color, dash, ornament } = divider
   const stored: DividerLook = {}
   if (form !== undefined && form !== 'line') stored.form = form
   if (weightPt !== undefined && weightPt !== DIVIDER_WEIGHT_PT) stored.weightPt = weightPt
   if (color !== undefined) stored.color = color
   if (dash !== undefined && dash !== 'solid') stored.dash = dash
   if (ornament !== undefined && ornament !== 'dots') stored.ornament = ornament
   return Object.keys(stored).length === 0 ? undefined : stored
}

// ###########
// # DRAWING #
// ###########

function points(value: number): string {
   return `${Number(value.toFixed(3))}pt`
}

function placed(dx: number, dy: number, shape: string): string {
   return `place(top + left, dx: ${points(dx)}, dy: ${points(dy)}, ${shape})`
}

function star(centerX: number, paint: string): string {
   const corners = Array.from({ length: 10 }, (_, corner) => {
      const radius = corner % 2 === 0 ? STAR_OUTER : STAR_INNER
      const angle = Math.PI * corner / 5 - Math.PI / 2
      return `(${points(STAR_OUTER + radius * Math.cos(angle))}, ${points(STAR_OUTER + radius * Math.sin(angle))})`
   })
   return placed(centerX - STAR_OUTER, MARK_MARGIN - STAR_OUTER, `polygon(fill: ${paint}, ${corners.join(', ')})`)
}

function dot(centerX: number, paint: string): string {
   return placed(centerX - DOT_RADIUS, MARK_MARGIN - DOT_RADIUS, `circle(radius: ${points(DOT_RADIUS)}, fill: ${paint})`)
}

/** A divider as Typst source. */
export function dividerSource(divider: DividerLook | undefined, colors: DocumintColors): string {
   const look = resolvedDivider(divider, colors)
   const paint = divider?.color === undefined ? typstRgb(colors.border) : styleColorSource(divider.color)
   const weight = look.weightPt.value
   const stroke = `${points(weight)} + ${paint}`
   if (look.form.value === 'double') {
      const rule = `line(length: 100%, stroke: ${stroke})`
      return `#stack(spacing: ${points(DOUBLE_GAP + weight)}, ${rule}, ${rule})`
   }
   if (look.form.value === 'line') {
      const dash = look.dash.value
      return `#line(length: 100%, stroke: ${dash === 'solid' ? stroke : `(paint: ${paint}, thickness: ${points(weight)}, ${DASHES[dash]})`})`
   }
   if (look.ornament.value === 'diamond') {
      const size = DIAMOND_REACH * 2
      const rule = (side: string): string => `place(${side} + horizon, line(length: 50% - ${points(size)}, stroke: ${stroke}))`
      const corners = [[DIAMOND_REACH, 0], [size, DIAMOND_REACH], [DIAMOND_REACH, size], [0, DIAMOND_REACH]].map(([x, y]) => `(${points(x)}, ${points(y)})`)
      return `#block(width: 100%, height: ${points(size)}, { ${rule('left')}; ${rule('right')}; place(center + horizon, polygon(fill: ${paint}, ${corners.join(', ')})) })`
   }
   const mark = look.ornament.value === 'stars' ? star : dot
   const marks = [0, 1, 2].map(index => mark(MARK_MARGIN + index * MARK_STEP, paint))
   return `#block(width: ${points(MARK_STEP * 2 + MARK_MARGIN * 2)}, height: ${points(MARK_MARGIN * 2)}, { ${marks.join('; ')} })`
}
