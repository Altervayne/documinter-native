// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useEffect, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PopAWindowProvider } from 'react-pop-a-window'

import { ImageBlock } from './ImageBlock'
import { LangProvider } from '../../../contexts/LangContext'
import { ToastProvider, useToast, type ToastAction, type ToastEntry } from '../../../contexts/ToastContext'
import { UndoOfferContext, type OfferUndo } from '../../../contexts/UndoOfferContext'
import type { Block } from '../../../types'

// A size the author set on an image (its grip or its height field) is the block's imageHeight. Adding markup patches
// only the overlay, so the size must still be on show once the editor takes over the block.

// What the pick pipelines return for the next file; the real ones need a canvas.
const picked = vi.hoisted(() => ({
   compressed: '',
   downscaled: { src: '', width: 0, height: 0 },
   reported:   [] as string[],
}))

vi.mock('../../../lib/imageDownscale', async importOriginal => ({
   ...await importOriginal<typeof import('../../../lib/imageDownscale')>(),
   decodeImageSize: async () => ({ width: 800, height: 600 }),
   downscalePickedImage: async () => picked.downscaled,
}))

vi.mock('../../../lib/image', () => ({ compressImage: async () => picked.compressed }))

vi.mock('../../../lib/errors', async importOriginal => ({
   ...await importOriginal<typeof import('../../../lib/errors')>(),
   reportError: (operation: string) => { picked.reported.push(operation) },
}))

declare global {
   var IS_REACT_ACT_ENVIRONMENT: boolean
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
   globalThis.IS_REACT_ACT_ENVIRONMENT = true
   host = document.createElement('div')
   document.body.appendChild(host)
   root = createRoot(host)
})

afterEach(() => {
   act(() => root.unmount())
   host.remove()
})

const SIZED: Block = { id: 'image', type: 'image', src: 'data:image/png;base64,PIX', imageHeight: 150, align: 'left' }

const OLD_SRC = 'data:image/png;base64,iVBORw0KGgo='
const NEW_SRC = 'data:image/jpeg;base64,/9j/4AAQ'
const FORGED  = `data:image/png;base64,${btoa('not an image')}`

const FULL: Block = { ...SIZED, src: OLD_SRC, alt: 'A chart', caption: 'Figure 1' }
const MARKED: Block = { ...FULL, imageMarkup: { width: 800, height: 600, elements: [{ id: 'arrow', kind: 'rect', x: 0.1, y: 0.1, w: 0.2, h: 0.2 } as never] } }

let patches: Partial<Block>[]
let offers: string[]

// What the components last rendered, written from effects.
const seen: { toasts: ToastEntry[]; block: Block } = { toasts: [], block: SIZED }

/** Reads the toast list the way the toast stack does. */
function ToastProbe() {
   const { toasts } = useToast()
   useEffect(() => { seen.toasts = toasts })
   return null
}

/** The block as the document keeps it: every patch merges into it, like commitActiveEdit does. The undo offer runs
 *  the edit and hands the toast an action that puts the block back as it was. */
function Harness({ first, readOnly }: { first: Block; readOnly?: boolean }) {
   const [block, setBlock] = useState<Block>(first)
   useEffect(() => { seen.block = block })
   const patch = (partial: Partial<Block>) => { patches.push(partial); setBlock(current => ({ ...current, ...partial })) }
   const offer: OfferUndo = (label, edit, show) => {
      offers.push(label)
      const before = block
      edit()
      const action: ToastAction = { label, onClick: () => setBlock(before) }
      show(action)
   }
   return createElement(UndoOfferContext.Provider, { value: offer },
      createElement(ImageBlock, { block, patch, readOnly }), createElement(ToastProbe))
}

function mount(first: Block = SIZED, options: { readOnly?: boolean; lang?: 'en' | 'fr' } = {}): void {
   const noop = () => {}
   patches = []
   seen.toasts = []
   offers = []
   picked.reported = []
   act(() => root.render(createElement(LangProvider, {
      lang: options.lang ?? 'en', setLang: noop,
      children: createElement(ToastProvider, {
         children: createElement(PopAWindowProvider, {
            mode: 'single', children: createElement(Harness, { first, readOnly: options.readOnly }),
         }),
      }),
   })))
}

/** Gives the first file input in the block a file, as the picker does. */
async function pickFile(): Promise<void> {
   const input = host.querySelector<HTMLInputElement>('input[type="file"]')!
   const file = new File(['x'], 'picture.png', { type: 'image/png' })
   Object.defineProperty(input, 'files', { value: [file], configurable: true })
   await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
}

const overlayLabels = () => Array.from(host.querySelectorAll<HTMLButtonElement>('.doc-img-overlay-btn')).map(button => button.getAttribute('aria-label'))

const output = () => host.querySelector<HTMLElement>('.image-markup-output')

describe('a sized image and its markup', () => {
   it('keeps the size on show, and the alignment, once markup is added', async () => {
      mount()
      expect(host.querySelector<HTMLImageElement>('img')?.style.height).toBe('150px')

      await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label="Add markup"]')?.click() })

      // 150 px of height at 800:600 is 200 px of width, aligned left as the plain image was.
      expect(output()).not.toBeNull()
      expect(output()?.style.width).toBe('200px')
      expect(output()?.style.maxWidth).toBe('100%')
      expect(output()?.style.marginLeft).toBe('0px')
      expect(output()?.style.marginRight).toBe('auto')
   })
})

describe('replacing the picture of a plain image', () => {
   it('offers Replace image between Add markup and Remove image', () => {
      mount(FULL)
      expect(overlayLabels()).toEqual(['Add markup', 'Replace image', 'Remove image'])
   })

   it('names the button in French', () => {
      mount(FULL, { lang: 'fr' })
      expect(overlayLabels()).toEqual(['Ajouter des annotations', 'Remplacer l\'image', 'Supprimer l\'image'])
   })

   it('hides the buttons in a read-only block and while the height is dragged', () => {
      mount(FULL, { readOnly: true })
      expect(overlayLabels()).toEqual([])

      act(() => root.unmount())
      root = createRoot(host)
      mount(FULL)
      const grip = host.querySelector<HTMLElement>('.cursor-ns-resize')!
      act(() => { grip.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientY: 10 })) })
      act(() => { document.dispatchEvent(new MouseEvent('mousemove', { clientY: 40 })) })
      expect(overlayLabels()).toEqual([])
      act(() => { document.dispatchEvent(new MouseEvent('mouseup', { clientY: 40 })) })
      expect(overlayLabels()).toHaveLength(3)
   })

   it('replaces the picture alone, in one patch, keeping height, alignment, alt text and caption', async () => {
      picked.compressed = NEW_SRC
      mount(FULL)
      await pickFile()
      expect(patches).toEqual([{ src: NEW_SRC }])
      expect(seen.block).toEqual({ ...FULL, src: NEW_SRC })
   })

   it('refuses a file whose bytes are not the image it claims to be, and says so', async () => {
      picked.compressed = FORGED
      mount(FULL)
      await pickFile()
      expect(patches).toEqual([])
      expect(seen.block.src).toBe(OLD_SRC)
      expect(picked.reported).toEqual(['image.pick'])
   })

   it('runs the same check on the first pick in the empty drop zone', async () => {
      picked.compressed = FORGED
      mount({ id: 'image', type: 'image', src: '' })
      await pickFile()
      expect(patches).toEqual([])
      expect(picked.reported).toEqual(['image.pick'])

      picked.compressed = NEW_SRC
      await pickFile()
      expect(patches).toEqual([{ src: NEW_SRC }])
   })

   it('still clears the picture, alt text and caption on Remove image', () => {
      mount(FULL)
      act(() => { host.querySelector<HTMLButtonElement>('button[aria-label="Remove image"]')?.click() })
      expect(patches).toEqual([{ src: '', alt: '', caption: '' }])
   })
})

describe('replacing the picture of a marked-up image', () => {
   it('keeps the markup when the new picture has the same shape', async () => {
      picked.downscaled = { src: NEW_SRC, width: 1600, height: 1200 }
      mount(MARKED)
      await pickFile()
      expect(patches).toEqual([{ src: NEW_SRC, imageMarkup: { width: 1600, height: 1200, elements: MARKED.imageMarkup!.elements } }])
      expect(offers).toEqual([])
      expect(seen.toasts).toEqual([])
   })

   it('drops the markup for another shape in one patch and offers an Undo that brings it back', async () => {
      picked.downscaled = { src: NEW_SRC, width: 600, height: 800 }
      mount(MARKED)
      await pickFile()
      expect(patches).toEqual([{ src: NEW_SRC, imageMarkup: undefined }])
      expect(seen.block.imageMarkup).toBeUndefined()
      expect(seen.block).toMatchObject({ src: NEW_SRC, alt: 'A chart', caption: 'Figure 1', imageHeight: 150, align: 'left' })
      expect(offers).toEqual(['Undo'])
      expect(seen.toasts.map(toast => toast.message)).toEqual(['Markup removed: the new picture has another shape.'])

      await act(async () => { seen.toasts[0].action!.onClick() })
      expect(seen.block).toEqual(MARKED)
   })

   it('refuses a forged pick and keeps the block as it was', async () => {
      picked.downscaled = { src: FORGED, width: 800, height: 600 }
      mount(MARKED)
      await pickFile()
      expect(patches).toEqual([])
      expect(seen.block).toEqual(MARKED)
      expect(picked.reported).toEqual(['image.pick'])
   })
})
