import { describe, expect, it } from 'vitest'

import { arrangeMenuEntries, canRestack } from './arrangeMenuEntries'
import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import { translations } from '../i18n'
import type { FlowNode, PlacedNode } from './model/types'
import type { StackStep } from './model/placedStacking'
import type { ContextMenuEntry, ContextMenuItem, ContextMenuSubmenuEntry } from '../../molecules/ContextMenu'

// The Arrange submenu of a page item: four rows with their shortcuts, a row disabled at the end it cannot pass, the
// whole submenu disabled with the page template's reason, and nothing for a flow item.

const en = translations.en
const fr = translations.fr

const size = { width: { unit: 'mm', value: 30 }, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 } } as const

function shape(id: string): PlacedNode {
   return { kind: 'placed', id, align: 'top-left', ...size, height: { unit: 'mm', value: 20 }, layer: 'background', shape: { kind: 'rectangle' }, body: [] }
}

function documentOf(items: PlacedNode[], flow: FlowNode[] = [leaf('flow', 'p')]) {
   return flowDocument(flow, { masters: [testMaster({ items })] })
}

function submenuOf(entries: readonly ContextMenuEntry[]): ContextMenuSubmenuEntry {
   const found = entries[0]
   if (found === undefined || !('type' in found) || found.type !== 'submenu') throw new Error('no submenu')
   return found
}

function rows(submenu: ContextMenuSubmenuEntry): ContextMenuItem[] {
   return submenu.entries.filter((entry): entry is ContextMenuItem => !('type' in entry))
}

describe('the Arrange submenu', () => {
   const document = documentOf([shape('back'), shape('middle'), shape('front')])

   it('lists the four steps with their shortcuts, in English and in French', () => {
      const entries = arrangeMenuEntries(en, document, 'middle', () => {}, null)
      const submenu = submenuOf(entries)
      expect([submenu.id, submenu.label]).toEqual(['arrange', 'Arrange'])
      expect(rows(submenu).map(row => [row.id, row.label, row.shortcut])).toEqual([
         ['arrange:forward', 'Bring forward', 'Ctrl+\u2191'],
         ['arrange:backward', 'Send back', 'Ctrl+\u2193'],
         ['arrange:front', 'To front', 'Ctrl+Shift+\u2191'],
         ['arrange:back', 'To back', 'Ctrl+Shift+\u2193'],
      ])
      expect(submenu.entries[2]).toEqual({ type: 'separator' })
      const french = submenuOf(arrangeMenuEntries(fr, document, 'middle', () => {}, null))
      expect([french.label, ...rows(french).map(row => row.label)]).toEqual(['Disposition', 'Avancer', 'Reculer', 'Premier plan', 'Arri\u00e8re-plan'])
   })

   it('disables the steps toward the end the item is already at', () => {
      const disabledOf = (id: string) => rows(submenuOf(arrangeMenuEntries(en, document, id, () => {}, null))).filter(row => row.disabled === true).map(row => row.id)
      expect(disabledOf('middle')).toEqual([])
      expect(disabledOf('front')).toEqual(['arrange:forward', 'arrange:front'])
      expect(disabledOf('back')).toEqual(['arrange:backward', 'arrange:back'])
   })

   it('runs the item\'s step on the node it was built for', () => {
      const calls: [string, StackStep][] = []
      const submenu = submenuOf(arrangeMenuEntries(en, document, 'middle', (id, step) => calls.push([id, step]), null))
      for (const row of rows(submenu)) row.onSelect()
      expect(calls).toEqual([['middle', 'forward'], ['middle', 'backward'], ['middle', 'front'], ['middle', 'back']])
   })

   it('passes items of the other layer, as the stacking order does', () => {
      const mixed = documentOf([shape('back'), { ...shape('text'), layer: 'foreground' }, shape('front')])
      expect(canRestack(mixed, 'back', 'forward')).toBe(true)
      expect(canRestack(mixed, 'text', 'forward')).toBe(false)
      expect(canRestack(mixed, 'text', 'back')).toBe(false)
   })

   it('is disabled as a whole with the reason it is given', () => {
      const refusal = { disabled: true, hint: en.typstMenuInTemplate, title: en.typstTemplateDeleteRefused }
      const submenu = submenuOf(arrangeMenuEntries(en, document, 'middle', () => {}, refusal))
      expect([submenu.disabled, submenu.hint, submenu.title]).toEqual([true, 'In the page template', en.typstTemplateDeleteRefused])
   })

   it('leaves a flow item and a node that is not a placed item without one', () => {
      const flowItem: PlacedNode = { kind: 'placed', id: 'floating', ...size, body: [leaf('inside', 'p')] }
      const mixed = documentOf([shape('back')], [leaf('flow', 'p'), flowItem])
      expect(arrangeMenuEntries(en, mixed, 'floating', () => {}, null)).toEqual([])
      expect(arrangeMenuEntries(en, mixed, 'flow', () => {}, null)).toEqual([])
      expect(arrangeMenuEntries(en, mixed, 'missing', () => {}, null)).toEqual([])
   })
})
