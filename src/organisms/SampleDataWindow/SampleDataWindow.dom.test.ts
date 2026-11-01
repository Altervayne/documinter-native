// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { SampleWindowProvider, useSampleWindow } from '../../contexts/SampleWindowContext'
import { ToastProvider } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { translations, type Lang } from '../../lib/i18n'
import { IMAGE_KEYS, IMAGE_PATHS, LOGO_PNG } from '../../lib/typst/pressGate/imagesDocument'
import { SAMPLE_CELLS_SAMPLE_ID, buildSampleCellsDocument } from '../../lib/typst/pressGate/sampleCellsDocument'
import { SampleDataWindow } from '.'
import type { OperationResult, TypstDocument } from '../../lib/typst/model/types'

// The Sample data window's Color and Image cells over a stand-in editing seam that applies every commit: a swatch
// pick, a typed hex, a picked image, a typed path, an import for an unknown path, and the problems each leaves.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

// The file read is the browser's: a file named for a logo comes back as the 4 x 2 logo.
vi.mock('../../lib/typst/sampleImageFiles', async importOriginal => ({
   ...await importOriginal<typeof import('../../lib/typst/sampleImageFiles')>(),
   prepareSampleImage: async (file: File) => ({
      name: file.name, extension: 'png', asset: IMAGE_KEYS.logoPng, record: { src: LOGO_PNG, widthPx: 4, heightPx: 2 },
   }),
}))

const en = translations.en
const SAMPLE_ID = SAMPLE_CELLS_SAMPLE_ID

let container: HTMLDivElement
let root: Root
let commits: { kind: string; coalesce: boolean | undefined }[]
let requested: (string | null)[]
// The document as the last commit left it, which every commit builds on.
const scene: { document: TypstDocument } = { document: buildSampleCellsDocument() }

const sheet = buildSampleCellsDocument

function sampleData(): { fair: Record<string, string>; exhibitors: Record<string, string>[] } {
   return JSON.parse(scene.document.press!.samples[0].json)
}

function applyCommit(kind: string, operation: (value: TypstDocument) => OperationResult, options: { coalesce?: boolean } | undefined, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.document === scene.document) return []
   commits.push({ kind, coalesce: options?.coalesce })
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness({ initial, problemsOpen, fromOutside }: { initial: TypstDocument; problemsOpen: boolean; fromOutside: boolean }) {
   const [document, setDocument] = useState(initial)
   const [sampleRequest, setSampleRequest] = useState<string | null>(fromOutside ? SAMPLE_ID : null)
   const editing = {
      document,
      commit: (kind: string, operation: (value: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) => applyCommit(kind, operation, options, setDocument),
      applyView: () => {},
      sampleRequest,
      requestSample: (id: string | null) => { requested.push(id); setSampleRequest(id) },
   } as unknown as TypstEditing
   // A request from outside the workspace opens the window on its own; otherwise the opener does.
   return createElement(TypstEditingProvider, { value: editing, children: createElement(SampleWindowProvider, { children: fromOutside ? createElement(SampleDataWindow) : createElement(Opener, { problemsOpen }) }) })
}

function Opener({ problemsOpen }: { problemsOpen: boolean }) {
   const control = useSampleWindow()
   const { open } = control
   const opened = useRef(false)
   useEffect(() => {
      if (opened.current) return
      opened.current = true
      open(SAMPLE_ID, { problemsOpen })
   }, [open, problemsOpen])
   return createElement(SampleDataWindow)
}

function show(document: TypstDocument, options: { lang?: Lang; problemsOpen?: boolean; fromOutside?: boolean } = {}): void {
   scene.document = document
   act(() => root.render(createElement(LangProvider, {
      lang: options.lang ?? 'en', setLang: () => {},
      children: createElement(ToastProvider, { children: createElement(Harness, { initial: document, problemsOpen: options.problemsOpen ?? false, fromOutside: options.fromOutside ?? false }) }),
   })))
}

function click(element: Element | null | undefined): void {
   if (element === null || element === undefined) throw new Error('nothing to click')
   act(() => (element as HTMLElement).click())
}

function swatchButton(field: string, index = 0): HTMLButtonElement {
   const found = document.body.querySelectorAll<HTMLButtonElement>(`[data-color-cell="${field}"]`)[index]
   if (found === undefined) throw new Error(`no ${field} swatch`)
   return found
}

function imageButton(index = 0): HTMLButtonElement {
   const found = document.body.querySelectorAll<HTMLButtonElement>('[data-image-cell="logo"]')[index]
   if (found === undefined) throw new Error('no logo cell')
   return found
}

function inputOf(label: string, index = 0): HTMLInputElement {
   const found = document.body.querySelectorAll<HTMLInputElement>(`input[aria-label="${label}"]`)[index]
   if (found === undefined) throw new Error(`no input ${label}`)
   return found
}

function type(input: HTMLInputElement, text: string): void {
   act(() => input.focus())
   act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
   })
   act(() => input.blur())
}

function picker(): HTMLElement | null {
   return document.body.querySelector<HTMLElement>('.pqc-root')
}

function pickerSwatch(color: string): HTMLButtonElement {
   const found = document.body.querySelector<HTMLButtonElement>(`.pqc-root button[aria-label="${color}"]`)
   if (found === null) throw new Error(`no picker swatch ${color}`)
   return found
}

function slider(label: string): HTMLElement {
   const found = document.body.querySelector<HTMLElement>(`.pqc-root [aria-label="${label}"]`)
   if (found === null) throw new Error(`no ${label} slider`)
   return found
}

function press(element: HTMLElement, key: string): void {
   act(() => { element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
}

function footerText(): string {
   return Array.from(document.body.querySelectorAll('.border-t')).map(element => element.textContent).join(' | ')
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   requested = []
   // jsdom lays nothing out, so it has no scrolling.
   Element.prototype.scrollIntoView = () => {}
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('a Color cell', () => {
   it('opens the app\'s color picker with opacity, this sample\'s colors and the forms hint', () => {
      show(sheet())
      click(swatchButton('accent'))
      expect(picker()).not.toBeNull()
      expect(document.body.textContent).toContain(en.typstInThisSample)
      expect(document.body.textContent).toContain(en.typstColorFormsHint)
      expect(slider('Opacity')).not.toBeNull()
      // The sample's own colors, each once, in order; a value that is no color is not offered.
      const offered = Array.from(document.body.querySelectorAll('.pqc-root .pqc-swatch')).map(button => button.getAttribute('aria-label'))
      expect(offered).toEqual(expect.arrayContaining(['#2f6b4f', '#c01c2880', '#1a5fb4']))
      expect(commits).toEqual([])
   })

   it('writes a picked color, as #rrggbb when opaque and as #rrggbbaa with opacity', () => {
      show(sheet())
      click(swatchButton('accent'))
      click(pickerSwatch('#1a5fb4'))
      expect(sampleData().fair.accent).toBe('#1a5fb4')
      click(pickerSwatch('#c01c2880'))
      expect(sampleData().fair.accent).toBe('#c01c2880')
      expect(commits).toHaveLength(2)
   })

   it('makes one undo step of a drag and a new one for the next pick', () => {
      show(sheet())
      click(swatchButton('accent'))
      const square = slider('Saturation and brightness')
      press(square, 'ArrowRight')
      press(square, 'ArrowRight')
      press(square, 'ArrowRight')
      expect(commits).toHaveLength(3)
      expect(new Set(commits.map(commit => commit.kind)).size).toBe(1)
      expect(commits[0].kind).toContain('color:')
      const dragged = sampleData().fair.accent
      expect(dragged).toMatch(/^#[0-9a-f]{6}$/)
      expect(dragged).not.toBe('#2f6b4f')
      // Releasing commits the pick; the next one is a step of its own.
      act(() => { square.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
      press(square, 'ArrowRight')
      expect(commits).toHaveLength(4)
      expect(commits[3].kind).not.toBe(commits[0].kind)
      // The opacity moves write the eight digit form.
      press(slider('Opacity'), 'ArrowLeft')
      expect(sampleData().fair.accent).toMatch(/^#[0-9a-f]{6}fc$/)
   })

   it('writes a typed hex on blur, in any form the page reads', () => {
      show(sheet())
      type(inputOf('accent'), 'abc')
      expect(sampleData().fair.accent).toBe('abc')
      expect(commits).toHaveLength(1)
      expect(footerText()).toContain(en.typstDataValid)
   })

   it('rings a value that is not a hex color red and counts it as a problem', () => {
      show(sheet({ brand: 'nope' }))
      expect(inputOf('brand', 1).className).toContain('border-red')
      expect(inputOf('brand', 0).className).not.toContain('border-red')
      expect(footerText()).toContain(en.typstDataProblemsOne)
      // Typing a color clears it; typing a word brings it back.
      type(inputOf('brand', 1), '#abc')
      expect(footerText()).toContain(en.typstDataValid)
      type(inputOf('brand', 1), 'blue')
      expect(inputOf('brand', 1).className).toContain('border-red')
      expect(footerText()).toContain(en.typstDataProblemsOne)
   })

   it('shows the swatch of the hex beside it and the picker in French', () => {
      show(sheet(), { lang: 'fr' })
      click(swatchButton('accent'))
      expect(document.body.textContent).toContain(translations.fr.typstInThisSample)
      expect(document.body.textContent).toContain(translations.fr.typstColorFormsHint)
   })
})

describe('an Image cell', () => {
   it('shows the picture and path of a held image, Pick an image when empty', () => {
      show(sheet({ logo: '' }))
      expect(imageButton(0).textContent).toContain(IMAGE_PATHS.logoPng)
      expect(imageButton(0).querySelector('img')).not.toBeNull()
      expect(imageButton(1).textContent).toContain(en.typstPickImage)
   })

   it('opens the sample images, Import... and the path with its hint', () => {
      show(sheet())
      click(imageButton(0))
      const dialog = document.body.querySelector<HTMLElement>('[data-image-picker]')!
      expect(dialog).not.toBeNull()
      expect(Array.from(dialog.querySelectorAll('[data-image-tile]')).map(tile => tile.getAttribute('data-image-tile')))
         .toEqual([IMAGE_PATHS.logoPng, IMAGE_PATHS.logoSvg, IMAGE_PATHS.poster])
      expect(dialog.textContent).toContain(en.typstSampleImagesImport)
      expect(dialog.textContent).toContain(en.typstImagePathLabel)
      expect(dialog.textContent).toContain(en.typstImagePathHint)
   })

   it('writes the image picked and closes', () => {
      show(sheet())
      click(imageButton(0))
      click(document.body.querySelector(`[data-image-tile="${IMAGE_PATHS.poster}"]`))
      expect(sampleData().exhibitors[0].logo).toBe(IMAGE_PATHS.poster)
      expect(document.body.querySelector('[data-image-picker]')).toBeNull()
      expect(commits).toHaveLength(1)
   })

   it('writes a path typed by hand', () => {
      show(sheet())
      click(imageButton(0))
      type(document.body.querySelector<HTMLInputElement>('[data-image-picker] input')!, 'samples/anything.png')
      expect(sampleData().exhibitors[0].logo).toBe('samples/anything.png')
      // A path no sample image holds is the unknown image problem.
      expect(footerText()).toContain(en.typstDataProblemsOne)
   })

   it('rings an unknown image red with a crossed image and lists it with Import it... and Pick an image', () => {
      show(sheet({ logo: 'samples/encres-delorme.png' }), { problemsOpen: true })
      const cell = imageButton(1)
      expect(cell.className).toContain('border-red')
      expect(cell.querySelector('svg.lucide-image-off')).not.toBeNull()
      expect(imageButton(0).className).not.toContain('border-red')
      const text = footerText()
      expect(text).toContain(en.typstDataProblemsOne)
      expect(text).toContain('exhibitors[1].logo: no image samples/encres-delorme.png in this document.')
      expect(text).toContain(en.typstImportIt)
      expect(text).toContain(en.typstPickImage)
   })

   it('opens the picker of the unknown image from Pick an image and clears the problem with a pick', () => {
      show(sheet({ logo: 'samples/encres-delorme.png' }), { problemsOpen: true })
      const pick = Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === en.typstPickImage && !button.hasAttribute('data-image-cell'))!
      // The picker opens a frame later, once the cell is scrolled to.
      vi.useFakeTimers()
      click(pick)
      act(() => { vi.advanceTimersByTime(50) })
      vi.useRealTimers()
      expect(document.body.querySelector('[data-image-picker]')).not.toBeNull()
      click(document.body.querySelector(`[data-image-tile="${IMAGE_PATHS.logoSvg}"]`))
      expect(sampleData().exhibitors[1].logo).toBe(IMAGE_PATHS.logoSvg)
      expect(footerText()).toContain(en.typstDataValid)
    })

   it('imports a file for an unknown path at that path, in one step', async () => {
      show(sheet({ logo: 'samples/encres-delorme.png' }), { problemsOpen: true })
      const importIt = Array.from(document.body.querySelectorAll('button')).find(button => button.textContent === en.typstImportIt)!
      const input = document.body.querySelector<HTMLInputElement>('input[type="file"]')!
      const clicked = vi.spyOn(input, 'click').mockImplementation(() => {})
      click(importIt)
      expect(clicked).toHaveBeenCalled()
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'Some other name.png', { type: 'image/png' })], configurable: true })
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
      expect(scene.document.press?.images?.map(image => image.path)).toContain('samples/encres-delorme.png')
      expect(footerText()).toContain(en.typstDataValid)
      expect(commits).toHaveLength(1)
      expect(commits[0].coalesce).toBe(false)
   })

   it('imports a file from an Image cell and fills the cell in the same step', async () => {
      show(sheet({ logo: '' }))
      click(imageButton(1))
      const input = document.body.querySelector<HTMLInputElement>('input[type="file"]')!
      const clicked = vi.spyOn(input, 'click').mockImplementation(() => {})
      click(Array.from(document.body.querySelectorAll('[data-image-picker] button')).find(button => button.textContent === en.typstSampleImagesImport))
      expect(clicked).toHaveBeenCalled()
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'New Logo.png', { type: 'image/png' })], configurable: true })
      await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
      expect(sampleData().exhibitors[1].logo).toBe('samples/new-logo.png')
      expect(scene.document.press?.images?.some(image => image.path === 'samples/new-logo.png')).toBe(true)
      expect(commits).toHaveLength(1)
   })
})

describe('the window', () => {
   it('opens on its problems when a request comes from outside the workspace, and spends the request', () => {
      show(buildSampleCellsDocument({ logo: 'samples/encres-delorme.png' }), { fromOutside: true })
      expect(document.body.querySelector('.paw-window')).not.toBeNull()
      expect(footerText()).toContain('exhibitors[1].logo: no image samples/encres-delorme.png in this document.')
      expect(requested).toEqual([null])
   })

   it('lists the problems in a capped scrolling area and keeps the count and the file buttons outside it', () => {
      show(sheet({ logo: 'samples/encres-delorme.png' }), { problemsOpen: true })
      const list = document.body.querySelector<HTMLElement>('[data-problem-list]')
      expect(list).not.toBeNull()
      expect(list!.className).toContain('overflow-y-auto')
      expect(list!.className).toMatch(/max-h-/)
      expect(list!.textContent).toContain('exhibitors[1].logo: no image samples/encres-delorme.png in this document.')
      expect(list!.textContent).not.toContain(en.typstDataProblemsOne)
      expect(list!.textContent).not.toContain(en.typstDataImport)
      expect(list!.parentElement!.textContent).toContain(en.typstDataProblemsOne)
      expect(list!.parentElement!.textContent).toContain(en.typstDataExport)
   })

   it('draws no problem area when the problems are folded away', () => {
      show(sheet({ logo: 'samples/encres-delorme.png' }), { problemsOpen: false })
      expect(document.body.querySelector('[data-problem-list]')).toBeNull()
   })

   it('floats over the left dock', () => {
      show(sheet())
      const window = document.body.querySelector<HTMLElement>('.paw-window')
      expect(window).not.toBeNull()
      expect(window!.style.left).toBe('8px')
   })
})

describe('the JSON tab', () => {
   function openJson(): HTMLTextAreaElement {
      show(sheet())
      const toggle = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find(button => button.title === en.typstDataJson)
      click(toggle)
      const area = document.body.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${en.typstDataJson}"]`)
      if (area === null) throw new Error('no JSON area')
      return area
   }

   it('fills the window body in both directions, and leaves the footer in its place', () => {
      const area = openJson()
      const box = area.parentElement!
      // The body is a column and the editor takes what the notice leaves of it, wide as the body; the textarea and
      // its highlighted layer fill the box, so they follow the floating window's resizes.
      const body = box.parentElement!
      expect(body.className).toContain('flex-col')
      expect(body.className).toContain('flex-1')
      expect(box.className).toContain('flex-1')
      expect(box.className).not.toMatch(/(^|\s)(max-)?w-/)
      expect(area.className).toContain('absolute')
      expect(area.className).toContain('inset-0')
      expect(area.className).toContain('w-full')
      expect(area.className).toContain('h-full')
      expect(box.querySelector('.tok-backdrop')!.className).toContain('inset-0')
      // The footer (the validity line and Import / Export) stays under the body, outside it.
      const footer = body.nextElementSibling!.nextElementSibling!
      expect(footer.className).toContain('border-t')
      expect(footer.textContent).toContain(en.typstDataValid)
   })

   it('highlights the JSON with the app\'s tokens under the text', () => {
      const area = openJson()
      const backdrop = area.parentElement!.querySelector('.tok-backdrop')!
      expect(backdrop.getAttribute('aria-hidden')).toBe('true')
      // The backdrop is the same text as the area, tokenized: keys, strings, numbers and punctuation get a class.
      expect(backdrop.textContent!.startsWith(area.value)).toBe(true)
      expect(backdrop.querySelector('.tok-fn')).not.toBeNull()
      expect(backdrop.querySelector('.tok-str')).not.toBeNull()
      expect(backdrop.querySelector('.tok-op')).not.toBeNull()
      expect(backdrop.querySelector('.tok-fn')!.textContent).toBe('"fair"')
   })

   it('keeps editing as it was: a draft is validated, and only valid JSON object text is applied on blur', () => {
      const area = openJson()
      const setValue = (text: string): void => {
         act(() => {
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, text)
            area.dispatchEvent(new Event('input', { bubbles: true }))
         })
      }
      setValue('{ "fair": ')
      expect(footerText()).toContain(en.typstDataJsonInvalid.replace('{line}', '1'))
      // The highlighted layer follows the draft as it is typed.
      expect(area.parentElement!.querySelector('.tok-backdrop')!.textContent!.startsWith('{ "fair": ')).toBe(true)
      act(() => area.blur())
      expect(commits).toEqual([])
      setValue('{ "fair": { "accent": "#123456" }, "exhibitors": [] }')
      act(() => { area.focus() })
      act(() => area.blur())
      expect(commits).toHaveLength(1)
      expect(sampleData().fair.accent).toBe('#123456')
   })
})
