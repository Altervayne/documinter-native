import { describe, expect, it } from 'vitest'

import { gutterMenuEntries, nodeMenuEntries, type NodeMenuCommands, type NodeMenuInput } from './nodeMenuEntries'
import { buildPressFixture, buildRepeatFixture } from './model/fixtures'
import { setColumnAlign } from './model/bindingOperations'
import { tableShapeKey } from './model/tableShape'
import { updateNodeById } from './model/treeUpdate'
import { flowDocument, imageLeaf, leaf, testMaster } from './emitTestDocuments'
import { lengthFormat } from '../lengthUnits'
import { translations, type T } from '../i18n'
import type { SelectionCandidate } from './selectionCandidates'
import type { PasteAvailability } from './clipboard/menuState'
import type { RuleActions } from '../../hooks/useRuleActions'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { CanvasMode } from './editPermissions'
import type { BlockNode, FlowNode, GridNode, PlacedNode, RepeatNode, TypstDocument } from './model/types'
import type { NodeMenuSubTargets } from './nodeMenuEntries'

// The node menu per target, against the accepted scene's table of entries: the order, what is left out, what is
// disabled with its reason, and every entry acting on the node the menu was built for.

const t: T = translations.en
const french: T = translations.fr
// The node environment has no DOMRect; the menu only hands the rect on.
const ANCHOR = { x: 10, y: 20, width: 30, height: 40 } as DOMRect

const grid: GridNode = {
   kind: 'grid', id: 'grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
   cells: [{ id: 'cellA', body: [leaf('cellText', 'p', { richText: [{ text: 'Verge Ivoire' }] })] }, { id: 'cellB', body: [imageLeaf('cellImage', 'swatch.png')] }],
}
const sticker: PlacedNode = {
   kind: 'placed', id: 'sticker', label: 'New in 2026', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 40 },
   body: [leaf('stickerText', 'p', { richText: [{ text: 'Hall 3' }] })],
}
const cards: RepeatNode = { kind: 'repeat', id: 'cards', array: 'exhibitors', body: [leaf('cardText', 'p', { richText: [{ text: 'Stand' }] })] }
const logo: PlacedNode = {
   kind: 'placed', id: 'logo', align: 'top-left', dx: { unit: 'mm', value: 0 }, dy: { unit: 'mm', value: 0 }, width: { unit: 'mm', value: 30 },
   body: [imageLeaf('logoImage', 'logo.png')],
}

function guide(extra: { lock?: PlacedNode['lock'] } = {}): TypstDocument {
   const flow: FlowNode[] = [
      leaf('head', 'h2', { richText: [{ text: 'Exhibitors' }] }),
      leaf('para', 'p', { richText: [{ text: 'Welcome' }] }),
      leaf('note', 'callout', { richText: [{ text: 'Show this guide' }] }),
      imageLeaf('photo', 'hall.png'),
      grid,
      { kind: 'break', id: 'brk', break: 'page' },
      sticker,
      leaf('anchor', 'p', { richText: [{ text: 'Hall plan' }] }),
      { kind: 'raw', id: 'raw', source: '#lorem(3' },
      leaf('table', 'table', { richHeaders: [[{ text: 'Item' }]], richRows: [[[{ text: 'Badge' }]]] }),
      cards,
   ]
   const footer: FlowNode[] = [leaf('footerText', 'p', { richText: [{ text: 'Paper fair' }] }), { kind: 'pageNumber', id: 'number', style: 'pageOf' }]
   return flowDocument(flow, { masters: [testMaster({ items: [{ ...logo, ...extra }], footer })] })
}

interface Call { name: string; args: unknown[] }

function recorder(): { commands: NodeMenuCommands; calls: Call[] } {
   const calls: Call[] = []
   const commands = new Proxy({}, {
      get: (_target, name) => (...args: unknown[]) => {
         calls.push({ name: String(name), args })
         return 'removed'
      },
   }) as NodeMenuCommands
   return { commands, calls }
}

const rules = {
   visibilityModeOf: () => null,
   startVisibility:  () => {},
   startStyleRule:   () => {},
} as unknown as RuleActions

function menu(nodeId: string, options: { mode?: CanvasMode; hasFields?: boolean; document?: TypstDocument; panel?: boolean; lang?: T; paste?: PasteAvailability; candidates?: readonly SelectionCandidate[] } = {}): { entries: ContextMenuEntry[]; calls: Call[] } {
   const { commands, calls } = recorder()
   const input: NodeMenuInput = {
      t:          options.lang ?? t,
      document:   options.document ?? guide(),
      nodeId,
      mode:       options.mode ?? 'content',
      surface:    options.panel === true ? 'panel' : 'structure',
      sub:        {},
      hasFields:  options.hasFields ?? false,
      itemCount:  () => 0,
      anchorRect: ANCHOR,
      commands,
      rules,
      paste:      options.paste,
      candidates: options.candidates === undefined ? undefined : { page: 2, rows: options.candidates, format: lengthFormat('mm', options.lang ?? t) },
      panel:      options.panel === true ? { collapseAll: () => calls.push({ name: 'collapseAll', args: [] }), expandAll: () => calls.push({ name: 'expandAll', args: [] }) } : undefined,
   }
   return { entries: nodeMenuEntries(input), calls }
}

/** A menu as lines: the title, `# header`, `---`, an item with ` (d) hint`, ` >` for a submenu, a check mark. */
function lines(entries: readonly ContextMenuEntry[]): string[] {
   return entries.map(entry => {
      if (!('type' in entry)) {
         const hint = entry.disabled === true ? ` (d)${entry.hint === undefined ? '' : ` ${entry.hint}`}` : ''
         return `${entry.label}${entry.checked === true ? ' [x]' : ''}${hint}`
      }
      switch (entry.type) {
         case 'submenu':   return `${entry.label} >${entry.disabled === true ? ' (d)' : ''}`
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

const CLIP = ['Cut', 'Copy', 'Paste', '---']
const VERBS = ['Duplicate', 'Move up', 'Move down', 'Insert above >', 'Insert below >']
const RULES = ['---', '# Data', 'Show when...', 'Hide when...', 'Style rule...']
const RULES_REPEAT = [...RULES, 'Repeat for each item of >']
const TAIL = ['---', 'Show in Structure', '---', 'Delete']
const SELECT = ['Select >', '---']

describe('Image from data and Color from data', () => {
   const firstInData = (entries: readonly ContextMenuEntry[]): string => lines(entries)[lines(entries).indexOf('# Data') + 1]

   it('come first in Data on an image, an image frame and a callout, each asking the panel for its property', () => {
      const photo = menu('photo', { hasFields: true })
      expect(firstInData(photo.entries)).toBe('Image from data...')
      item(photo.entries, 'Image from data...').onSelect?.()
      expect(photo.calls).toEqual([{ name: 'bindFromData', args: ['photo', { nodeId: 'photo', property: 'image' }] }])
      // A frame holding an image binds the image it holds, the frame being the node the menu is for.
      const flowFrame: PlacedNode = { ...logo, id: 'flowLogo', body: [imageLeaf('flowLogoImage', 'logo.png')] }
      const frame = menu('flowLogo', { hasFields: true, document: flowDocument([flowFrame]) })
      expect(firstInData(frame.entries)).toBe('Image from data...')
      item(frame.entries, 'Image from data...').onSelect?.()
      expect(frame.calls).toEqual([{ name: 'bindFromData', args: ['flowLogo', { nodeId: 'flowLogoImage', property: 'image' }] }])
      const note = menu('note', { hasFields: true })
      expect(firstInData(note.entries)).toBe('Color from data...')
      item(note.entries, 'Color from data...').onSelect?.()
      expect(note.calls).toEqual([{ name: 'bindFromData', args: ['note', { nodeId: 'note', property: 'calloutColor' }] }])
   })

   it('are left out of every other node, and of a document with no data', () => {
      for (const id of ['para', 'head', 'grid', 'sticker', 'table']) {
         expect(lines(menu(id, { hasFields: true }).entries).filter(line => line.endsWith('from data...')), id).toEqual([])
      }
      expect(lines(menu('photo').entries)).not.toContain('Image from data...')
      expect(lines(menu('note').entries)).not.toContain('Color from data...')
   })

   it('are written in French', () => {
      const entries = menu('photo', { hasFields: true, lang: french }).entries
      expect(lines(entries)).toContain('Image depuis les données...')
      expect(lines(menu('note', { hasFields: true, lang: french }).entries)).toContain('Couleur depuis les données...')
   })
})

describe('a node menu per target', () => {
   it('gives a paragraph its verbs, Layout, Template, then Show in Structure and Delete, Data only on a data document', () => {
      expect(lines(menu('para').entries)).toEqual([
         'title Paragraph', ...CLIP, 'Edit in window', ...VERBS,
         '---', '# Layout', 'Place an item here',
         '---', '# Template', 'Fill-in slot',
         ...TAIL,
      ])
      expect(lines(menu('para', { hasFields: true }).entries)).toEqual([
         'title Paragraph', ...CLIP, 'Edit in window', ...VERBS,
         '---', '# Layout', 'Place an item here',
         '---', '# Template', 'Fill-in slot',
         ...RULES_REPEAT,
         ...TAIL,
      ])
   })

   it('gives a heading and a callout the paragraph\'s menu, Move up off on the first block', () => {
      expect(lines(menu('head').entries)).toEqual([
         'title Heading', ...CLIP, 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down', 'Insert above >', 'Insert below >',
         '---', '# Layout', 'Place an item here', '---', '# Template', 'Fill-in slot', ...TAIL,
      ])
      expect(lines(menu('note').entries)[0]).toBe('title Callout')
      expect(lines(menu('note').entries).slice(1)).toEqual(lines(menu('para').entries).slice(1))
   })

   it('gives a grid row no window and no slot', () => {
      expect(lines(menu('grid', { hasFields: true }).entries)).toEqual([
         'title Grid row', ...CLIP, ...VERBS, '---', '# Layout', 'Place an item here', ...RULES_REPEAT, ...TAIL,
      ])
   })

   it('gives a block in a grid cell the cell\'s alignment and Select > Grid row, moving within its cell', () => {
      const { entries } = menu('cellText', { hasFields: true })
      expect(lines(entries)).toEqual([
         'title Paragraph', ...SELECT, ...CLIP, 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Grid cell', '[Alignment: left]',
         '---', '# Template', 'Fill-in slot',
         ...RULES_REPEAT,
         ...TAIL,
      ])
      expect(lines(submenu(entries, 'select'))).toEqual(['Grid row'])
      expect(item(submenu(entries, 'insertBelow'), 'Page break')).toMatchObject({ disabled: true, hint: 'Between top-level blocks only', title: 'Between top-level blocks only' })
   })

   it('gives a flow image Replace, its alignment and Place an item here', () => {
      expect(lines(menu('photo').entries)).toEqual([
         'title Image', ...CLIP, 'Edit in window', 'Replace...', ...VERBS, '---', '# Layout', '[Alignment: center]', 'Place an item here', ...TAIL,
      ])
   })

   it('gives a placed item Rename, its layer and position, and no Move or Insert', () => {
      expect(lines(menu('sticker', { hasFields: true }).entries)).toEqual([
         'title Placed item', ...CLIP, 'Edit in window', 'Rename', 'Duplicate',
         '---', '# Layout', '[Layer: foreground]', 'Stay on page', 'Move with text [x]',
         ...RULES, ...TAIL,
      ])
   })

   it('gives what a placed item holds the block\'s menu, the page break refused and Select > the item by its name', () => {
      const { entries } = menu('stickerText')
      expect(lines(entries)).toEqual([
         'title Paragraph', ...SELECT, ...CLIP, 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Template', 'Fill-in slot',
         ...TAIL,
      ])
      expect(lines(submenu(entries, 'select'))).toEqual(['Placed item: New in 2026'])
      expect(item(submenu(entries, 'insertAbove'), 'Page break').hint).toBe('Between top-level blocks only')
   })

   it('gives a page item in template mode its layer, fit, the three locks and Done', () => {
      const { entries } = menu('logo', { mode: 'template', hasFields: true })
      expect(lines(entries)).toEqual([
         'title Page item', ...CLIP, 'Edit in window', 'Replace...', 'Duplicate',
         '---', '# Layout', '[Layer: foreground]', expect.stringMatching(/^Fit frame to image/),
         '---', '# Lock', 'Free [x]', 'Position locked', 'Locked',
         '---', '# Page template', 'Done',
         '---', '# Data', 'Image from data...', 'Show when...', 'Hide when...', 'Style rule...', '---', 'Arrange >', 'Show in Structure', '---', 'Delete',
      ])
      expect(item(entries, 'Done').shortcut).toBe('Esc')
      expect(item(entries, 'Locked').keepsOpen).toBe(true)
   })

   it('gives the filled page item Replace, Duplicate and Delete refused in the page template, and Edit page template', () => {
      const { entries } = menu('logo', { hasFields: true })
      expect(lines(entries)).toEqual([
         'title Page item', 'Cut (d) In the page template', 'Copy', 'Paste (d) In the page template', '---', 'Replace...', 'Duplicate (d) In the page template',
         '---', '# Page template', 'Edit page template',
         '---', 'Arrange > (d)', 'Show in Structure', '---', 'Delete (d) In the page template',
      ])
      expect(item(entries, 'Delete').title).toBe(t.typstTemplateDeleteRefused)
      expect(item(entries, 'Duplicate').title).toBe(t.typstTemplateDeleteRefused)
      const locked = menu('logo', { document: guide({ lock: 'locked' }) }).entries
      expect(item(locked, 'Replace...')).toMatchObject({ disabled: true, hint: 'Locked' })
   })

   it('gives a page number Done in template mode and Edit page template, Delete refused, when filled', () => {
      expect(lines(menu('number', { mode: 'template', hasFields: true }).entries)).toEqual([
         'title Page number', ...CLIP, 'Duplicate', '---', '# Page template', 'Done', ...TAIL,
      ])
      expect(lines(menu('number', { hasFields: true }).entries)).toEqual([
         'title Page number', 'Cut (d) In the page template', 'Copy', 'Paste (d) In the page template', '---', '# Page template', 'Edit page template', '---', 'Show in Structure', '---', 'Delete (d) In the page template',
      ])
   })

   it('gives a page break its verbs only', () => {
      expect(lines(menu('brk', { hasFields: true }).entries)).toEqual(['title Page break', ...CLIP, ...VERBS, ...TAIL])
   })

   it('gives a Repeat its verbs, Copies per line, and its own Data', () => {
      expect(lines(menu('cards', { hasFields: true }).entries)).toEqual([
         'title Repeat', ...CLIP, 'Duplicate', 'Move up', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Layout', '[Copies per line: 1]', 'Place an item here',
         '---', '# Data', 'Repeat for each item of >', 'Only items where...', 'Item style rule...', 'Show when...', 'Hide when...', '---', 'Stop repeating',
         ...TAIL,
      ])
   })

   it('gives a quarantined raw block Edit source', () => {
      expect(lines(menu('raw').entries)).toEqual([
         'title Raw Typst', ...CLIP, 'Edit source', ...VERBS, '---', '# Layout', 'Place an item here', ...TAIL,
      ])
   })

   it('gives a raw block no Edit source in Focused density, which shows no code', () => {
      const focused = { ...guide(), density: 'focused' as const }
      expect(lines(menu('raw', { document: focused }).entries)).not.toContain('Edit source')
      expect(lines(menu('raw', { document: { ...guide(), density: 'pro' } }).entries)).toContain('Edit source')
   })

   it('gives a table Edit lines under Rows and columns', () => {
      expect(lines(menu('table').entries)).toEqual([
         'title Table', ...CLIP, 'Edit in window', ...VERBS, '---', '# Rows and columns', 'Edit lines', '---', '# Layout', 'Place an item here', ...TAIL,
      ])
   })

   it('refuses a slot and a page break inside a Repeat, places an item in its template, and selects the Repeat by its array', () => {
      const { entries } = menu('cardText', { hasFields: true })
      expect(lines(entries)).toEqual([
         'title Paragraph', ...SELECT, ...CLIP, 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Layout', 'Place an item here',
         '---', '# Template', 'Fill-in slot (d) Inside a Repeat',
         ...RULES, 'Repeat for each item of > (d)', 'For each: exhibitors >',
         ...TAIL,
      ])
      expect(item(entries, 'Fill-in slot').title).toBe('Inside a Repeat')
      expect(lines(submenu(entries, 'select'))).toEqual(['For each: exhibitors'])
      expect(item(submenu(entries, 'insertBelow'), 'Page break').disabled).toBe(true)
   })

   it('adds the Block panel\'s Collapse all and Expand all after the node\'s list', () => {
      const { entries, calls } = menu('para', { panel: true })
      expect(lines(entries)).toEqual([...lines(menu('para').entries), '---', 'Collapse all sections', 'Expand all sections'])
      item(entries, 'Collapse all sections').onSelect()
      expect(calls.map(call => call.name)).toEqual(['collapseAll'])
   })

   it('speaks French', () => {
      const { entries } = menu('cellText', { lang: french })
      expect(lines(entries).slice(0, 14)).toEqual([
         'title Paragraphe', 'Sélectionner >', '---', 'Couper', 'Copier', 'Coller', '---', 'Modifier dans une fenêtre', 'Dupliquer', 'Monter (d)', 'Descendre (d)', 'Insérer au-dessus >', 'Insérer en dessous >', '---',
      ])
      expect(item(submenu(entries, 'insertBelow'), 'Saut de page').hint).toBe('Seulement entre blocs de premier niveau')
      expect(lines(submenu(entries, 'select'))).toEqual(['Rangée de grille'])
   })
})

describe('Select at a point of the page', () => {
   const text: SelectionCandidate = { kind: 'node', nodeId: 'para', copy: null, blockKind: 'paragraph', isPageItem: false, name: 'Welcome', group: 'text', chips: [], dot: null }
   const seal: SelectionCandidate = {
      kind: 'node', nodeId: 'logo', copy: null, blockKind: 'rectangle', isPageItem: true, name: 'Gold seal', group: 'back', chips: ['template', 'locked'], dot: '#c9a24a',
   }
   const stamp: SelectionCandidate = { kind: 'node', nodeId: 'sticker', copy: null, blockKind: 'placed', isPageItem: false, name: 'New in 2026', group: 'front', chips: ['flow'], dot: null }
   const verticalGuide: SelectionCandidate = { kind: 'guide', masterId: 'master', guideId: 'g1', axis: 'vertical', mm: 170, group: 'guides', chips: ['locked'], dot: null }
   const templateRow: SelectionCandidate = { kind: 'template', masterId: 'master', name: 'Letterhead', group: 'back', chips: [], dot: null }

   it('comes right under the title, listing the candidates under their group heads, chips and all', () => {
      const { entries } = menu('para', { candidates: [stamp, text, seal, templateRow, verticalGuide] })
      expect(lines(entries).slice(0, 4)).toEqual(['title Paragraph', 'Select >', '---', 'Cut'])
      const submenuEntries = submenu(entries, 'select')
      expect(lines(submenuEntries)).toEqual([
         '# In front of text', 'Placed item: New in 2026',
         '# Text', 'Welcome',
         '# Behind text and page items', 'Gold seal', 'Page template, Letterhead',
         '# Guides', 'Vertical guide, 170 mm',
      ])
      expect(submenuEntries.filter((entry): entry is ContextMenuItem => !('type' in entry)).map(entry => entry.chips)).toEqual([
         ['Moves with text'], [], ['Template', 'Locked'], [], ['Locked'],
      ])
   })

   it('selects a row on the page it was listed on, and rings only the items on the page', () => {
      const { entries, calls } = menu('para', { candidates: [text, seal, verticalGuide] })
      const rows = submenu(entries, 'select').filter((entry): entry is ContextMenuItem => !('type' in entry))
      rows[1].onPreview?.(true)
      rows[1].onPreview?.(false)
      rows[2].onPreview?.(true)
      rows[2].onSelect()
      expect(calls).toEqual([
         { name: 'previewRing', args: ['logo'] },
         { name: 'previewRing', args: [null] },
         { name: 'previewRing', args: [null] },
         { name: 'selectCandidate', args: [verticalGuide, 2] },
      ])
   })

   it('is left out under two candidates, whatever holds the node', () => {
      expect(lines(menu('cellText', { candidates: [text] }).entries)).not.toContain('Select >')
      expect(lines(menu('cellText', { candidates: [] }).entries)).not.toContain('Select >')
      expect(lines(menu('cellText').entries)).toContain('Select >')
   })

   it('is written in French', () => {
      const { entries } = menu('para', { lang: french, candidates: [text, seal, verticalGuide] })
      expect(lines(submenu(entries, 'select'))).toEqual([
         '# Texte', 'Welcome',
         '# Derrière le texte et éléments de page', 'Gold seal',
         '# Repères', 'Repère vertical, 170 mm',
      ])
      expect(item(submenu(entries, 'select'), 'Gold seal').chips).toEqual(['Modèle', 'Verrouillé'])
   })

   it('names a nameless item by its kind', () => {
      const bare: SelectionCandidate = { ...seal, name: '', chips: [], dot: null }
      const flowItem: SelectionCandidate = { ...stamp, name: '' }
      const { entries } = menu('para', { candidates: [flowItem, bare] })
      expect(lines(submenu(entries, 'select'))).toEqual(['# In front of text', 'Placed item', '# Behind text and page items', 'Rectangle'])
   })
})

describe('the Insert submenus', () => {
   it('offer the frequent kinds, then All blocks..., in the flow', () => {
      expect(lines(submenu(menu('para').entries, 'insertBelow'))).toEqual([
         'Paragraph', 'Heading', 'List', 'Table', 'Image', 'Callout', 'Grid row', 'Repeat', 'Placed item', 'Page break', '---', 'All blocks...',
      ])
   })

   it('leave out a page break that would open the flow', () => {
      expect(lines(submenu(menu('head').entries, 'insertAbove'))).not.toContain('Page break')
      expect(lines(submenu(menu('head').entries, 'insertBelow'))).toContain('Page break')
   })

   it('offer page template kinds in template content', () => {
      expect(lines(submenu(menu('footerText', { mode: 'template' }).entries, 'insertBelow'))).toEqual([
         'Page number', 'Paragraph', 'Image', 'Placed item', '---', 'All blocks...',
      ])
   })

   it('insert in the node\'s own list, above its anchored items or right after it', () => {
      const above = menu('anchor')
      item(submenu(above.entries, 'insertAbove'), 'Table').onSelect()
      expect(above.calls).toEqual([{ name: 'insert', args: ['table', { kind: 'body', parent: { kind: 'flow' }, index: 6, replaces: null }, ANCHOR, { nodeId: 'anchor', side: 'above' }] }])

      const below = menu('footerText', { mode: 'template' })
      item(submenu(below.entries, 'insertBelow'), 'Paragraph').onSelect()
      expect(below.calls[0].args[1]).toEqual({ kind: 'body', parent: { kind: 'masterRegion', masterId: 'master', region: 'footer' }, index: 1, replaces: null })

      const all = menu('para')
      item(submenu(all.entries, 'insertBelow'), 'All blocks...').onSelect()
      expect(all.calls.map(call => call.name)).toEqual(['revealCatalog'])
   })
})

describe('the entries act on the node they were built for', () => {
   it('call each command with the captured id', () => {
      const run = (nodeId: string, label: string, options: Parameters<typeof menu>[1] = {}): Call => {
         const { entries, calls } = menu(nodeId, options)
         item(entries, label).onSelect()
         return calls[0]
      }
      expect(run('para', 'Edit in window')).toEqual({ name: 'openEditor', args: ['para', ANCHOR] })
      expect(run('photo', 'Replace...')).toEqual({ name: 'replaceImage', args: ['photo', ANCHOR] })
      expect(run('logo', 'Replace...', { mode: 'template' })).toEqual({ name: 'replaceImage', args: ['logoImage', ANCHOR] })
      expect(run('sticker', 'Rename')).toEqual({ name: 'focusName', args: ['sticker'] })
      expect(run('para', 'Duplicate')).toEqual({ name: 'duplicate', args: ['para'] })
      expect(run('para', 'Move up')).toEqual({ name: 'move', args: ['para', 'up'] })
      expect(run('para', 'Move down')).toEqual({ name: 'move', args: ['para', 'down'] })
      expect(run('para', 'Place an item here')).toEqual({ name: 'placeItemHere', args: ['para', ANCHOR] })
      expect(run('para', 'Fill-in slot')).toEqual({ name: 'setSlot', args: ['para', true] })
      expect(run('sticker', 'Stay on page')).toEqual({ name: 'switchPosition', args: ['sticker', 'page'] })
      expect(run('logo', 'Locked', { mode: 'template' })).toEqual({ name: 'setLock', args: ['logo', 'locked'] })
      expect(run('logo', 'Done', { mode: 'template' })).toEqual({ name: 'leaveTemplate', args: [] })
      expect(run('logo', 'Edit page template')).toEqual({ name: 'enterTemplate', args: ['master', 'logo'] })
      expect(run('table', 'Edit lines')).toEqual({ name: 'enterLines', args: ['table'] })
      expect(run('para', 'Show in Structure')).toEqual({ name: 'showInStructure', args: ['para'] })
      expect(run('para', 'Delete')).toEqual({ name: 'remove', args: ['para'] })
   })

   it('select and preview a holder from Select', () => {
      const { entries, calls } = menu('cellText')
      const gridRow = item(submenu(entries, 'select'), 'Grid row')
      gridRow.onPreview?.(true)
      gridRow.onPreview?.(false)
      gridRow.onSelect()
      expect(calls).toEqual([
         { name: 'previewRing', args: ['grid'] },
         { name: 'previewRing', args: [null] },
         { name: 'select', args: ['grid'] },
      ])
   })

   it('run the segmented rows on their node: the cell, the image, the layer', () => {
      const segmented = (nodeId: string, label: string, value: string, mode: CanvasMode = 'content'): Call => {
         const { entries, calls } = menu(nodeId, { mode })
         const row = entries.find(entry => 'type' in entry && entry.type === 'segmented' && entry.label === label)
         if (row === undefined || !('type' in row) || row.type !== 'segmented') throw new Error(`no ${label}`)
         row.onChange(value)
         return calls[0]
      }
      expect(segmented('cellText', 'Alignment', 'center')).toEqual({ name: 'setCellAlign', args: ['cellA', { horizontal: 'center' }] })
      expect(segmented('photo', 'Alignment', 'right')).toEqual({ name: 'setImageAlign', args: ['photo', 'right'] })
      expect(segmented('logo', 'Layer', 'background', 'template')).toEqual({ name: 'setLayer', args: ['logo', 'background'] })
   })

   it('is empty for a node the document no longer holds', () => {
      expect(menu('gone').entries).toEqual([])
   })
})

// ##############
// # ROW GUTTER #
// ##############

describe('the row gutter\'s slice', () => {
   /** The press fixture: its table's first body row repeats over the items, the second holds the total. */
   function gutter(row: number, document: TypstDocument = buildPressFixture(), lang: T = t): { entries: ContextMenuEntry[]; calls: Call[] } {
      const { commands, calls } = recorder()
      const counts: Record<string, number> = { items: 2 }
      return { entries: gutterMenuEntries({ t: lang, document, tableId: 'items-table', row, itemCount: array => counts[array] ?? 0, anchorRect: ANCHOR, commands, rules }), calls }
   }
   const unbound = (): TypstDocument => updateNodeById(buildPressFixture(), 'items-table', node => {
      if (node.kind !== 'block') return node
      const { rowBindings: _bindings, ...rest } = node
      return rest
   })
   const repeatOf = (entries: readonly ContextMenuEntry[]): ContextMenuEntry | undefined => entries.find(entry => 'type' in entry && entry.type === 'submenu' && entry.id === 'repeat')
   const ROW_RULES = ['Show when...', 'Hide when...', 'Style rule...']

   it('names the row, then inserts and deletes it, then Repeat for each item of and its three rules', () => {
      expect(lines(gutter(1, unbound()).entries)).toEqual([
         '# Row 2', 'Insert row above', 'Insert row below', 'Delete this row', '---', 'Repeat for each item of >', ...ROW_RULES,
      ])
   })

   it('lists the arrays in the Repeat submenu, with their item counts, none checked on a row that does not repeat', () => {
      const arrays = submenu(gutter(1, unbound()).entries, 'repeat')
      expect(lines(arrays)).toEqual(['items', '---', 'New Array field...'])
      expect(item(arrays, 'items')).toMatchObject({ hint: '2 items', checked: false })
   })

   it('checks the array a repeating row repeats over and ends with Stop repeating', () => {
      expect(lines(submenu(gutter(0).entries, 'repeat'))).toEqual(['items [x]', '---', 'New Array field...', '---', 'Stop repeating'])
   })

   it('refuses Repeat on a row while another row of the table repeats, the reason as its tooltip', () => {
      expect(repeatOf(gutter(1).entries)).toMatchObject({ disabled: true, title: t.typstRepeatOnlyOne, entries: [] })
   })

   it('refuses Repeat on a row of a table inside a Repeat', () => {
      const press = unbound()
      const inner = leaf('inner', 'table', { richHeaders: [[{ text: 'A' }]], richRows: [[[{ text: 'a' }]]] })
      const document: TypstDocument = { ...press, flow: [...press.flow, { kind: 'repeat', id: 'cards', array: 'items', body: [inner] }] }
      const { commands } = recorder()
      const entries = gutterMenuEntries({ t, document, tableId: 'inner', row: 0, itemCount: () => 0, anchorRect: ANCHOR, commands, rules })
      expect(repeatOf(entries)).toMatchObject({ disabled: true, hint: 'Inside a Repeat', title: 'Inside a Repeat' })
   })

   it('offers New Array field... alone with no array to repeat over, and disables Delete on a table\'s last row', () => {
      const document = flowDocument([leaf('items-table', 'table', { richHeaders: [[{ text: 'A' }]], richRows: [[[{ text: 'a' }]]] })])
      const { entries, calls } = gutter(0, document)
      expect(lines(entries)).toEqual(['# Row 1', 'Insert row above', 'Insert row below', 'Delete this row (d)', '---', 'Repeat for each item of >', ...ROW_RULES])
      expect(lines(submenu(entries, 'repeat'))).toEqual(['New Array field...'])
      item(submenu(entries, 'repeat'), 'New Array field...').onSelect()
      expect(calls).toEqual([{ name: 'repeatTableRow', args: ['items-table', 0, null] }])
   })

   it('runs every entry on the table and the row it was opened for', () => {
      const { entries, calls } = gutter(1, unbound())
      for (const label of ['Insert row above', 'Insert row below', 'Delete this row']) item(entries, label).onSelect()
      item(submenu(entries, 'repeat'), 'items').onSelect()
      item(submenu(gutter(0).entries, 'repeat'), 'Stop repeating').onSelect()
      expect(calls.slice(0, 4)).toEqual([
         { name: 'insertRow', args: ['items-table', 1] },
         { name: 'insertRow', args: ['items-table', 2] },
         { name: 'removeRow', args: ['items-table', 1] },
         { name: 'repeatTableRow', args: ['items-table', 1, 'items'] },
      ])
   })

   it('is empty for a table the document no longer holds, and speaks French', () => {
      expect(gutter(0, flowDocument([])).entries).toEqual([])
      expect(lines(gutter(1, unbound(), french).entries).slice(0, 4)).toEqual(['# Ligne 2', 'Insérer une ligne au-dessus', 'Insérer une ligne en-dessous', 'Supprimer cette ligne'])
   })
})

// ###############
// # SUB-TARGETS #
// ###############

describe('the canvas sub-targets: a table row and cell, a printed field', () => {
   const ROW_RULES = ['Show when...', 'Hide when...', 'Style rule...']
   const press = buildPressFixture()
   const shape = tableShapeKey(press, 'items-table') ?? ''
   const cellAt = (row: number | 'header', column: number, document: TypstDocument = press): NodeMenuSubTargets => (
      { cell: { row, column, shape: tableShapeKey(document, document === press ? 'items-table' : 'stand') ?? '' } }
   )
   const descriptionChip: NonNullable<NodeMenuSubTargets['field']> = {
      target: { kind: 'chip', nodeId: 'items-table', field: { kind: 'tableCell', row: 0, column: 1 }, offset: 0 },
      path:   'items[].description',
   }

   /** The menu the canvas opens on a data document, with the rule items' subjects recorded. */
   function canvas(nodeId: string, sub: NodeMenuSubTargets, document: TypstDocument = press, lang: T = t): { entries: ContextMenuEntry[]; calls: Call[] } {
      const { commands, calls } = recorder()
      const recordingRules = {
         visibilityModeOf: () => null,
         startVisibility:  (subject: unknown, mode: unknown) => calls.push({ name: 'startVisibility', args: [subject, mode] }),
         startStyleRule:   (subject: unknown) => calls.push({ name: 'startStyleRule', args: [subject] }),
      } as unknown as RuleActions
      const counts: Record<string, number> = { items: 4 }
      const input: NodeMenuInput = {
         t: lang, document, nodeId, mode: 'content', surface: 'canvas', sub, hasFields: true, itemCount: array => counts[array] ?? 0,
         anchorRect: ANCHOR, commands, rules: recordingRules,
      }
      return { entries: nodeMenuEntries(input), calls }
   }

   it('names a body row in the title, edits it and its column under Rows and columns, and puts it first in Data', () => {
      expect(shape).not.toBe('')
      expect(lines(canvas('items-table', cellAt(1, 1)).entries)).toEqual([
         'title Table, row 2', ...CLIP, 'Edit in window', 'Duplicate', 'Move up', 'Move down', 'Insert above >', 'Insert below >',
         '---', '# Rows and columns', 'Insert row above', 'Insert row below', 'Delete this row', 'Column 2 >', 'Edit lines',
         '---', '# Layout', 'Place an item here',
         '---', '# Row 2', 'Repeat for each item of > (d)', ...ROW_RULES, 'This cell >', 'Table >',
         ...TAIL,
      ])
   })

   it('holds the column\'s inserts, its alignment and its delete in the column submenu', () => {
      expect(lines(submenu(canvas('items-table', cellAt(1, 1)).entries, 'column'))).toEqual([
         'Insert column left', 'Insert column right', '---', '[Alignment: left]', '---', 'Delete this column',
      ])
      expect(lines(submenu(canvas('items-table', cellAt(0, 2)).entries, 'column'))[3]).toBe('[Alignment: right]')
   })

   it('offers the repeating row its arrays, the current one checked, and This cell and Table their rules', () => {
      const { entries } = canvas('items-table', cellAt(0, 1))
      expect(lines(entries)[0]).toBe('title Table, row 1')
      expect(lines(submenu(entries, 'repeat'))).toEqual(['items [x]', '---', 'New Array field...', '---', 'Stop repeating'])
      expect(lines(submenu(entries, 'thisCell'))).toEqual(ROW_RULES)
      expect(lines(submenu(entries, 'nodeData'))).toEqual([...ROW_RULES, 'Repeat for each item of > (d)'])
      expect(item(submenu(entries, 'nodeData'), 'Show when...')).toBeDefined()
      expect(submenu(entries, 'nodeData').find(entry => 'type' in entry && entry.type === 'submenu')).toMatchObject({ hint: 'Holds a repeat' })
   })

   it('names the header row, refusing what only a body row takes', () => {
      const { entries } = canvas('items-table', cellAt('header', 0))
      const rows = lines(entries)
      expect(rows[0]).toBe('title Table, header row')
      expect(rows.slice(rows.indexOf('# Rows and columns'), rows.indexOf('# Rows and columns') + 6)).toEqual([
         '# Rows and columns', 'Insert row above (d)', 'Insert row below', 'Delete this row (d) Not on the header row', 'Column 1 >', 'Edit lines',
      ])
      expect(rows.slice(rows.indexOf('# Header row'))).toEqual([
         '# Header row', 'Repeat for each item of > (d)', 'Show when... (d)', 'Hide when... (d)', 'Style rule... (d)', 'This cell > (d)', 'Table >', ...TAIL,
      ])
      expect(item(entries, 'Insert row above').title).toBe('Not on the header row')
   })

   it('puts a printed field first in Data, the paragraph\'s own rules in its submenu', () => {
      const field: NodeMenuSubTargets = { field: { target: { kind: 'chip', nodeId: 'bill-to', field: { kind: 'richText' }, offset: 9 }, path: 'client.name' } }
      const { entries } = canvas('bill-to', field)
      const rows = lines(entries)
      expect(rows[0]).toBe('title Paragraph')
      expect(rows.slice(rows.indexOf('# This field: client.name'))).toEqual(['# This field: client.name', ...ROW_RULES, 'Paragraph >', ...TAIL])
   })

   it('keeps Rows and columns on a field\'s row in a table, the field first in Data, then its row, cell and table', () => {
      const { entries } = canvas('items-table', { ...cellAt(0, 1), field: descriptionChip })
      const rows = lines(entries)
      expect(rows[0]).toBe('title Table, row 1')
      expect(rows).toContain('# Rows and columns')
      expect(rows.slice(rows.indexOf('# This field: items[].description'))).toEqual([
         '# This field: items[].description', ...ROW_RULES, 'Row 1 >', 'This cell >', 'Table >', ...TAIL,
      ])
      expect(lines(submenu(entries, 'rowData'))).toEqual(['Repeat for each item of >', 'Nest items from > (d)', ...ROW_RULES])
   })

   it('refuses the row\'s Repeat for a cell of a table inside a Repeat, and selects the Repeat by its array', () => {
      const stand = { kind: 'block', id: 'stand', type: 'table', richRows: [[[{ text: 'Stand' }], [{ text: 'B12' }]]] } as BlockNode
      const document: TypstDocument = updateNodeById(buildRepeatFixture(), 'cards', node => (node.kind === 'repeat' ? { ...node, body: [...node.body, stand] } : node))
      const { entries } = canvas('stand', cellAt(0, 1, document), document)
      const rows = lines(entries)
      expect(rows[0]).toBe('title Table, row 1')
      expect(rows.slice(rows.indexOf('# Row 1'), rows.indexOf('# Row 1') + 7)).toEqual(['# Row 1', 'Repeat for each item of > (d)', ...ROW_RULES, 'This cell >', 'Table >'])
      expect(entries.find(entry => 'type' in entry && entry.type === 'submenu' && entry.id === 'repeat')).toMatchObject({ hint: 'Inside a Repeat' })
      expect(lines(submenu(entries, 'select'))).toEqual(['For each: items'])
   })

   it('acts at the pointer\'s row and column, each entry on the table it was built for', () => {
      const { entries, calls } = canvas('items-table', cellAt(1, 1))
      for (const label of ['Insert row above', 'Insert row below', 'Delete this row']) item(entries, label).onSelect()
      const column = submenu(entries, 'column')
      for (const label of ['Insert column left', 'Insert column right', 'Delete this column']) item(column, label).onSelect()
      const alignment = column.find(entry => 'type' in entry && entry.type === 'segmented')
      if (alignment === undefined || !('type' in alignment) || alignment.type !== 'segmented') throw new Error('no alignment')
      alignment.onChange('center')
      expect(calls).toEqual([
         { name: 'insertRow', args: ['items-table', 1] },
         { name: 'insertRow', args: ['items-table', 2] },
         { name: 'removeRow', args: ['items-table', 1] },
         { name: 'insertColumn', args: ['items-table', 1] },
         { name: 'insertColumn', args: ['items-table', 2] },
         { name: 'removeColumn', args: ['items-table', 1] },
         { name: 'setColumnAlign', args: ['items-table', 1, 'center'] },
      ])
      const header = canvas('items-table', cellAt('header', 0))
      item(header.entries, 'Insert row below').onSelect()
      expect(header.calls).toEqual([{ name: 'insertRow', args: ['items-table', 0] }])
   })

   it('opens each rule on its own target: the field, the row, the cell, the table', () => {
      const { entries, calls } = canvas('items-table', { ...cellAt(1, 2), field: { target: { kind: 'chip', nodeId: 'items-table', field: { kind: 'tableCell', row: 1, column: 2 }, offset: 0 }, path: 'total' } })
      item(entries, 'Show when...').onSelect()
      item(submenu(entries, 'rowData'), 'Hide when...').onSelect()
      item(submenu(entries, 'thisCell'), 'Style rule...').onSelect()
      item(submenu(entries, 'nodeData'), 'Show when...').onSelect()
      expect(calls.map(call => call.args[0])).toEqual([
         { kind: 'target', target: { kind: 'chip', nodeId: 'items-table', field: { kind: 'tableCell', row: 1, column: 2 }, offset: 0 } },
         { kind: 'target', target: { kind: 'rows', nodeId: 'items-table', row: 1 } },
         { kind: 'target', target: { kind: 'cell', nodeId: 'items-table', row: 1, column: 2 } },
         { kind: 'target', target: { kind: 'node', nodeId: 'items-table' } },
      ])
   })

   it('drops a cell once the table\'s shape changed and a field once its chip is gone: the plain menu', () => {
      const stale = canvas('items-table', { cell: { row: 1, column: 1, shape: '9x9' } })
      expect(lines(stale.entries)[0]).toBe('title Table')
      expect(lines(stale.entries)).not.toContain('Insert row above')
      expect(lines(stale.entries)).toContain('# Data')
      const moved = canvas('bill-to', { field: { target: { kind: 'chip', nodeId: 'bill-to', field: { kind: 'richText' }, offset: 3 }, path: 'client.name' } })
      expect(lines(moved.entries)).toContain('# Data')
      expect(lines(moved.entries)).not.toContain('# This field: client.name')
      // An edit that keeps the table's shape keeps the cell.
      expect(lines(canvas('items-table', cellAt(1, 1), setColumnAlign(press, 'items-table', 0, 'right').document).entries)[0]).toBe('title Table, row 2')
   })

   it('leaves Data out on a document without fields, keeping Rows and columns', () => {
      const plain = flowDocument([leaf('plainTable', 'table', { richHeaders: [[{ text: 'A' }], [{ text: 'B' }]], richRows: [[[], []], [[], []]] })])
      const { commands } = recorder()
      const entries = nodeMenuEntries({
         t, document: plain, nodeId: 'plainTable', mode: 'content', surface: 'canvas', hasFields: false, itemCount: () => 0, anchorRect: ANCHOR, commands, rules,
         sub: { cell: { row: 0, column: 0, shape: tableShapeKey(plain, 'plainTable') ?? '' } },
      })
      expect(lines(entries)).toEqual([
         'title Table, row 1', ...CLIP, 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Rows and columns', 'Insert row above', 'Insert row below', 'Delete this row', 'Column 1 >', 'Edit lines',
         '---', '# Layout', 'Place an item here', ...TAIL,
      ])
   })

   it('speaks French', () => {
      const rows = lines(canvas('items-table', cellAt('header', 1), press, french).entries)
      expect(rows[0]).toBe('title Tableau, ligne d\'en-tête')
      expect(rows).toContain('# Lignes et colonnes')
      expect(rows).toContain('Colonne 2 >')
      expect(rows).toContain('Supprimer cette ligne (d) Pas sur la ligne d\'en-tête')
      expect(lines(canvas('items-table', cellAt(1, 0), press, french).entries)[0]).toBe('title Tableau, ligne 2')
   })
})

// #############
// # SHORTCUTS #
// #############

describe('the shortcuts shown on the rows', () => {
   function shortcuts(entries: readonly ContextMenuEntry[]): Record<string, string | undefined> {
      return Object.fromEntries(entries.flatMap(entry => (!('type' in entry) && entry.id !== undefined ? [[entry.id, entry.shortcut]] : [])))
   }

   it('shows the canvas keys beside Edit in window, Duplicate, Move up, Move down and Delete', () => {
      const keys = shortcuts(menu('para').entries)
      // Enter types into text typed on the page, so its Edit in window shows no key; a raw block's does.
      expect(keys.edit).toBeUndefined()
      expect(shortcuts(menu('raw').entries).edit).toBe('Enter')
      expect(keys.duplicate).toBe('Ctrl+D')
      expect(keys.moveUp).toBe(`Alt+${String.fromCodePoint(0x2191)}`)
      expect(keys.moveDown).toBe(`Alt+${String.fromCodePoint(0x2193)}`)
      expect(keys.delete).toBe('Delete')
      // A disabled Move keeps its key in sight, as the toolbar's would.
      expect(item(menu('head').entries, 'Move up').shortcut).toBe(keys.moveUp)
   })

   it('shows Enter on Edit source too', () => {
      expect(item(menu('raw').entries, 'Edit source').shortcut).toBe('Enter')
   })

   it('shows them on the Block panel\'s More menu as well', () => {
      expect(shortcuts(menu('para', { panel: true }).entries).duplicate).toBe('Ctrl+D')
   })

   it('names the keys in French', () => {
      const keys = shortcuts(menu('para', { lang: french }).entries)
      expect(shortcuts(menu('raw', { lang: french }).entries).edit).toBe('Entrée')
      expect(keys.duplicate).toBe('Ctrl+D')
      expect(keys.delete).toBe('Suppr')
   })
})

describe('Cut, Copy and Paste', () => {
   it('come first with their shortcuts and act on the node the menu was built for', () => {
      const { entries, calls } = menu('para')
      expect(lines(entries).slice(0, 6)).toEqual(['title Paragraph', 'Cut', 'Copy', 'Paste', '---', 'Edit in window'])
      expect(['Cut', 'Copy', 'Paste'].map(label => item(entries, label).shortcut)).toEqual(['Ctrl+X', 'Ctrl+C', 'Ctrl+V'])
      item(entries, 'Cut').onSelect()
      item(entries, 'Copy').onSelect()
      item(entries, 'Paste').onSelect()
      expect(calls).toEqual([
         { name: 'cut', args: ['para'] },
         { name: 'copy', args: ['para'] },
         { name: 'paste', args: [{ kind: 'after', nodeId: 'para' }] },
      ])
   })

   it('disable Cut where Delete is disabled, with the same reason', () => {
      const flowInTemplateMode = menu('para', { mode: 'template' }).entries
      expect(item(flowInTemplateMode, 'Cut')).toMatchObject({ disabled: true })
      expect(item(flowInTemplateMode, 'Cut').hint).toBe(item(flowInTemplateMode, 'Delete').hint)
      const pageTemplateContent = menu('number').entries
      expect(item(pageTemplateContent, 'Cut')).toMatchObject({ disabled: true, hint: 'In the page template', title: item(pageTemplateContent, 'Delete').title })
      expect(item(pageTemplateContent, 'Copy').disabled).toBeUndefined()
      expect(item(menu('para').entries, 'Cut').disabled).toBeUndefined()
   })

   it('disable Paste with the reason the clipboard or the spot gave, as its hint and tooltip', () => {
      const reason: PasteAvailability = { allowed: false, hint: 'Inside a Repeat', title: 'Cannot paste here: this cannot go inside a Repeat.' }
      const { entries } = menu('para', { paste: reason })
      expect(item(entries, 'Paste')).toMatchObject({ disabled: true, hint: 'Inside a Repeat', title: reason.allowed ? undefined : reason.title })
   })

   it('keep Paste off on page template content shown outside template mode, and say so', () => {
      const entries = menu('number').entries
      expect(item(entries, 'Paste')).toMatchObject({ disabled: true, hint: 'In the page template' })
   })

   it('say the page template reason only when the clipboard itself is not the reason', () => {
      const entries = menu('number', { paste: { allowed: false, hint: 'Nothing to paste', title: 'Nothing to paste: the clipboard holds no blocks.' } }).entries
      expect(item(entries, 'Paste').hint).toBe('Nothing to paste')
   })

   it('read in French', () => {
      const { entries } = menu('para', { lang: french })
      expect(lines(entries).slice(1, 5)).toEqual(['Couper', 'Copier', 'Coller', '---'])
   })
})
