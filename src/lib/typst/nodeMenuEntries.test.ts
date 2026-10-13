import { describe, expect, it } from 'vitest'

import { gutterMenuEntries, nodeMenuEntries, type NodeMenuCommands, type NodeMenuInput } from './nodeMenuEntries'
import { buildPressFixture } from './model/fixtures'
import { updateNodeById } from './model/treeUpdate'
import { flowDocument, imageLeaf, leaf, testMaster } from './emitTestDocuments'
import { translations, type T } from '../i18n'
import type { RuleActions } from '../../hooks/useRuleActions'
import type { ContextMenuEntry, ContextMenuItem } from '../../molecules/ContextMenu'
import type { CanvasMode } from './editPermissions'
import type { FlowNode, GridNode, PlacedNode, RepeatNode, TypstDocument } from './model/types'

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

function menu(nodeId: string, options: { mode?: CanvasMode; hasFields?: boolean; document?: TypstDocument; panel?: boolean; lang?: T } = {}): { entries: ContextMenuEntry[]; calls: Call[] } {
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

const VERBS = ['Duplicate', 'Move up', 'Move down', 'Insert above >', 'Insert below >']
const RULES = ['---', '# Data', 'Show when...', 'Hide when...', 'Style rule...']
const TAIL = ['---', 'Show in Structure', '---', 'Delete']

describe('a node menu per target', () => {
   it('gives a paragraph its verbs, Layout, Template, then Show in Structure and Delete, Data only on a data document', () => {
      expect(lines(menu('para').entries)).toEqual([
         'title Paragraph', 'Edit in window', ...VERBS,
         '---', '# Layout', 'Place an item here',
         '---', '# Template', 'Fill-in slot',
         ...TAIL,
      ])
      expect(lines(menu('para', { hasFields: true }).entries)).toEqual([
         'title Paragraph', 'Edit in window', ...VERBS,
         '---', '# Layout', 'Place an item here',
         '---', '# Template', 'Fill-in slot',
         ...RULES,
         ...TAIL,
      ])
   })

   it('gives a heading and a callout the paragraph\'s menu, Move up off on the first block', () => {
      expect(lines(menu('head').entries)).toEqual([
         'title Heading', 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down', 'Insert above >', 'Insert below >',
         '---', '# Layout', 'Place an item here', '---', '# Template', 'Fill-in slot', ...TAIL,
      ])
      expect(lines(menu('note').entries)[0]).toBe('title Callout')
      expect(lines(menu('note').entries).slice(1)).toEqual(lines(menu('para').entries).slice(1))
   })

   it('gives a grid row no window and no slot', () => {
      expect(lines(menu('grid', { hasFields: true }).entries)).toEqual([
         'title Grid row', ...VERBS, '---', '# Layout', 'Place an item here', ...RULES, ...TAIL,
      ])
   })

   it('gives a block in a grid cell the cell\'s alignment and Select > Grid row, moving within its cell', () => {
      const { entries } = menu('cellText', { hasFields: true })
      expect(lines(entries)).toEqual([
         'title Paragraph', 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Grid cell', '[Alignment: left]',
         '---', '# Template', 'Fill-in slot',
         ...RULES,
         '---', 'Select >', 'Show in Structure', '---', 'Delete',
      ])
      expect(lines(submenu(entries, 'select'))).toEqual(['Grid row'])
      expect(item(submenu(entries, 'insertBelow'), 'Page break')).toMatchObject({ disabled: true, hint: 'Between top-level blocks only', title: 'Between top-level blocks only' })
   })

   it('gives a flow image Replace, its alignment and Place an item here', () => {
      expect(lines(menu('photo').entries)).toEqual([
         'title Image', 'Edit in window', 'Replace...', ...VERBS, '---', '# Layout', '[Alignment: center]', 'Place an item here', ...TAIL,
      ])
   })

   it('gives a placed item Rename, its layer and position, and no Move or Insert', () => {
      expect(lines(menu('sticker', { hasFields: true }).entries)).toEqual([
         'title Placed item', 'Edit in window', 'Rename', 'Duplicate',
         '---', '# Layout', '[Layer: foreground]', 'Stay on page', 'Move with text [x]',
         ...RULES, ...TAIL,
      ])
   })

   it('gives what a placed item holds the block\'s menu, the page break refused and Select > the item by its name', () => {
      const { entries } = menu('stickerText')
      expect(lines(entries)).toEqual([
         'title Paragraph', 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Template', 'Fill-in slot',
         '---', 'Select >', 'Show in Structure', '---', 'Delete',
      ])
      expect(lines(submenu(entries, 'select'))).toEqual(['Placed item: New in 2026'])
      expect(item(submenu(entries, 'insertAbove'), 'Page break').hint).toBe('Between top-level blocks only')
   })

   it('gives a page item in template mode its layer, fit, the three locks and Done', () => {
      const { entries } = menu('logo', { mode: 'template', hasFields: true })
      expect(lines(entries)).toEqual([
         'title Page item', 'Edit in window', 'Replace...', 'Duplicate',
         '---', '# Layout', '[Layer: foreground]', expect.stringMatching(/^Fit frame to image/),
         '---', '# Lock', 'Free [x]', 'Position locked', 'Locked',
         '---', '# Page template', 'Done',
         ...RULES, ...TAIL,
      ])
      expect(item(entries, 'Done').shortcut).toBe('Esc')
      expect(item(entries, 'Locked').keepsOpen).toBe(true)
   })

   it('gives the filled page item Replace, Duplicate and Delete refused in the page template, and Edit page template', () => {
      const { entries } = menu('logo', { hasFields: true })
      expect(lines(entries)).toEqual([
         'title Page item', 'Replace...', 'Duplicate (d) In the page template',
         '---', '# Page template', 'Edit page template',
         '---', 'Show in Structure', '---', 'Delete (d) In the page template',
      ])
      expect(item(entries, 'Delete').title).toBe(t.typstTemplateDeleteRefused)
      expect(item(entries, 'Duplicate').title).toBe(t.typstTemplateDeleteRefused)
      const locked = menu('logo', { document: guide({ lock: 'locked' }) }).entries
      expect(item(locked, 'Replace...')).toMatchObject({ disabled: true, hint: 'Locked' })
   })

   it('gives a page number Done in template mode and Edit page template, Delete refused, when filled', () => {
      expect(lines(menu('number', { mode: 'template', hasFields: true }).entries)).toEqual([
         'title Page number', 'Duplicate', '---', '# Page template', 'Done', ...TAIL,
      ])
      expect(lines(menu('number', { hasFields: true }).entries)).toEqual([
         'title Page number', '# Page template', 'Edit page template', '---', 'Show in Structure', '---', 'Delete (d) In the page template',
      ])
   })

   it('gives a page break its verbs only', () => {
      expect(lines(menu('brk', { hasFields: true }).entries)).toEqual(['title Page break', ...VERBS, ...TAIL])
   })

   it('gives a Repeat its verbs, its own Data waiting for its entries', () => {
      expect(lines(menu('cards', { hasFields: true }).entries)).toEqual([
         'title Repeat', 'Duplicate', 'Move up', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Layout', 'Place an item here', ...TAIL,
      ])
   })

   it('gives a quarantined raw block Edit source', () => {
      expect(lines(menu('raw').entries)).toEqual([
         'title Raw Typst', 'Edit source', ...VERBS, '---', '# Layout', 'Place an item here', ...TAIL,
      ])
   })

   it('gives a table Edit lines under Rows and columns', () => {
      expect(lines(menu('table').entries)).toEqual([
         'title Table', 'Edit in window', ...VERBS, '---', '# Rows and columns', 'Edit lines', '---', '# Layout', 'Place an item here', ...TAIL,
      ])
   })

   it('refuses a slot and a page break inside a Repeat, and selects the Repeat by its array', () => {
      const { entries } = menu('cardText', { hasFields: true })
      expect(lines(entries)).toEqual([
         'title Paragraph', 'Edit in window', 'Duplicate', 'Move up (d)', 'Move down (d)', 'Insert above >', 'Insert below >',
         '---', '# Template', 'Fill-in slot (d) Inside a Repeat',
         ...RULES,
         '---', 'Select >', 'Show in Structure', '---', 'Delete',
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
      expect(lines(entries).slice(0, 8)).toEqual([
         'title Paragraphe', 'Modifier dans une fenêtre', 'Dupliquer', 'Monter (d)', 'Descendre (d)', 'Insérer au-dessus >', 'Insérer en dessous >', '---',
      ])
      expect(item(submenu(entries, 'insertBelow'), 'Saut de page').hint).toBe('Seulement entre blocs de premier niveau')
      expect(lines(submenu(entries, 'select'))).toEqual(['Rangée de grille'])
   })
})

describe('the Insert submenus', () => {
   it('offer the frequent kinds, then All blocks..., in the flow', () => {
      expect(lines(submenu(menu('para').entries, 'insertBelow'))).toEqual([
         'Paragraph', 'Heading', 'List', 'Table', 'Image', 'Callout', 'Grid row', 'Placed item', 'Page break', '---', 'All blocks...',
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
      expect(lines(arrays)).toEqual(['items'])
      expect(item(arrays, 'items')).toMatchObject({ hint: '2 items', checked: false })
   })

   it('checks the array a repeating row repeats over and ends with Stop repeating', () => {
      expect(lines(submenu(gutter(0).entries, 'repeat'))).toEqual(['items [x]', '---', 'Stop repeating'])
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

   it('leaves Repeat out with no array to repeat over, and disables Delete on a table\'s last row', () => {
      const document = flowDocument([leaf('items-table', 'table', { richHeaders: [[{ text: 'A' }]], richRows: [[[{ text: 'a' }]]] })])
      expect(lines(gutter(0, document).entries)).toEqual(['# Row 1', 'Insert row above', 'Insert row below', 'Delete this row (d)', '---', ...ROW_RULES])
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
