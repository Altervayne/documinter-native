/*
 * What the Numbering field of the Block panel shows of a set of rules: the preview, one line per defined level and one
 * for the levels past the last, and the note a level card carries when its With parents has nothing to add or the
 * level prints no number. Both read the numbering functions the page prints from.
 */

// -- Utils Imports --
import { ancestorsAllNone, progressionText } from '../model/treeNumbering'

// -- Type Imports --
import type { NumberingRules } from '../model/types'

export interface NumberingPreviewLine {
   /** The level, from 1. For the last line, the first level past the defined ones. */
   level:    number
   /** The line stands for every level past the last defined one. */
   isDeeper: boolean
   /** The first two numbers of the level and an ellipsis, null when the level prints none. */
   text:     string | null
}

export function numberingPreviewLines(rules: NumberingRules): NumberingPreviewLine[] {
   const lines: NumberingPreviewLine[] = rules.levels.map((_level, depth) => ({ level: depth + 1, isDeeper: false, text: progressionText(rules, depth) }))
   lines.push({ level: rules.levels.length + 1, isDeeper: true, text: progressionText(rules, rules.levels.length) })
   return lines
}

/** The note under a level card's fields: 'none' for a level that prints no number, 'noParents' when every level above
 *  prints none, which leaves With parents nothing to add. Null when the card needs no note. */
export function levelNote(rules: NumberingRules, index: number): 'none' | 'noParents' | null {
   if (rules.levels[index]?.style === 'none') return 'none'
   return ancestorsAllNone(rules, index) ? 'noParents' : null
}
