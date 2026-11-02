import { describe, expect, it } from 'vitest'

import { pageMenuEntries, typstDocumentMenuEntries, type PageMenuCommands, type PageMenuInput, type PageMenuPlace } from './pageMenuEntries'
import { flowDocument, leaf, testMaster } from './emitTestDocuments'
import { FIT_WIDTH, percentZoom } from './canvasZoom'
import { translations, type T } from '../i18n'
import type { PasteAvailability } from './clipboard/menuState'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { CatalogBlockKind } from './blockKinds'
import type { CatalogDropTarget } from './catalogDropTarget'
import type { TypstDocumentMenuOptions } from '../documentMenuEntries'
import type { TypstDocument } from './model/types'
import type { PageViewInput } from './pageViewMenu'

// The page background's menu and the menu around the pages, against the accepted scene: Insert here first on a page
// (content, template, an empty document), Page view with a guide at the pointer, the Document menu as the header has
// it, and nothing "here" outside the paper.

const t: T = translations.en
const french: T = translations.fr

const guide = flowDocument([
   leaf('intro', 'p', { richText: [{ text: 'Welcome' }] }),
   leaf('hall', 'p', { richText: [{ text: 'Hall plan' }] }),
], { masters: [testMaster({ name: 'Guide' })] })

const empty = flowDocument([], { masters: [testMaster({ name: 'Guide' })] })

interface Call { name: string; args: unknown[] }

function recorder(): { commands: PageMenuCommands; calls: Call[] } {
   const calls: Call[] = []
   const commands = new Proxy({}, {
      get: (_target, name) => (...args: unknown[]) => { calls.push({ name: String(name), args }) },
   }) as PageMenuCommands
   return { commands, calls }
}

const documentMenu: TypstDocumentMenuOptions = {
   onEditPageTemplate:       () => {},
   onOpenExport:             () => {},
   onManualSave:             () => {},
   onSaveAs:                 () => {},
   documentLanguage:         'en',
   onDocumentLanguageChange: () => {},
}

const pageView: PageViewInput = {
   zoom:           FIT_WIDTH,
   onZoomCommand:  () => {},
   showRulers:     true,
   onToggleRulers: () => {},
   showGuides:     true,
   onToggleGuides: () => {},
   guideCategories: [{ id: 'columns', name: 'Columns', color: '#be185d', isShown: true, isLocked: false }, { id: null, name: null, color: '#1d4ed8', isShown: true, isLocked: false }],
   onToggleGuideCategory: () => {},
   onNewGuide:     () => {},
}

/** A flow gap at `index` on the first page, as a card dropped there resolves. */
function flowDrop(index: number): CatalogDropTarget {
   return { kind: 'flow', gap: { index, page: 0, y: 100, left: 50, right: 500 } }
}

const BOX = { left: 0, top: 0, right: 10, bottom: 10 }
const pageItemDrop = { kind: 'pageItem', drop: {
   masterId: 'master', page: 0, frame: BOX, framePt: { x: 0, y: 0, width: 10, height: 10 }, dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 },
   guides: [], bands: { header: BOX, footer: BOX },
} } as CatalogDropTarget

interface MenuOptions {
   document?:   TypstDocument
   template?:   boolean
   place?:      PageMenuPlace
   drops?:      (kind: CatalogBlockKind) => CatalogDropTarget | null
   highlight?:  boolean
   lang?:       T
   paste?:      PasteAvailability
   lastGuideCategory?: string | null
}

function menu(options: MenuOptions = {}): { entries: ContextMenuEntry[]; calls: Call[] } {
   const { commands, calls } = recorder()
   const input: PageMenuInput = {
      t:                options.lang ?? t,
      document:         options.document ?? guide,
      templateMasterId: options.template === true ? 'master' : null,
      place:            options.place ?? { kind: 'page', page: 1, masterId: 'master' },
      dropOf:           options.drops ?? (() => flowDrop(2)),
      paste:            options.paste,
      pageView,
      zoomPercent:      84,
      highlight:        options.highlight === true ? { isOn: true, onToggle: () => calls.push({ name: 'highlight', args: [] }) } : null,
      lastGuideCategory: options.lastGuideCategory ?? null,
      documentMenu,
      commands,
   }
   return { entries: pageMenuEntries(input), calls }
}

/** A menu as lines: the title, `# header`, `---`, an item with ` (d) hint`, ` >` for a submenu, a check mark. */
function lines(entries: readonly ContextMenuEntry[]): string[] {
   return entries.map(entry => {
      if (!('type' in entry)) {
         const hint = entry.disabled === true ? ` (d)${entry.hint === undefined ? '' : ` ${entry.hint}`}` : ''
         return `${entry.label}${entry.checked === true ? ' [x]' : ''}${hint}`
      }
      switch (entry.type) {
         case 'submenu':   return `${entry.label} >`
         case 'separator': return '---'
         case 'header':    return `# ${entry.label}`
         case 'title':     return `title ${entry.label}`
         case 'segmented': return `[${entry.label}: ${entry.value}]`
         default:          return entry.type
      }
   })
}

function submenu(entries: readonly ContextMenuEntry[], id: string): ContextMenuEntry[] {
   const found = entries.find(entry => 'type' in entry && entry.type === 'submenu' && entry.id === id)
   if (found === undefined || !('type' in found) || found.type !== 'submenu') throw new Error(`no ${id} submenu`)
   return found.entries
}

function item(entries: readonly ContextMenuEntry[], label: string): ContextMenuItem {
   const found = entries.find(entry => !('type' in entry) && entry.label === label)
   if (found === undefined || 'type' in found) throw new Error(`no ${label}`)
   return found
}

const PAGE_VIEW = [
   '---', '# Page view', 'Rulers [x]', 'Guides [x]', 'Add a vertical guide here', 'Add a horizontal guide here', 'Zoom: Fit width >',
]
const DOCUMENT_MENU = [
   '---', '[Document language: en]', '---', 'Edit page template', '---', 'Save', 'Save as...', 'Export...',
]

describe('the page background menu', () => {
   it('in content mode names the page, offers Insert here first, then Page view and the Document menu', () => {
      const { entries } = menu()
      expect(lines(entries)).toEqual(['title Page 2', 'Insert here >', 'Paste', ...PAGE_VIEW, ...DOCUMENT_MENU])
      expect(lines(submenu(entries, 'insertHere'))).toEqual([
         'Paragraph', 'Heading', 'List', 'Table', 'Image', 'Callout', 'Grid row', 'Repeat', 'Placed item', 'Page break', '---', 'All blocks...',
      ])
   })

   it('inserts the kind chosen where it lands at the pointer, and All blocks... reveals the catalog', () => {
      const { entries, calls } = menu()
      item(submenu(entries, 'insertHere'), 'Table').onSelect()
      item(submenu(entries, 'insertHere'), 'All blocks...').onSelect()
      expect(calls).toEqual([{ name: 'insertHere', args: ['table'] }, { name: 'revealCatalog', args: [] }])
   })

   it('leaves out a kind the model refuses where it lands, and one that lands nowhere', () => {
      // A page break never opens the flow: at its first gap it is left out.
      const atTop = menu({ drops: () => flowDrop(0) })
      expect(lines(submenu(atTop.entries, 'insertHere'))).not.toContain('Page break')
      const noTable = menu({ drops: kind => (kind === 'table' ? null : flowDrop(2)) })
      expect(lines(submenu(noTable.entries, 'insertHere'))).not.toContain('Table')
   })

   it('adds Highlight data fields to Page view on a data document', () => {
      const { entries, calls } = menu({ highlight: true })
      expect(lines(entries)).toContain('Highlight data fields [x]')
      item(entries, 'Highlight data fields').onSelect()
      expect(calls).toEqual([{ name: 'highlight', args: [] }])
   })

   it('adds a guide at the pointer on either axis, refused while Uncategorized, where new guides go, is locked', () => {
      const { entries, calls } = menu()
      item(entries, 'Add a vertical guide here').onSelect()
      item(entries, 'Add a horizontal guide here').onSelect()
      expect(calls).toEqual([{ name: 'addGuide', args: ['vertical'] }, { name: 'addGuide', args: ['horizontal'] }])

      const locked = { ...flowDocument(guide.flow, { masters: [testMaster({ name: 'Guide' })] }), uncategorizedGuides: { locked: true as const } }
      const refused = menu({ document: locked }).entries
      expect(item(refused, 'Add a vertical guide here')).toMatchObject({ disabled: true, hint: 'Guides are locked', title: 'Guides are locked' })
      expect(item(refused, 'Add a horizontal guide here').disabled).toBe(true)
   })

   it('adds a guide to the last category used, and falls back to Uncategorized when that one is locked', () => {
      const base = flowDocument(guide.flow, { masters: [testMaster({ name: 'Guide' })] })
      const columns = { id: 'columns', name: 'Columns', color: '#be185d' }
      const lockedUncategorized = { ...base, guideCategories: [columns], uncategorizedGuides: { locked: true as const } }
      expect(item(menu({ document: lockedUncategorized, lastGuideCategory: 'columns' }).entries, 'Add a vertical guide here').disabled).toBeFalsy()
      const bothLocked = { ...lockedUncategorized, guideCategories: [{ ...columns, locked: true as const }] }
      expect(item(menu({ document: bothLocked, lastGuideCategory: 'columns' }).entries, 'Add a vertical guide here').disabled).toBe(true)
      const columnsLocked = { ...base, guideCategories: [{ ...columns, locked: true as const }] }
      expect(item(menu({ document: columnsLocked, lastGuideCategory: 'columns' }).entries, 'Add a vertical guide here').disabled).toBeFalsy()
   })

   it('opens the zoom menu from Zoom: {level}, the current zoom checked', () => {
      const zoom = submenu(menu().entries, 'zoom')
      expect(lines(zoom)).toEqual([
         'Zoom in', 'Zoom out', '---', 'Fit width [x]', 'Fit page', 'Actual size (100%)', '---', '50%', '75%', '100%', '150%', '200%', '300%',
      ])
      const percentView = pageMenuEntries({ ...baseInput(), pageView: { ...pageView, zoom: percentZoom(150) }, zoomPercent: 150 })
      expect(lines(percentView)).toContain('Zoom: 150% >')
   })

   it('in template mode names the template, inserts its kinds, then Done and Page view, no Document menu', () => {
      const { entries, calls } = menu({ template: true, drops: () => pageItemDrop })
      expect(lines(entries)).toEqual(['title Page template: Guide', 'Insert here >', 'Paste', '---', '# Page template', 'Done', ...PAGE_VIEW])
      expect(lines(submenu(entries, 'insertHere'))).toEqual(['Page number', 'Paragraph', 'Image', 'Placed item', '---', 'All blocks...'])
      expect(item(entries, 'Done').shortcut).toBe('Esc')
      item(entries, 'Done').onSelect()
      expect(calls).toEqual([{ name: 'leaveTemplate', args: [] }])
   })

   it('puts Paste right after Insert here with its shortcut, and runs the paste command', () => {
      const { entries, calls } = menu()
      expect(item(entries, 'Paste').shortcut).toBe('Ctrl+V')
      expect(item(entries, 'Paste').disabled).toBeUndefined()
      item(entries, 'Paste').onSelect()
      expect(calls).toEqual([{ name: 'paste', args: [] }])
   })

   it('disables Paste with the reason as its hint and tooltip', () => {
      const { entries } = menu({ paste: { allowed: false, hint: 'Nothing to paste', title: 'Nothing to paste: the clipboard holds no blocks.' } })
      expect(item(entries, 'Paste')).toMatchObject({ disabled: true, hint: 'Nothing to paste', title: 'Nothing to paste: the clipboard holds no blocks.' })
   })

   it('offers Paste in template mode too, and not around the pages', () => {
      expect(lines(menu({ template: true, drops: () => pageItemDrop }).entries)).toContain('Paste')
      expect(lines(menu({ place: { kind: 'outside' } }).entries)).not.toContain('Paste')
   })

   it('leaves Insert here out on a page no kind lands on (another template\'s page while one is open)', () => {
      expect(lines(menu({ template: true, drops: () => null }).entries)).not.toContain('Insert here >')
   })

   it('on an empty document still offers Insert here first, a placed item saying why it waits for a block', () => {
      const { entries } = menu({ document: empty, place: { kind: 'page', page: 0, masterId: 'master' }, drops: kind => (kind === 'placed' ? null : flowDrop(0)) })
      expect(lines(entries).slice(0, 2)).toEqual(['title Page 1', 'Insert here >'])
      const insert = submenu(entries, 'insertHere')
      expect(lines(insert)).toEqual(['Paragraph', 'Heading', 'List', 'Table', 'Image', 'Callout', 'Grid row', 'Repeat', 'Placed item (d)', '---', 'All blocks...'])
      expect(item(insert, 'Placed item').title).toBe(t.typstPlacedDropNoAnchorWhy)
   })

   it('reads in French with its accents', () => {
      const { entries } = menu({ lang: french })
      expect(lines(entries).slice(0, 2)).toEqual(['title Page 2', 'Insérer ici >'])
      expect(lines(entries)).toEqual(expect.arrayContaining(['Ajouter un repère vertical ici', 'Ajouter un repère horizontal ici', '# Vue de la page']))
   })
})

describe('the menu around the pages', () => {
   it('holds Page view and the Document menu only: no title, no Insert here, no guide at the pointer', () => {
      const { entries } = menu({ place: { kind: 'outside' } })
      expect(lines(entries)).toEqual(['# Page view', 'Rulers [x]', 'Guides [x]', 'Zoom: Fit width >', ...DOCUMENT_MENU])
   })
})

describe('the Document menu on the page background', () => {
   it('is the header\'s Typst Document menu, entry for entry', () => {
      const header = typstDocumentMenuEntries(t, documentMenu)
      const page = menu().entries
      const tail = page.slice(page.length - header.length)
      expect(lines(tail)).toEqual(lines(header))
   })
})

function baseInput(): PageMenuInput {
   return {
      t, document: guide, templateMasterId: null, place: { kind: 'page', page: 0, masterId: 'master' }, dropOf: () => flowDrop(2),
      pageView, zoomPercent: 84, highlight: null, lastGuideCategory: null, documentMenu, commands: recorder().commands,
   }
}
