import { describe, expect, it } from 'vitest'

import { repeatArrayMenuEntries } from './repeatArrayMenu'
import { buildExhibitorDocument } from './pressGate/exhibitorDocument'
import { flowDocument } from './emitTestDocuments'
import { translations, type T } from '../i18n'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'

// The array menu of a Repeat with no array: the document's Array fields with their counts, New Array field..., and
// the line saying what the counts are; New Array field... alone on a document without arrays.

const en = translations.en as T

function lines(entries: readonly ContextMenuEntry[]): string[] {
   return entries.map(entry => {
      if (!('type' in entry)) return entry.hint === undefined ? entry.label : `${entry.label} (${entry.hint})`
      if (entry.type === 'separator') return '---'
      return 'label' in entry ? `${entry.type} ${entry.label}` : entry.type
   })
}

describe('the array menu of a Repeat', () => {
   it('lists the Array fields with their items in the sample shown, then New Array field... and the hint', () => {
      const counts: Record<string, number> = { exhibitors: 6, papers: 1 }
      const entries = repeatArrayMenuEntries({ t: en, document: buildExhibitorDocument(), itemCount: array => counts[array] ?? 0, onChoose: () => {}, onNew: () => {} })
      expect(lines(entries)).toEqual([
         'header Repeat for each item of', 'exhibitors (6 items)', 'papers (1 item)', '---', 'New Array field...', `note ${en.typstArrayPickerHint}`,
      ])
   })

   it('holds New Array field... alone on a document without arrays, and acts through its callbacks', () => {
      const chosen: string[] = []
      const entries = repeatArrayMenuEntries({ t: en, document: flowDocument([]), itemCount: () => 0, onChoose: array => chosen.push(array), onNew: () => chosen.push('new') })
      expect(lines(entries)).toEqual(['New Array field...'])
      const only = entries[0]
      if (!('type' in only)) only.onSelect()
      expect(chosen).toEqual(['new'])
   })
})
