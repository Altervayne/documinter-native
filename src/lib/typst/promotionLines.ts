/*
 * The two lists of the promotion dialog, read off a promotion report: what carries over and what does not. The
 * fixed lines always show; a conditional line joins only when the document has what it talks about.
 */

// -- Type Imports --
import type { DroppedFeature, PromotionReport } from './model/promote'

/** A dropped feature the dialog names on a line of its own. */
type ListedDrop = Extract<DroppedFeature['kind'], 'tableLook' | 'infinitePage' | 'watermark' | 'credit'>

export type PromotionCarryLine = 'flow' | 'template' | 'callouts' | 'atomic' | 'pageBreaks'
export type PromotionDropLine  = 'sectionBreaks' | ListedDrop

export interface PromotionLines {
   carries: PromotionCarryLine[]
   drops:   PromotionDropLine[]
}

const FIXED_CARRIES: readonly PromotionCarryLine[] = ['flow', 'template', 'callouts', 'atomic']
const FIXED_DROPS:   readonly PromotionDropLine[]  = ['sectionBreaks']

// In the order the dialog lists them.
const LISTED_DROPS: readonly ListedDrop[] = ['tableLook', 'infinitePage', 'watermark', 'credit']

export function promotionLines(report: PromotionReport): PromotionLines {
   const dropped = new Set<DroppedFeature['kind']>(report.dropped.map(feature => feature.kind))
   const carries: PromotionCarryLine[] = [...FIXED_CARRIES]
   if (report.pageBreakCount > 0) carries.push('pageBreaks')
   return { carries, drops: [...FIXED_DROPS, ...LISTED_DROPS.filter(kind => dropped.has(kind))] }
}
