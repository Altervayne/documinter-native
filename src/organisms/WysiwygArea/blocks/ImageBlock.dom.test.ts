// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, createElement, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PopAWindowProvider } from 'react-pop-a-window'

import { ImageBlock } from './ImageBlock'
import { LangProvider } from '../../../contexts/LangContext'
import type { Block } from '../../../types'

// A size the author set on an image (its grip or its height field) is the block's imageHeight. Adding markup patches
// only the overlay, so the size must still be on show once the editor takes over the block.

vi.mock('../../../lib/imageDownscale', async importOriginal => ({
   ...await importOriginal<typeof import('../../../lib/imageDownscale')>(),
   decodeImageSize: async () => ({ width: 800, height: 600 }),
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

/** The block as the document keeps it: every patch merges into it, like commitActiveEdit does. */
function Harness({ first }: { first: Block }) {
   const [block, setBlock] = useState<Block>(first)
   return createElement(ImageBlock, { block, patch: partial => setBlock(current => ({ ...current, ...partial })) })
}

function mount(): void {
   const noop = () => {}
   act(() => root.render(createElement(LangProvider, {
      lang: 'en', setLang: noop,
      children: createElement(PopAWindowProvider, { mode: 'single', children: createElement(Harness, { first: SIZED }) }),
   })))
}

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
