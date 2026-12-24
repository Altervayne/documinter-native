// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { LangProvider } from '../../contexts/LangContext'
import { SampleWindowProvider } from '../../contexts/SampleWindowContext'
import { ToastProvider, useToast } from '../../contexts/ToastContext'
import { TypstEditingProvider, type TypstEditing } from '../../contexts/TypstEditingContext'
import { translations, type Lang } from '../../lib/i18n'
import { IMAGE_PATHS } from '../../lib/typst/pressGate/imagesDocument'
import { buildSampleCellsDocument } from '../../lib/typst/pressGate/sampleCellsDocument'
import { TypstDataPanel } from './index'
import type { OperationResult, TypstDocument } from '../../lib/typst/model/types'

// The Data panel's Sample images over a stand-in editing seam that applies every commit: the list with its sizes,
// Import... through a faked browser decoder (a 6000 x 4000 photo is stored at 2480 px, a transparent PNG as it is),
// dropped files, rename in place (the sample values follow), remove (the values stay and the samples flag them),
// and the problem count on the sample row.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en

let container: HTMLDivElement
let root: Root
let commits: { kind: string; coalesce: boolean | undefined }[]
let shown = 0
// The document as the last commit left it, which every commit builds on.
const scene: { document: TypstDocument } = { document: buildSampleCellsDocument() }

// ==== The browser's image decoding, faked: sizes, pixels, encodes ====

const decoded = { width: 6000, height: 4000, isOpaque: true }

class FakeImage {
   onload: (() => void) | null = null
   onerror: (() => void) | null = null
   naturalWidth = 0
   naturalHeight = 0
   set src(_value: string) {
      queueMicrotask(() => {
         this.naturalWidth = decoded.width
         this.naturalHeight = decoded.height
         this.onload?.()
      })
   }
}

const realImage = globalThis.Image
const realCreateObjectUrl = URL.createObjectURL
const realRevokeObjectUrl = URL.revokeObjectURL
const realGetContext = HTMLCanvasElement.prototype.getContext
const realToDataUrl = HTMLCanvasElement.prototype.toDataURL

function fakeDecoding(): void {
   globalThis.Image = FakeImage as unknown as typeof Image
   URL.createObjectURL = () => 'blob:fake'
   URL.revokeObjectURL = () => {}
   HTMLCanvasElement.prototype.getContext = (() => ({
      drawImage: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(decoded.isOpaque ? [0, 0, 0, 255] : [0, 0, 0, 0]) }),
   })) as unknown as typeof HTMLCanvasElement.prototype.getContext
   HTMLCanvasElement.prototype.toDataURL = ((type?: string) => `data:${type ?? 'image/png'};base64,${'AAAA'.repeat(type === 'image/jpeg' ? 300 : 400)}`) as typeof HTMLCanvasElement.prototype.toDataURL
}

function restoreDecoding(): void {
   globalThis.Image = realImage
   URL.createObjectURL = realCreateObjectUrl
   URL.revokeObjectURL = realRevokeObjectUrl
   HTMLCanvasElement.prototype.getContext = realGetContext
   HTMLCanvasElement.prototype.toDataURL = realToDataUrl
}

// PNG signature plus a few bytes: no animation chunk, so the import reads it as a still raster.
function pngFile(name: string): File {
   return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])], name, { type: 'image/png' })
}

// ==== Mount ====

function ToastList() {
   const { toasts } = useToast()
   return createElement('div', { 'data-toasts': true }, toasts.map(toast => createElement('p', { key: toast.id }, toast.message)))
}

function applyCommit(kind: string, operation: (value: TypstDocument) => OperationResult, options: { coalesce?: boolean } | undefined, show: (document: TypstDocument) => void): readonly string[] {
   const result = operation(scene.document)
   if (result.document === scene.document) return []
   commits.push({ kind, coalesce: options?.coalesce })
   scene.document = result.document
   show(result.document)
   return result.touched
}

function Harness({ initial }: { initial: TypstDocument }) {
   const [document, setDocument] = useState(initial)
   const editing = {
      document,
      commit: (kind: string, operation: (value: TypstDocument) => OperationResult, options?: { coalesce?: boolean }) => applyCommit(kind, operation, options, setDocument),
      applyView: () => {},
      reveal: () => {},
   } as unknown as TypstEditing
   return createElement(TypstEditingProvider, { value: editing, children: createElement(SampleWindowProvider, { children: createElement(TypstDataPanel) }) })
}

function show(document: TypstDocument, lang: Lang = 'en'): void {
   scene.document = document
   act(() => root.render(createElement(LangProvider, {
      lang, setLang: () => {},
      children: createElement(ToastProvider, { children: [createElement(Harness, { key: `panel-${shown += 1}`, initial: document }), createElement(ToastList, { key: 'toasts' })] }),
   })))
}

function rows(): HTMLElement[] {
   return Array.from(container.querySelectorAll<HTMLElement>('[data-sample-image]'))
}

function row(path: string): HTMLElement {
   const found = rows().find(candidate => candidate.getAttribute('data-sample-image') === path)
   if (found === undefined) throw new Error(`no row ${path}`)
   return found
}

function fileInput(): HTMLInputElement {
   return container.querySelector<HTMLInputElement>('input[type="file"]')!
}

async function importFiles(...files: File[]): Promise<void> {
   const input = fileInput()
   Object.defineProperty(input, 'files', { value: files, configurable: true })
   await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
   await imported()
}

/** Waits for the message that ends an import. Its reads and decodes take as long as the machine is busy, and one left
 *  running would commit into the next test. */
async function imported(): Promise<void> {
   await vi.waitFor(async () => {
      await settled()
      expect(toasts()).not.toBe('')
   }, { timeout: 4000 })
}

/** Lets the file reads and decodes finish (the reader answers on a later task than a microtask). */
async function settled(): Promise<void> {
   await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)) })
}

function sampleData(): { exhibitors: Record<string, string>[] } {
   return JSON.parse(scene.document.press!.samples[0].json)
}

function sampleRowProblems(name: string): string | null {
   const sampleRow = Array.from(container.querySelectorAll<HTMLElement>('[role="button"]')).find(candidate => candidate.textContent?.includes(name))
   return sampleRow?.querySelector('[data-sample-problems]')?.textContent ?? null
}

function toasts(): string {
   return container.querySelector('[data-toasts]')?.textContent ?? ''
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
   commits = []
   decoded.width = 6000
   decoded.height = 4000
   decoded.isOpaque = true
   fakeDecoding()
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   restoreDecoding()
})

describe('the Sample images list', () => {
   it('lists each image with its path, size and stored size, a count, Import... and the line about scaling', () => {
      show(buildSampleCellsDocument())
      expect(rows().map(candidate => candidate.getAttribute('data-sample-image'))).toEqual([IMAGE_PATHS.logoPng, IMAGE_PATHS.logoSvg, IMAGE_PATHS.poster])
      expect(container.textContent).toContain(en.typstSampleImages)
      expect(container.textContent).toContain(en.typstSampleImagesImport)
      expect(container.textContent).toContain(en.typstSampleImagesHint.replace('{max}', '2480'))
      expect(row(IMAGE_PATHS.logoPng).querySelector('img')).not.toBeNull()
      expect(row(IMAGE_PATHS.logoPng).querySelector('[data-sample-image-detail]')?.textContent).toMatch(/^4 x 2, 1\sKB$/)
      // The poster was scaled down on import: what it is, what it was.
      expect(row(IMAGE_PATHS.poster).querySelector('[data-sample-image-detail]')?.textContent).toMatch(/^2 x 4, scaled down from 4960 x 9920, 1\sKB$/)
   })

   it('words the list in French', () => {
      show(buildSampleCellsDocument(), 'fr')
      expect(container.textContent).toContain(translations.fr.typstSampleImages)
      expect(row(IMAGE_PATHS.poster).querySelector('[data-sample-image-detail]')?.textContent).toContain('réduite depuis 4960 x 9920')
   })
})

describe('Import...', () => {
   it('stores a 6000 x 4000 photo at 2480 px on its long side and shows both sizes', async () => {
      show(buildSampleCellsDocument())
      await importFiles(pngFile('Kraft Rhone.jpg'))
      expect(commits).toHaveLength(1)
      expect(commits[0].coalesce).toBe(false)
      const added = scene.document.press!.images!.at(-1)!
      expect(added.path).toBe('samples/kraft-rhone.jpg')
      expect(added.originalWidthPx).toBe(6000)
      expect(added.originalHeightPx).toBe(4000)
      expect(scene.document.assets[added.asset].widthPx).toBe(2480)
      expect(scene.document.assets[added.asset].heightPx).toBe(1653)
      expect(row('samples/kraft-rhone.jpg').querySelector('[data-sample-image-detail]')?.textContent).toMatch(/^2480 x 1653, scaled down from 6000 x 4000, \d+\sKB$/)
      expect(toasts()).toBe('1 image added to samples/. 1 large photo was scaled down to 2480 px on its long side.')
   })

   it('keeps a transparent PNG as it is', async () => {
      decoded.isOpaque = false
      show(buildSampleCellsDocument())
      await importFiles(pngFile('Calque.png'))
      const added = scene.document.press!.images!.at(-1)!
      expect(added.path).toBe('samples/calque.png')
      expect(added.originalWidthPx).toBeUndefined()
      expect(scene.document.assets[added.asset].widthPx).toBe(6000)
      expect(row('samples/calque.png').querySelector('[data-sample-image-detail]')?.textContent).toMatch(/^6000 x 4000, \d+\sKB$/)
      expect(toasts()).toBe('1 image added to samples/.')
   })

   it('keeps a photo within the cap as it is and says how many images were added', async () => {
      decoded.width = 1600
      decoded.height = 1067
      show(buildSampleCellsDocument())
      await importFiles(pngFile('One.png'), pngFile('Two.png'), pngFile('Three.png'))
      expect(commits).toHaveLength(1)
      expect(scene.document.press!.images!.map(image => image.path).slice(-3)).toEqual(['samples/one.png', 'samples/two.png', 'samples/three.png'])
      expect(scene.document.press!.images!.slice(-3).every(image => image.originalWidthPx === undefined)).toBe(true)
      expect(toasts()).toBe('3 images added to samples/.')
   })

   it('adds files dropped on the panel, and ignores a drop that holds no image', async () => {
      show(buildSampleCellsDocument())
      const drop = (...files: File[]): void => {
         const event = new Event('drop', { bubbles: true, cancelable: true })
         Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files } })
         act(() => { container.querySelector('[data-sample-images]')!.dispatchEvent(event) })
      }
      drop(new File(['x'], 'notes.txt', { type: 'text/plain' }))
      await settled()
      expect(commits).toHaveLength(0)
      drop(pngFile('Dropped.png'))
      await imported()
      // A photo scaled down is stored re-encoded, so its path takes the stored type's extension.
      expect(scene.document.press!.images!.at(-1)!.path).toBe('samples/dropped.jpg')
      expect(toasts()).toContain('1 image added')
   })
})

describe('renaming and removing', () => {
   it('renames in place: the path and every value naming it change in one step, nothing else', () => {
      show(buildSampleCellsDocument())
      const before = scene.document.press!.samples[0].json
      act(() => (row(IMAGE_PATHS.logoPng).querySelector(`button[aria-label^="${en.typstDataSampleRename}"]`) as HTMLElement).click())
      const input = row(IMAGE_PATHS.logoPng).querySelector<HTMLInputElement>('input')!
      expect(input.value).toBe('atelier-pli.png')
      act(() => {
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'pli.png')
         input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(commits).toHaveLength(1)
      expect(commits[0].coalesce).toBe(false)
      expect(scene.document.press!.images!.map(image => image.path)).toContain('samples/pli.png')
      expect(sampleData().exhibitors[0].logo).toBe('samples/pli.png')
      expect(scene.document.press!.samples[0].json).toBe(before.replace(`"${IMAGE_PATHS.logoPng}"`, '"samples/pli.png"'))
   })

   it('refuses a path another image takes: the field rings red and Enter changes nothing', () => {
      show(buildSampleCellsDocument())
      act(() => (row(IMAGE_PATHS.logoPng).querySelector(`button[aria-label^="${en.typstDataSampleRename}"]`) as HTMLElement).click())
      const input = row(IMAGE_PATHS.logoPng).querySelector<HTMLInputElement>('input')!
      act(() => {
         Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'poster.png')
         input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      expect(input.getAttribute('aria-invalid')).toBe('true')
      expect(input.className).toContain('border-red')
      act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      expect(commits).toHaveLength(0)
   })

   it('removes an image in one step, the values naming it kept and flagged as the unknown image problem', () => {
      show(buildSampleCellsDocument())
      expect(sampleRowProblems('Fair')).toBeNull()
      act(() => (row(IMAGE_PATHS.logoPng).querySelector(`button[aria-label^="${en.typstSampleImageRemove}"]`) as HTMLElement).click())
      expect(commits).toHaveLength(1)
      expect(commits[0].coalesce).toBe(false)
      expect(scene.document.press!.images!.map(image => image.path)).not.toContain(IMAGE_PATHS.logoPng)
      expect(sampleData().exhibitors[0].logo).toBe(IMAGE_PATHS.logoPng)
      expect(rows().map(candidate => candidate.getAttribute('data-sample-image'))).toEqual([IMAGE_PATHS.logoSvg, IMAGE_PATHS.poster])
      expect(sampleRowProblems('Fair')).toBe(en.typstDataProblemsOne)
   })
})

describe('the sample row', () => {
   it('carries the problem count: an unknown image, a value that is no color', () => {
      show(buildSampleCellsDocument({ logo: 'samples/unknown-logo.png' }))
      expect(sampleRowProblems('Fair')).toBe(en.typstDataProblemsOne)
      show(buildSampleCellsDocument({ logo: 'samples/unknown-logo.png', brand: 'nope' }))
      expect(sampleRowProblems('Fair')).toBe('2 problems')
      show(buildSampleCellsDocument({ logo: 'samples/unknown-logo.png', brand: 'nope' }), 'fr')
      expect(sampleRowProblems('Fair')).toBe('2 problèmes')
   })

   it('carries none for a sample that reads', () => {
      show(buildSampleCellsDocument())
      expect(sampleRowProblems('Fair')).toBeNull()
   })
})
