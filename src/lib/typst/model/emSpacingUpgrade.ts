/*
 * Reads a stored payload whose leaf or Repeat spacing is in em, before the strict check: each side becomes points at
 * the document's body text size, which is what its em measured on the page. A clipboard envelope stores no styles, so
 * its sizes are read at the default body size. Where a node holds both spellings, the points win.
 */

// -- Utils Imports --
import { BODY_TEXT_SIZE_PT } from '../documintStyle'

/** The keys of a document payload and of a clipboard envelope that hold nodes. Sample data is never walked. */
const NODE_HOLDERS = ['flow', 'masters', 'nodes'] as const

const SIDES = [['spaceAbove', 'spaceAbovePt'], ['spaceBelow', 'spaceBelowPt']] as const

function isRecord(value: unknown): value is Record<string, unknown> {
   return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function bodySizeOf(payload: Readonly<Record<string, unknown>>): number {
   const styles = payload.styles
   const text = isRecord(styles) ? styles.text : undefined
   const size = isRecord(text) ? text.sizePt : undefined
   return typeof size === 'number' && size > 0 ? size : BODY_TEXT_SIZE_PT
}

/** `value` with every leaf and Repeat under it upgraded, the same reference when none changed. */
function upgraded(value: unknown, sizePt: number): unknown {
   if (Array.isArray(value)) {
      const entries = value.map(entry => upgraded(entry, sizePt))
      return entries.some((entry, index) => entry !== value[index]) ? entries : value
   }
   if (!isRecord(value)) return value
   let next: Record<string, unknown> = value
   for (const [key, child] of Object.entries(value)) {
      const replaced = upgraded(child, sizePt)
      if (replaced !== child) next = { ...next, [key]: replaced }
   }
   if (value.kind !== 'block' && value.kind !== 'repeat') return next
   for (const [emKey, pointKey] of SIDES) {
      const em = next[emKey]
      // Anything but a number is left in place for the strict check to refuse.
      if (typeof em !== 'number') continue
      const { [emKey]: _em, ...rest } = next
      next = pointKey in rest ? rest : { ...rest, [pointKey]: Math.round(em * sizePt * 1000) / 1000 }
   }
   return next
}

export function upgradeEmSpacing<Payload extends Readonly<Record<string, unknown>>>(payload: Payload): Payload {
   const sizePt = bodySizeOf(payload)
   let next: Readonly<Record<string, unknown>> = payload
   for (const key of NODE_HOLDERS) {
      const replaced = upgraded(payload[key], sizePt)
      if (replaced !== payload[key]) next = { ...next, [key]: replaced }
   }
   return next as Payload
}
