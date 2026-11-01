// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement, createRef, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { FieldChipProvider } from '../contexts/FieldChipContext'
import { LangProvider } from '../contexts/LangContext'
import { RuleBuilderProvider } from '../contexts/RuleBuilderContext'
import { SampleWindowProvider, useSampleWindow, type SampleWindowRequest } from '../contexts/SampleWindowContext'
import { ToastProvider } from '../contexts/ToastContext'
import { TypstEditingProvider, useTypstEditing, type TypstEditing } from '../contexts/TypstEditingContext'
import { TypstShellProvider } from '../contexts/TypstShellContext'
import { useTypstEditingState } from '../hooks/useTypstEditingState'
import { useTypstTemplateCanvas } from '../hooks/useTypstTemplateCanvas'
import { translations } from '../lib/i18n'
import { setActiveSample } from '../lib/typst/model/pressSampleOperations'
import { buildExhibitorDocument, CARDS_ID, EXHIBITOR_SAMPLES, PAPERS_ID } from '../lib/typst/pressGate/exhibitorDocument'
import { repeatChromeByPage, repeatChromeOn, tooTallCopies } from '../lib/typst/press/repeatChrome'
import { TypstRepeatChrome } from '../molecules/TypstRepeatChrome'
import { TypstBlockPanel } from './TypstBlockPanel'
import { TypstStructurePanel } from './TypstStructurePanel'
import type { CanvasZoom } from '../lib/typst/canvasZoom'
import type { ClickRegion } from '../lib/typst/compilePreview'
import type { OperationResult, TypstDocument } from '../lib/typst/model/types'

// A copy taller than a page, end to end from the click map: the exhibitor guide shown with its Long texts sample, whose
// third exhibitor (Reliure Ferrand) has a description far longer than a page. The walk reports that copy's overflow on
// the Repeat's box of the copy (typst_repeat_regions_tests.rs, flags_the_long_card_of_the_long_texts_sample_only); the
// page, told it through the canvas facts as TypstCanvasEditor tells them, rings the copy in amber with the cut at the
// paper's edge, Structure tags the Repeat, and the Block panel's Data section warns with Show it and Edit the sample.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const t = translations.en
const PAGE_HEIGHT_PT = 842
const PAGES = [{ hash: 'one', widthPt: 595, heightPt: PAGE_HEIGHT_PT }, { hash: 'two', widthPt: 595, heightPt: PAGE_HEIGHT_PT }, { hash: 'three', widthPt: 595, heightPt: PAGE_HEIGHT_PT }]

/** The cards as the Long texts sample prints them: 0 and 1 on page one, the long card 2 alone on page two, cut at the
 *  page's body while its ink runs past the paper, 3 to 5 on page three. */
function cardsMap(long: boolean): ClickRegion[] {
   const card = (copy: number, page: number, x: number, y: number, height: number, overflowPt?: number): ClickRegion[] => [
      { id: CARDS_ID, page, x, y, width: 230, height, copy: [copy], ...(overflowPt === undefined ? {} : { overflow: { overflowPt, hiddenLines: 0 } }) },
      { id: 'card-name', page, x: x + 7, y: y + 7, width: 200, height: 14, copy: [copy] },
   ]
   const flow: ClickRegion[] = [
      { id: 'title', page: 0, x: 57, y: 57, width: 481, height: 24 },
      { id: 'exhibitors-heading', page: 0, x: 57, y: 100, width: 481, height: 18 },
   ]
   if (!long) return [...flow, ...[0, 1, 2, 3, 4, 5].flatMap(copy => card(copy, 0, copy % 2 === 0 ? 57 : 300, 130 + Math.floor(copy / 2) * 100, 90))]
   return [
      ...flow,
      ...card(0, 0, 57, 130, 90), ...card(1, 0, 300, 130, 90),
      ...card(2, 1, 57, 57, 722, 1480),
      ...card(3, 2, 57, 57, 90), ...card(4, 2, 300, 57, 90), ...card(5, 2, 57, 160, 90),
   ]
}

let container: HTMLDivElement
let root: Root

interface Stage {
   current:  TypstDocument
   editing:  TypstEditing | null
   samples:  SampleWindowRequest | null
   land:     (clickMap: ClickRegion[]) => void
}
const stage: Stage = { current: buildExhibitorDocument(), editing: null, samples: null, land: () => {} }

/** A view choice saved with the document (the sample shown), outside the history. */
function applyView(operation: (document: TypstDocument) => OperationResult, show: (document: TypstDocument) => void): void {
   stage.current = operation(stage.current).document
   show(stage.current)
}

/** The page as TypstCanvasEditor wires it for this: the facts the panels read, and each page's repeat chrome. */
function Canvas({ clickMap }: { clickMap: ClickRegion[] }) {
   const editing = useTypstEditing()
   const sampleWindow = useSampleWindow()
   const [canvasRef] = useState(() => createRef<HTMLElement>())
   useTypstTemplateCanvas({ canvasRef, drawnDocument: editing.document, pages: PAGES, regions: clickMap, pageMasters: PAGES.map(() => editing.document.masters[0]) })
   useEffect(() => { Object.assign(stage, { editing, samples: sampleWindow.request }) })
   const chrome = repeatChromeByPage(editing.document, clickMap, editing.selectedId, editing.selectedCopy)
   const tooTall = tooTallCopies(editing.document, clickMap)
   return createElement('div', null, PAGES.map((page, index) => createElement('div', { key: page.hash, 'data-test-page': index },
      createElement(TypstRepeatChrome, {
         page:          index,
         scale:         1,
         pageHeightPt:  page.heightPt,
         contentArea:   { x: 57, y: 57, width: 481, height: 728 },
         clickMap,
         chrome:        repeatChromeOn(chrome, index),
         noCopy:        new Map(),
         tagOf:         () => '',
         pulse:         null,
         tooTall,
         onSelect:      () => {},
         onChooseArray: () => {},
      }))))
}

function Harness({ clickMap }: { clickMap: ClickRegion[] }) {
   const [document, setDocument] = useState(stage.current)
   const [drawn, setDrawn] = useState(clickMap)
   const state = useTypstEditingState('tab', document)
   const editing: TypstEditing = {
      ...state,
      document,
      commit: () => [],
      applyView: operation => applyView(operation, setDocument),
      highlightDataFields: true,
      zoom: { kind: 'fitWidth' } as CanvasZoom,
      setZoom: () => {},
      showRulers: false,
      setShowRulers: () => {},
      showGuides: false,
      setShowGuides: () => {},
   }
   useEffect(() => { stage.land = setDrawn }, [])
   const surfaces = createElement('div', null,
      createElement(Canvas, { clickMap: drawn }),
      createElement('div', { 'data-test-block-panel': '' }, createElement(TypstBlockPanel)),
      createElement('div', { 'data-test-structure': '' }, createElement(TypstStructurePanel)))
   return createElement(TypstEditingProvider, { value: editing, children: createElement(RuleBuilderProvider, { children:
      createElement(FieldChipProvider, { children: createElement(SampleWindowProvider, { children: surfaces }) }) }) })
}

function render(document: TypstDocument, clickMap: ClickRegion[]): void {
   stage.current = document
   act(() => root.render(createElement(LangProvider, { lang: 'en', setLang: () => {}, children: createElement(ToastProvider, { children:
      createElement(TypstShellProvider, { revealPanel: () => {}, children: createElement(Harness, { clickMap }) }) }) })))
}

function editing(): TypstEditing {
   if (stage.editing === null) throw new Error('no editing seam')
   return stage.editing
}

function find(selector: string, scope: ParentNode = document.body): HTMLElement {
   const element = scope.querySelector<HTMLElement>(selector)
   if (element === null) throw new Error(`no ${selector}`)
   return element
}

function buttonIn(scope: HTMLElement, label: string): HTMLButtonElement {
   const found = Array.from(scope.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent === label)
   if (found === undefined) throw new Error(`no ${label} button`)
   return found
}

function dataSection(): HTMLElement {
   return find('[data-test-block-panel] [data-panel-section="data"]')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   Object.assign(globalThis, { CSS: { escape: (value: string) => value } })
   localStorage.clear()
   stage.editing = null
   stage.samples = null
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

// #########
// # TESTS #
// #########

describe('a copy taller than a page', () => {
   const long = (): TypstDocument => buildExhibitorDocument({ activeSample: EXHIBITOR_SAMPLES.long })

   it('flags exactly Reliure Ferrand\'s copy of the Long texts sample', () => {
      const document = long()
      expect(tooTallCopies(document, cardsMap(true)).map(entry => [entry.holderId, entry.copy, entry.page])).toEqual([[CARDS_ID, [2], 1]])
      expect(tooTallCopies(document, cardsMap(false))).toEqual([])
   })

   it('is ringed in amber down to the paper\'s edge, the cut hatched there, on its own page, selected or not', () => {
      render(long(), cardsMap(true))
      expect(document.querySelectorAll('[data-too-tall]')).toHaveLength(1)
      const page = find('[data-test-page="1"]')
      const ring = find('[data-too-tall="2"]', page)
      expect([ring.style.top, ring.style.height]).toEqual(['57px', `${PAGE_HEIGHT_PT - 57}px`])
      const band = find('.repeat-cut-band', page)
      expect(Number.parseFloat(band.style.top) + Number.parseFloat(band.style.height)).toBeCloseTo(PAGE_HEIGHT_PT)
      expect(find('.repeat-cut-tag', page).textContent).toBe(t.typstTooTallCue)
   })

   it('tags the Repeat in Structure and warns in its Data section, with Show it and Edit the sample', () => {
      render(long(), cardsMap(true))
      const tag = find(`[data-test-structure] [data-structure-row="${CARDS_ID}"] [data-structure-tag]`)
      expect([tag.textContent, tag.getAttribute('data-structure-tag')]).toEqual([t.typstTooTallTag, 'warning'])

      act(() => editing().select(CARDS_ID))
      const note = find('[data-too-tall-note]', dataSection())
      expect(note.textContent).toBe(t.typstTooTallNote.replace('{name}', 'Reliure Ferrand'))

      act(() => buttonIn(dataSection(), t.typstShowIt).click())
      expect(editing().selectedId).toBe(CARDS_ID)
      expect(editing().revealRequest).toMatchObject({ nodeId: CARDS_ID, copy: [2] })

      act(() => buttonIn(dataSection(), t.typstEditTheSample).click())
      expect(stage.samples).toMatchObject({ sampleId: EXHIBITOR_SAMPLES.long, focus: ['exhibitors', 2] })
   })

   it('marks the Data section while it is collapsed', () => {
      render(long(), cardsMap(true))
      act(() => editing().select(CARDS_ID))
      expect(dataSection().querySelector('[data-section-warning]')).toBeNull()
      act(() => find('button[aria-expanded]', dataSection()).click())
      expect(dataSection().querySelector('[data-section-warning]')?.getAttribute('title')).toBe(t.typstSectionWarning)
   })

   it('warns about a row of a repeated grid row kept on one page in the row\'s own words', () => {
      const papers: ClickRegion[] = [
         { id: PAPERS_ID, page: 1, x: 57, y: 57, width: 481, height: 728 },
         { id: PAPERS_ID, page: 1, x: 57, y: 57, width: 481, height: 728, copy: [2], overflow: { overflowPt: 900, hiddenLines: 40 } },
      ]
      render(buildExhibitorDocument(), [...cardsMap(false), ...papers])
      expect(find('[data-test-page="1"] [data-too-tall="2"]')).not.toBeNull()
      const tag = find(`[data-test-structure] [data-structure-row="${PAPERS_ID}"] [data-structure-tag]`)
      expect(tag.textContent).toBe(t.typstTooTallTag)
      act(() => editing().select(PAPERS_ID))
      expect(find('[data-too-tall-note]', dataSection()).textContent).toBe(t.typstTooTallRowNote.replace('{name}', 'Tintoretto Gesso'))
      act(() => find('button[aria-expanded]', dataSection()).click())
      expect(dataSection().querySelector('[data-section-warning]')).not.toBeNull()
   })

   it('says nothing once the page of a sample whose copies fit lands', () => {
      render(long(), cardsMap(true))
      act(() => editing().select(CARDS_ID))
      act(() => editing().applyView(document => setActiveSample(document, EXHIBITOR_SAMPLES.spring)))
      // Until that page lands, the page shown still says so.
      expect(dataSection().querySelector('[data-too-tall-note]')).not.toBeNull()
      act(() => stage.land(cardsMap(false)))
      expect(document.querySelector('[data-too-tall]')).toBeNull()
      expect(dataSection().querySelector('[data-too-tall-note]')).toBeNull()
      expect(find(`[data-structure-row="${CARDS_ID}"] [data-structure-tag]`).textContent).toBe('6')
   })
})
