// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../../contexts/FieldChipContext'
import { LangProvider } from '../../contexts/LangContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { RuleBuilderContext, type RuleBuilder } from '../../contexts/ruleBuilder'
import { TypstBlockPanel } from '.'
import { translations, type Lang } from '../../lib/i18n'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { clearRowBinding } from '../../lib/typst/model/bindingOperations'
import { clearPropertyBinding, setPropertyBinding } from '../../lib/typst/model/propertyBindings'
import { TYPST_STRUCTURE_UNDO_KIND, typstBindingUndoKind, typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { buildColorsDocument, CALLOUT_ID, ACCENT_TABLE_ID, PAPER_ROW_ID, SWATCH_ID, SWATCH_FILL } from '../../lib/typst/pressGate/colorsDocument'
import { buildImagesDocument, LOGO_FRAME_ID, LOGO_ID, PHOTO_ID, POSTER_ID } from '../../lib/typst/pressGate/imagesDocument'
import { buildTextColorsDocument, JOB_TABLE_ID } from '../../lib/typst/pressGate/textColorsDocument'
import type { BindingTarget } from '../../lib/typst/model/propertyBindings'
import type { BlockNode, GridNode, OperationResult, PlacedNode, TypstDocument } from '../../lib/typst/model/types'

// The Block panel's fields that can read the data: the database button ending the label row, the picker it opens
// (only fields of the property's type, the item's own first), the chip with this copy's value and the unbind cross,
// the fallback kept editable beneath, and one undo step each way that leaves the stored value as it was.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en

let container: HTMLDivElement
let root: Root
let commits: string[]
const scene: { document: TypstDocument; selectedId: string | null; selectedCopy: readonly number[] | null; bindRequest: BindingTarget | null } = {
   document: buildColorsDocument(), selectedId: null, selectedCopy: null, bindRequest: null,
}

function nodeOf<Kind extends BlockNode | PlacedNode | GridNode>(id: string): Kind {
   return findNode(scene.document, id)?.node as Kind
}

/** The colors sheet with every binding of the given nodes cleared. */
function unbound(document: TypstDocument, targets: BindingTarget[]): TypstDocument {
   return targets.reduce((current, target) => clearPropertyBinding(current, target).document, document)
}

function applyCommit(undoKind: string, operation: (current: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.touched.length === 0) return []
   commits.push(undoKind)
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness() {
   const [document, setDocument] = useState(scene.document)
   const [bindRequest, requestBind] = useState<BindingTarget | null>(scene.bindRequest)
   const [selectedId, select] = useState<string | null>(scene.selectedId)
   const editing = {
      document,
      commit: (undoKind: string, operation: (current: TypstDocument) => OperationResult) => applyCommit(undoKind, operation, setDocument),
      selectedId,
      selectedCopy: scene.selectedCopy,
      templateMode: null,
      positionNote: null,
      overlappingItem: null,
      deleteRefused: null,
      nameFocus: null,
      focusName: () => {},
      contentFocus: null,
      focusContent: () => {},
      bindRequest,
      requestBind,
      selectedGuide: null,
      selectGuide: () => {},
      guideFieldFocus: null,
      focusGuideField: () => {},
      openEditor: () => {},
      select,
      reveal: select,
      requestPosition: () => {},
      noteDeleteRefused: () => {},
   } as unknown as TypstEditing
   return createElement(RuleBuilderContext.Provider, { value: { request: null, visibilityPicker: null, focusedCell: null } as unknown as RuleBuilder, children:
      createElement(TypstEditingProvider, { value: editing, children: createElement(FieldChipProvider, { children: createElement(TypstBlockPanel) }) }) })
}

function show(document: TypstDocument, selectedId: string, selectedCopy: readonly number[] | null = null, lang: Lang = 'en', bindRequest: BindingTarget | null = null): void {
   scene.document = document
   scene.selectedId = selectedId
   scene.selectedCopy = selectedCopy
   scene.bindRequest = bindRequest
   act(() => root.render(createElement('div')))
   act(() => root.render(createElement(LangProvider, { lang, setLang: () => {}, children: createElement(ToastProvider, { children: createElement(Harness) }) })))
}

function dataButton(label: string): HTMLButtonElement {
   const found = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-field-data]')).find(button => button.getAttribute('aria-label')?.startsWith(`${label}: `))
   if (found === undefined) throw new Error(`no database button on ${label}`)
   return found
}

function click(element: Element | null | undefined): void {
   if (element === null || element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function picker(): HTMLElement | null {
   return document.body.querySelector<HTMLElement>('[role="listbox"]')
}

/** The picker's text in order: section headers in capitals as written, and each row's path. */
function pickerLines(): string[] {
   const open = picker()
   if (open === null) throw new Error('no picker')
   const lines: string[] = []
   for (const child of Array.from(open.children)) {
      if (child.tagName === 'LABEL' || child.classList.contains('h-px')) continue
      if (child.tagName === 'BUTTON') lines.push(child.querySelector('span.font-mono')?.textContent ?? child.textContent ?? '')
      else if (child.textContent !== '') lines.push(`# ${child.textContent}`)
   }
   return lines
}

function pickerRow(path: string): HTMLButtonElement {
   const row = Array.from(picker()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(button => button.querySelector('span.font-mono')?.textContent === path)
   if (row === undefined) throw new Error(`no picker row ${path}`)
   return row
}

function fieldOf(property: string): HTMLElement {
   const field = container.querySelector<HTMLElement>(`[data-bindable="${property}"]`)
   if (field === null) throw new Error(`no ${property} field`)
   return field
}

function chipText(property: string): string | null {
   return fieldOf(property).querySelector('[data-bound-chip]')?.textContent ?? null
}

function valueLine(property: string): string | null {
   return fieldOf(property).querySelector('[data-bound-value]')?.textContent ?? null
}

function warningLine(property: string): string | null {
   return fieldOf(property).querySelector('[data-bound-unusable]')?.textContent ?? null
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the database button of a property', () => {
   const swatchFill: BindingTarget = { nodeId: SWATCH_ID, property: 'fill' }

   it('ends the label row of the frame fill and border, faint until bound and filled once bound', () => {
      show(unbound(buildColorsDocument(), [swatchFill]), SWATCH_ID, [0])
      expect(dataButton('Fill').getAttribute('aria-pressed')).toBe('false')
      expect(dataButton('Fill').title).toBe(en.typstColorFromData)
      expect(dataButton('Border').getAttribute('aria-pressed')).toBe('true')
      expect(chipText('strokeColor')).toBe('brand')
      expect(container.querySelector('[data-bindable="fill"] [data-bound-row]')).toBeNull()
   })

   it('opens a picker of Color fields only, the item\'s own first, then the document\'s', () => {
      show(unbound(buildColorsDocument(), [swatchFill]), SWATCH_ID, [0])
      click(dataButton('Fill'))
      expect(pickerLines()).toEqual([
         `# ${en.typstPickerThisItem}`, 'brand', 'tint', `# ${en.typstFieldPickerFields}`, 'sheet.accent', en.typstNewColorField, `# ${en.typstPickerColorOnly}`,
      ])
      // The value of the copy picked sits beside each row.
      expect(pickerRow('tint').textContent).toContain('#2f6b4f1f')
   })

   it('shows "This row" in a repeated grid row, and only Image fields for an image', () => {
      const papers = buildColorsDocument()
      show(papers, 'paper-name-text', [0])
      click(dataButton(en.typstCellFill))
      expect(pickerLines()[0]).toBe(`# ${en.typstFieldPickerThisRow}`)
      expect(pickerLines().slice(1, 2)).toEqual(['color'])
      act(() => root.render(createElement('div')))
      show(buildImagesDocument(), LOGO_FRAME_ID, [0])
      click(dataButton(en.typstTemplateImage))
      expect(pickerLines()).toEqual([
         `# ${en.typstPickerThisItem}`, 'logo', `# ${en.typstFieldPickerFields}`, 'fair.poster', en.typstNewImageField, `# ${en.typstPickerImageOnly}`,
      ])
   })

   it('closes on a second press of its button, on a press outside, and on Escape, changing nothing', () => {
      show(unbound(buildColorsDocument(), [swatchFill]), SWATCH_ID, [0])
      const press = (target: Element): void => { act(() => { target.dispatchEvent(new Event('pointerdown', { bubbles: true })) }) }
      click(dataButton('Fill'))
      expect(picker()).not.toBeNull()
      press(dataButton('Fill'))
      click(dataButton('Fill'))
      expect(picker()).toBeNull()
      click(dataButton('Fill'))
      press(document.body)
      expect(picker()).toBeNull()
      click(dataButton('Fill'))
      const search = picker()?.querySelector('input')
      act(() => { search?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
      expect(picker()).toBeNull()
      expect(commits).toEqual([])
   })

   it('binds as one undo step and keeps the stored value, unbinds as one more and gives it back as it was', () => {
      show(unbound(buildColorsDocument(), [swatchFill]), SWATCH_ID, [0])
      click(dataButton('Fill'))
      click(pickerRow('tint'))
      expect(commits).toEqual([typstBindingUndoKind(SWATCH_ID, 'fill')])
      expect(nodeOf<PlacedNode>(SWATCH_ID).from).toEqual({ fill: 'brands[].tint', strokeColor: 'brands[].brand' })
      expect(nodeOf<PlacedNode>(SWATCH_ID).frame?.fill).toBe(SWATCH_FILL)
      expect(picker()).toBeNull()
      expect(chipText('fill')).toBe('tint')
      click(fieldOf('fill').querySelector('[data-bound-clear]'))
      expect(commits).toEqual([typstBindingUndoKind(SWATCH_ID, 'fill'), typstBindingUndoKind(SWATCH_ID, 'fill')])
      expect(nodeOf<PlacedNode>(SWATCH_ID).from).toEqual({ strokeColor: 'brands[].brand' })
      expect(nodeOf<PlacedNode>(SWATCH_ID).frame?.fill).toBe(SWATCH_FILL)
      expect(chipText('fill')).toBeNull()
   })

   it('reads this copy\'s value on its own line, following the copy picked', () => {
      show(buildColorsDocument(), SWATCH_ID, [0])
      expect(valueLine('fill')).toBe('This copy: #2f6b4f1f')
      show(buildColorsDocument(), SWATCH_ID, [1])
      expect(valueLine('fill')).toBe('This copy: abc')
      // Reliure Ferrand has no tint at all.
      show(buildColorsDocument(), SWATCH_ID, [2])
      expect(valueLine('fill')).toBe(`This copy: ${en.typstNoValue}`)
      // "red" is there and is no hex color: it is quoted.
      expect(valueLine('strokeColor')).toBeNull()
      expect(warningLine('strokeColor')).toBe('"red" is not a hex color. The fallback prints.')
      show(buildColorsDocument(), SWATCH_ID, [0], 'fr')
      expect(valueLine('fill')).toBe('Cette copie : #2f6b4f1f')
   })

   it('says "In this sample" for a field outside every repeat', () => {
      show(buildColorsDocument(), ACCENT_TABLE_ID)
      expect(chipText('lineColor')).toBe('sheet.accent')
      expect(valueLine('lineColor')).toBe('In this sample: #1c71d8')
      expect(fieldOf('lineColor').textContent).toContain(en.typstLineColorOwn)
   })

   it('keeps the stored value editable under Fallback color, with its help line', () => {
      show(buildColorsDocument(), SWATCH_ID, [0])
      const fallback = fieldOf('fill').querySelector('[data-fallback]')
      expect(fallback?.textContent).toContain(en.typstFallbackColor)
      const swatch = fallback?.querySelector<HTMLButtonElement>('button[data-color-swatch-trigger]')
      expect(swatch).not.toBeNull()
      expect(swatch?.disabled).toBe(false)
      expect(fallback?.textContent).toContain(SWATCH_FILL)
      expect(fieldOf('fill').textContent).toContain(en.typstFallbackColorHelp.replace('{field}', 'brands[].tint'))
   })

   it('flags a binding that cannot read, and still prints the fallback', () => {
      const broken = buildColorsDocument()
      const retyped: TypstDocument = { ...broken, press: { ...broken.press!, fields: broken.press!.fields.map(field => (field.key === 'sheet' ? { ...field, fields: [{ key: 'title', type: 'string' as const }, { key: 'accent', type: 'string' as const }] } : field)) } }
      show(retyped, ACCENT_TABLE_ID)
      expect(fieldOf('lineColor').querySelector('[data-bound-problem]')?.textContent).toBe('sheet.accent is not a Color field any more. The fallback prints.')
   })

   it('makes a new Color field and binds it in the same step', () => {
      show(unbound(buildColorsDocument(), [swatchFill]), SWATCH_ID, [0])
      click(dataButton('Fill'))
      click(picker()?.querySelector('[data-new-field]'))
      expect(commits).toEqual([TYPST_STRUCTURE_UNDO_KIND])
      const brands = scene.document.press?.fields.find(field => field.key === 'brands')
      expect(brands?.fields?.map(field => field.key)).toEqual(['name', 'brand', 'tint', 'color'])
      expect(nodeOf<PlacedNode>(SWATCH_ID).from?.fill).toBe('brands[].color')
      expect(chipText('fill')).toBe('color')
   })

   it('opens the picker asked for by a menu once the field shows', async () => {
      show(unbound(buildColorsDocument(), [swatchFill]), SWATCH_ID, [0], 'en', swatchFill)
      expect(picker()).toBeNull()
      await act(async () => { await new Promise<void>(resolve => requestAnimationFrame(() => resolve())) })
      expect(picker()).not.toBeNull()
      expect(pickerLines()[0]).toBe(`# ${en.typstPickerThisItem}`)
   })
})

describe('the image of a flow image and of an image frame', () => {
   it('binds a flow image: the chip, this copy\'s file, and the picture kept as the fallback', () => {
      show(buildImagesDocument(), PHOTO_ID, [0])
      expect(chipText('image')).toBe('photos')
      expect(valueLine('image')).toContain('This copy: samples/')
      expect(fieldOf('image').textContent).toContain(en.typstFallbackImage)
      expect(fieldOf('image').textContent).toContain(en.typstTemplateReplace)
      // The flow image says where its height comes from, in Layout.
      expect(container.textContent).toContain(en.typstFlowImageHint)
   })

   it('names the empty fallback and offers to choose one when the image has none of its own', () => {
      // The poster holds no picture of its own.
      show(buildImagesDocument(), POSTER_ID)
      expect(valueLine('image')).toContain('In this sample: samples/')
      expect(fieldOf('image').textContent).toContain(en.typstNoFallbackImage.replace('{field}', 'fair.poster'))
      expect(fieldOf('image').textContent).toContain(en.typstChooseFallback)
    })

   it('binds an image frame through the image it holds, the frame being the selection', () => {
      const frame = findNode(buildImagesDocument(), LOGO_FRAME_ID)?.node as PlacedNode
      expect((frame.body[0] as BlockNode).id).toBe(LOGO_ID)
      show(unbound(buildImagesDocument(), [{ nodeId: LOGO_ID, property: 'image' }]), LOGO_FRAME_ID, [0])
      click(dataButton(en.typstTemplateImage))
      click(pickerRow('logo'))
      expect(commits).toEqual([typstBindingUndoKind(LOGO_ID, 'image')])
      expect((findNode(scene.document, LOGO_ID)?.node as BlockNode).from).toEqual({ image: 'exhibitors[].logo' })
      expect(chipText('image')).toBe('logo')
    })

   it('tells that Fit frame to image uses the fallback while the image is bound', () => {
      show(buildImagesDocument(), LOGO_FRAME_ID, [0])
      const fit = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent === en.typstImageFitFrame)
      expect(fit?.title).toBe(en.typstFitUsesFallback)
   })
})

describe('a text color from the data', () => {
   const colors = (sample: 'colors' | 'unusable' = 'colors'): TypstDocument => buildTextColorsDocument(sample)
   const own: BindingTarget = { nodeId: 'own', property: 'color' }
   const row: BindingTarget = { nodeId: JOB_TABLE_ID, row: 0, property: 'color' }
   const swatch = (): string | undefined => fieldOf('color').querySelector<HTMLElement>('[data-bound-value] [data-bound-swatch]')?.style.background

   it('is offered on a text block once the document has fields, a pick and a clear being one step each', () => {
      show({ ...unbound(colors(), [own]), press: undefined }, 'own')
      expect(container.querySelector('[data-bindable="color"]')).toBeNull()
      expect(container.querySelector('[data-style-field="color"]')).not.toBeNull()
      show(unbound(colors(), [own]), 'own')
      click(dataButton(en.typstTextColor))
      expect(pickerLines()).toEqual([`# ${en.typstFieldPickerFields}`, 'sheet.accent', 'sheet.ink', en.typstNewColorField, `# ${en.typstPickerColorOnly}`])
      click(pickerRow('sheet.ink'))
      expect(commits).toEqual([typstBindingUndoKind('own', 'color')])
      expect([nodeOf<BlockNode>('own').from, nodeOf<BlockNode>('own').color]).toEqual([{ color: 'sheet.ink' }, '#445566'])
      expect(valueLine('color')).toBe('In this sample: #1c71d8')
      expect(swatch()).toBe('rgb(28, 113, 216)')
      click(fieldOf('color').querySelector('[data-bound-clear]'))
      expect(commits).toHaveLength(2)
      expect([nodeOf<BlockNode>('own').from, nodeOf<BlockNode>('own').color]).toEqual([undefined, '#445566'])
   })

   it('keeps the block\'s own color under it as the fallback, its reset beside the fallback', () => {
      show(colors(), 'own')
      const fallback = fieldOf('color').querySelector<HTMLElement>('[data-fallback]')
      expect(fallback?.textContent).toContain(en.typstFallbackColor)
      expect(fallback?.textContent).toContain('#445566')
      expect(container.querySelectorAll('[data-style-field="color"] [data-field-reset]')).toHaveLength(1)
      click(fallback?.querySelector('[data-field-reset]'))
      expect([nodeOf<BlockNode>('own').from, nodeOf<BlockNode>('own').color]).toEqual([{ color: 'sheet.ink' }, undefined])
      // Read from the data, the color is the block's own whatever its fallback.
      show(colors(), 'title')
      expect(chipText('color')).toBe('sheet.ink')
      expect(container.querySelector('[data-style-field="color"]')?.textContent).toContain(en.typstTextColorOwn)
   })

   it('reads the copy picked', () => {
      show(colors(), 'job-name', [0])
      expect(valueLine('color')).toBe('This copy: #1f5f4f')
      show(colors(), 'job-name', [2])
      expect(warningLine('color')).toBe('"red" is not a hex color. The fallback prints.')
      // The last job has no color at all.
      show(colors(), 'job-name', [3])
      expect([valueLine('color'), warningLine('color')]).toEqual([`This copy: ${en.typstNoValue}`, null])
   })

   it('quotes a value it cannot use as text, cut short, and marks its section', () => {
      show(colors('unusable'), 'own')
      expect(warningLine('color')).toBe('"#panic("read")" is not a hex color. The fallback prints.')
      expect(container.querySelectorAll('[data-section-warning]')).toHaveLength(1)
      expect(container.querySelector('[data-bound-unusable] *:not(svg, path, span, line, circle)')).toBeNull()
      show(colors('unusable'), 'own', null, 'fr')
      expect(warningLine('color')).toBe('"#panic("read")" n\'est pas une couleur hexadécimale. Le repli s\'imprime.')
      const long = colors()
      const json = JSON.stringify({ sheet: { ink: 'x'.repeat(500) } })
      show({ ...long, press: { ...long.press!, samples: [{ id: 'long', name: 'Long', json }], activeSample: 'long' } }, 'own')
      expect(warningLine('color')).toBe(`"${'x'.repeat(40)}..." is not a hex color. The fallback prints.`)
   })

   it('names the color a style rule prints over it, while the rule holds', () => {
      const note = (property: string): string | null => fieldOf(property).querySelector('[data-bound-note]')?.textContent ?? null
      show(colors(), 'ruled')
      expect(note('color')).toBe('A style rule prints #e65100 in this sample.')
      show(colors(), 'own')
      expect(note('color')).toBeNull()
      show(colors(), JOB_TABLE_ID, [1])
      expect(note('color')).toBe('A style rule prints #00695c in this sample.')
      show(colors(), JOB_TABLE_ID, [0])
      expect(note('color')).toBeNull()
   })

   it('is set per repeated row of a table, over the rows\' own text color', () => {
      show(unbound(colors(), [row]), JOB_TABLE_ID)
      click(dataButton(en.typstRowTextColor))
      expect(pickerLines().slice(0, 2)).toEqual([`# ${en.typstFieldPickerThisRow}`, 'color'])
      click(pickerRow('color'))
      expect(commits).toEqual([typstBindingUndoKind(JOB_TABLE_ID, 'color', 0)])
      expect(nodeOf<BlockNode>(JOB_TABLE_ID).rowBindings?.[0].from).toEqual({ color: 'jobs[].color' })
      expect(nodeOf<BlockNode>(JOB_TABLE_ID).from).toBeUndefined()
      expect(valueLine('color')).toBe('In this sample: #1f5f4f')
      expect(chipText('color')).toBe('This row . color')
      expect(fieldOf('color').textContent).toContain(en.typstRowTextColorHelp)
      click(fieldOf('color').querySelector('[data-fallback] [data-field-reset]'))
      expect(nodeOf<BlockNode>(JOB_TABLE_ID).rowBindings?.[0]).not.toHaveProperty('color')
      expect(nodeOf<BlockNode>(JOB_TABLE_ID).rowBindings?.[0].from).toEqual({ color: 'jobs[].color' })
      expect(commits.slice(1)).toEqual([typstPropertyUndoKind(JOB_TABLE_ID, 'rowColor')])
   })

   it('says so under a repeated table\'s Repeats only', () => {
      show(clearRowBinding(colors(), JOB_TABLE_ID, 0).document, JOB_TABLE_ID)
      expect(container.textContent).not.toContain(en.typstRowTextColor)
   })

   it.each([
      ['a cell fill', 'paper-name-text', 'fill'], ['a table line', ACCENT_TABLE_ID, 'lineColor'], ['a callout', CALLOUT_ID, 'calloutColor'], ['a frame', SWATCH_ID, 'strokeColor'],
   ] as const)('quotes the unusable value of %s too', (_name, nodeId, property) => {
      const sheet = setPropertyBinding(buildColorsDocument('no-colors'), { nodeId: PAPER_ROW_ID, cellId: 'paper-name', property: 'fill' }, 'papers[].color').document
      const json = JSON.stringify({ sheet: { accent: 'teal' }, brands: [{ name: 'A', brand: 'teal' }], papers: [{ name: 'B', color: 'teal' }] })
      show({ ...sheet, press: { ...sheet.press!, samples: [{ id: 'words', name: 'Words', json }], activeSample: 'words' } }, nodeId, property === 'lineColor' ? null : [0])
      expect(warningLine(property)).toBe('"teal" is not a hex color. The fallback prints.')
   })
})

describe('the callout\'s color', () => {
   it('shows the four presets and Custom in the Content section, the preset picked being the fallback', () => {
      show(buildColorsDocument(), CALLOUT_ID, [0])
      const presets = Array.from(container.querySelectorAll('[data-callout-preset]')).map(element => element.getAttribute('data-callout-preset'))
      expect(presets).toEqual(['info', 'valid', 'warning', 'danger'])
      expect(chipText('calloutColor')).toBe('brand')
      expect(fieldOf('calloutColor').textContent).toContain(en.typstFallbackColor)
      expect(fieldOf('calloutColor').textContent).toContain(en.typstCalloutPresetFallback.replace('{field}', 'brands[].brand'))
      expect(container.querySelector('[data-callout-preset="warning"]')?.getAttribute('aria-pressed')).toBe('true')
   })

   it('sets a preset as its own undo step, dropping a custom color', () => {
      const withCustom: TypstDocument = {
         ...buildColorsDocument(),
         flow: buildColorsDocument().flow.map(node => (node.kind === 'repeat' ? { ...node, body: node.body.map(child => (child.id === CALLOUT_ID && child.kind === 'block' ? { ...child, calloutColor: '#336699' } : child)) } : node)),
      }
      show(withCustom, CALLOUT_ID, [0])
      expect(container.querySelector('[data-callout-custom]')?.getAttribute('aria-pressed')).toBe('true')
      click(container.querySelector('[data-callout-preset="info"]'))
      expect(commits.length).toBe(1)
      expect(nodeOf<BlockNode>(CALLOUT_ID).style).toBe('info')
      expect(nodeOf<BlockNode>(CALLOUT_ID).calloutColor).toBeUndefined()
    })

   it('binds and unbinds like any other property', () => {
      show(unbound(buildColorsDocument(), [{ nodeId: CALLOUT_ID, property: 'calloutColor' }]), CALLOUT_ID, [0])
      click(dataButton(en.typstCalloutColor))
      expect(pickerLines().slice(0, 5)).toEqual([`# ${en.typstPickerThisItem}`, 'brand', 'tint', `# ${en.typstFieldPickerFields}`, 'sheet.accent'])
      click(pickerRow('brand'))
      expect(nodeOf<BlockNode>(CALLOUT_ID).from).toEqual({ calloutColor: 'brands[].brand' })
      click(fieldOf('calloutColor').querySelector('[data-bound-clear]'))
      expect(nodeOf<BlockNode>(CALLOUT_ID).from).toBeUndefined()
      expect(commits).toEqual([typstBindingUndoKind(CALLOUT_ID, 'calloutColor'), typstBindingUndoKind(CALLOUT_ID, 'calloutColor')])
    })
})

describe('a grid cell\'s fill', () => {
  it('is set and cleared beside Align content, and can read the item of its row', () => {
      show(buildColorsDocument(), 'paper-name-text', [0])
      const fill = fieldOf('fill')
      expect(fill.textContent).toContain(en.typstCellFill)
      expect(chipText('fill')).toBeNull()
      click(dataButton(en.typstCellFill))
      click(pickerRow('color'))
      expect(commits).toEqual([typstBindingUndoKind('paper-row', 'fill', 'paper-name')])
      const grid = nodeOf<GridNode>('paper-row')
      expect(grid.cells.find(cell => cell.id === 'paper-name')?.from).toEqual({ fill: 'papers[].color' })
      expect(grid.cells.find(cell => cell.id === 'paper-name')?.fill).toBe('#fafafa')
      expect(chipText('fill')).toBe('color')
      expect(valueLine('fill')).toBe('This copy: #ffd8a8')
   })
})
