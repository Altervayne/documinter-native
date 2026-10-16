// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.mock('../lib/typst/exportTypst', () => ({ exportTypstFile: vi.fn(), exportTypstFolder: vi.fn() }))

import { LangProvider } from '../contexts/LangContext'
import { ToastProvider } from '../contexts/ToastContext'
import { translations, type Lang } from '../lib/i18n'
import { buildImagesDocument, IMAGE_SAMPLES } from '../lib/typst/pressGate/imagesDocument'
import { ExportModal } from './ExportModal'
import type { MintBody } from '../lib/filesystem/mintFile'
import type { TypstDocument } from '../lib/typst/model/types'

// The Export dialog's Folder form says what the sample images and the Image fields mean for the developer who
// compiles it: the images line, the file path warning, one warning per sample naming an image the document does
// not hold with Show in the sample. None of it blocks the download.

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

const en = translations.en

let container: HTMLDivElement
let root: Root

function bodyOf(typst: TypstDocument): MintBody {
   return { kind: 'typst', meta: { title: 'Logo sheet', fields: [] }, typst, docTheme: 'light', docAccent: '#2dcea8' } as unknown as MintBody
}

/** The logo sheet with the sample images and Image fields, naming (Spring fair and Missing logo) or not an image it lacks. */
function documentWithout(unknownImages: boolean): TypstDocument {
   const sheet = buildImagesDocument()
   if (unknownImages) return sheet
   return { ...sheet, press: { ...sheet.press!, samples: sheet.press!.samples.filter(sample => sample.id !== IMAGE_SAMPLES.missing) } }
}

function mount(typst: TypstDocument, options: { lang?: Lang; onShowInSample?: (id: string) => void } = {}): void {
   act(() => root.render(createElement(LangProvider, {
      lang: options.lang ?? 'en', setLang: () => {},
      children: createElement(ToastProvider, { children: createElement(ExportModal, { body: bodyOf(typst), lang: options.lang ?? 'en', onClose: () => {}, onShowInSample: options.onShowInSample }) }),
   })))
}

function choose(label: string): void {
   const button = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(candidate => candidate.textContent === label)
   if (button === undefined) throw new Error(`no ${label} button`)
   act(() => button.click())
}

function showFolder(): void {
   choose(en.exportFormatTypst)
   choose(en.exportTypstFolder)
}

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   localStorage.clear()
   container = document.createElement('div')
   document.body.appendChild(container)
   root = createRoot(container)
})

afterEach(() => {
   act(() => root.unmount())
   container.remove()
   document.body.innerHTML = ''
})

describe('the Folder export of a document with Image fields', () => {
   it('says how many sample images travel and warns that a missing file stops the developer\'s compile', () => {
      mount(documentWithout(false))
      showFolder()
      const line = document.body.querySelector('[data-export-images-line]')
      expect(line?.textContent).toMatch(/^3 sample images in samples\/, about \d+\sKB\.$/)
      const warning = document.body.querySelector('[data-export-warning]')
      expect(warning?.textContent).toBe(en.typstExportImageFields.replace('{count}', '3'))
      expect(document.body.querySelector('[data-export-missing]')).toBeNull()
   })

   it('adds a warning naming each sample that names an image the document does not hold, with Show in the sample', () => {
      const shown: string[] = []
      mount(documentWithout(true), { onShowInSample: id => shown.push(id) })
      showFolder()
      const missing = document.body.querySelector('[data-export-missing]')
      expect(missing?.getAttribute('data-export-missing')).toBe(IMAGE_SAMPLES.missing)
      expect(missing?.textContent).toContain('The sample "Missing logo" names 1 image this document does not hold (samples/unknown-logo.png). Compiling the folder as it is stops.')
      const show = Array.from(missing!.querySelectorAll('button')).find(button => button.textContent === en.typstExportShowInSample)!
      act(() => show.click())
      expect(shown).toEqual([IMAGE_SAMPLES.missing])
      // Neither warning blocks the download.
      const download = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent === en.download)!
      expect(download.disabled).toBe(false)
   })

   it('shows none of it in a Single .typ', () => {
      mount(documentWithout(true))
      choose(en.exportFormatTypst)
      choose(en.exportTypstSingle)
      expect(document.body.querySelector('[data-export-images-line]')).toBeNull()
      expect(document.body.querySelector('[data-export-warning]')).toBeNull()
      expect(document.body.querySelector('[data-export-missing]')).toBeNull()
   })

   it('shows none of it for a document with no Image field and no sample image', () => {
      const sheet = buildImagesDocument()
      mount({ ...sheet, press: { ...sheet.press!, fields: sheet.press!.fields.filter(field => field.key === 'fair').map(field => ({ ...field, fields: [{ key: 'name', type: 'string' as const }] })), images: undefined, samples: [{ id: 'one', name: 'One', json: '{"fair": {"name": "Spring"}}' }], activeSample: 'one' } })
      showFolder()
      expect(document.body.querySelector('[data-export-images-line]')).toBeNull()
      expect(document.body.querySelector('[data-export-warning]')).toBeNull()
      expect(document.body.querySelector('[data-export-missing]')).toBeNull()
   })

   it('words the lines in French', () => {
      mount(documentWithout(true), { lang: 'fr', onShowInSample: () => {} })
      choose(translations.fr.exportFormatTypst)
      choose(translations.fr.exportTypstFolder)
      expect(document.body.querySelector('[data-export-images-line]')?.textContent).toMatch(/^3 images d'exemple dans samples\/, environ \d+\sKo\.$/)
      expect(document.body.querySelector('[data-export-warning]')?.textContent).toContain('3 champs Image lisent des chemins de fichiers')
      expect(document.body.querySelector('[data-export-missing]')?.textContent).toContain('L\'exemple "Missing logo" cite 1 image absente de ce document (samples/unknown-logo.png).')
      expect(document.body.textContent).toContain(translations.fr.typstExportShowInSample)
   })
})
