// -- React Imports --
import { useEffect, useRef } from 'react'
import type React from 'react'

// -- Type Imports --
import type { DocumintSource } from '../../lib/typst/model/promote'
import type { Page } from '../../lib/pageModel'

// -- Lib / Context Imports --
import { renderPagePreviewHtml } from '../../lib/export'
import { DEFAULT_A4_MARGINS } from '../../lib/format'
import { millimetresToPx } from '../../lib/pageModel'
import { useLang } from '../../contexts/LangContext'

// #############
// # CONSTANTS #
// #############

// The editor chrome a copied sheet leaves out: page labels, break and overflow controls, every button.
const EDITOR_CHROME = '.doc-page-corner, .doc-page-break-remove, .doc-page-overflow, .doc-page-overflow-shade, button'

// The editor's first sheet: the first paged sheet, else the one centred sheet of an infinite document (the
// only sheet laid out with an auto margin around its render).
const PAGED_FIRST_SHEET = '.doc-pages > [data-page-id]'
const INFINITE_SHEET_RENDER = '.mx-auto.border-t-4 > .doc-render'

// The width of an A4 sheet in the editor, which the fallback render is laid out at.
const SHEET_WIDTH_PX = 794

// More blocks than a sheet holds, so the fallback render fills the thumbnail without rendering a long document.
const OPENING_BLOCK_COUNT = 24

// #########
// # TYPES #
// #########

interface DocumintPageThumbnailProps {
   source: DocumintSource
   width:  number
   height: number
}

// ###########
// # HELPERS #
// ###########

/** The first sheet of the live editor, copied without its editing chrome, or null when the editor is not
 *  shown. The copy keeps the sheet's own classes, so it wears the document's look and theme. */
function copyOfFirstSheet(): { sheet: HTMLElement; width: number } | null {
   const sheet = document.querySelector<HTMLElement>(PAGED_FIRST_SHEET)
      ?? document.querySelector<HTMLElement>(INFINITE_SHEET_RENDER)?.parentElement
      ?? null
   if (sheet === null) return null
   const copy = sheet.cloneNode(true) as HTMLElement
   for (const element of copy.querySelectorAll(EDITOR_CHROME)) element.remove()
   for (const element of copy.querySelectorAll('[contenteditable]')) element.setAttribute('contenteditable', 'false')
   copy.style.margin = '0'
   copy.style.boxShadow = 'none'
   return { sheet: copy, width: sheet.offsetWidth }
}

/** The document's opening as one page, cut after enough blocks to overfill a sheet: the thumbnail shows only
 *  the top of it. */
function openingPage(source: DocumintSource): Page {
   const slices: Page['slices'] = []
   let blockCount = 0
   for (const section of source.sections) {
      if (blockCount >= OPENING_BLOCK_COUNT) break
      const blocks = section.blocks.slice(0, OPENING_BLOCK_COUNT - blockCount)
      blockCount += blocks.length
      slices.push({ section, blocks, isSectionStart: true, isSectionEnd: blocks.length === section.blocks.length })
   }
   return { id: 'thumbnail', slices }
}

// #############
// # COMPONENT #
// #############

/** Page 1 of a Documint document, small: a copy of the live editor's first sheet (bands, logo, watermark and
 *  all), or, when no editor pane shows the document, its content rendered the way the Pages panel does. */
export function DocumintPageThumbnail({ source, width, height }: DocumintPageThumbnailProps) {
   const { t } = useLang()
   const slotRef = useRef<HTMLDivElement>(null)

   // The copy lands in a slot of its own over the fallback render, which stays React's and shows through when
   // there is no sheet to copy.
   useEffect(() => {
      const slot = slotRef.current
      if (slot === null) return
      const copied = copyOfFirstSheet()
      if (copied === null) return
      const scaler = document.createElement('div')
      scaler.style.width = `${copied.width}px`
      scaler.style.transformOrigin = '0 0'
      scaler.style.transform = `scale(${width / copied.width})`
      scaler.appendChild(copied.sheet)
      slot.style.background = 'var(--doc-canvas-bg)'
      slot.replaceChildren(scaler)
   }, [width])

   const margins = source.format !== undefined && source.format.kind !== 'infinite'
      ? source.format.margins ?? DEFAULT_A4_MARGINS
      : DEFAULT_A4_MARGINS
   const fallbackHtml = renderPagePreviewHtml(openingPage(source), {
      isFirstPage: true, meta: source.meta, sections: source.sections, accent: source.docAccent, theme: source.docTheme,
      fallbackTitle: t.untitledDoc, imagePlaceholder: true,
   })

   return (
      <div
         className={`relative overflow-hidden rounded-sm shadow-lg ${source.docTheme === 'dark' ? 'doc-dark' : ''}`}
         style={{ width, height, background: 'var(--doc-canvas-bg)', '--doc-accent': source.docAccent } as React.CSSProperties}
         // A thumbnail, never a control: nothing inside it takes focus or a click.
         inert
      >
         <div className="pointer-events-none absolute inset-0">
            <div style={{ width: SHEET_WIDTH_PX, transformOrigin: '0 0', transform: `scale(${width / SHEET_WIDTH_PX})` }}>
               <div
                  className="doc-render"
                  style={{
                     paddingTop:    `${millimetresToPx(margins.top)}px`,
                     paddingRight:  `${millimetresToPx(margins.right)}px`,
                     paddingBottom: `${millimetresToPx(margins.bottom)}px`,
                     paddingLeft:   `${millimetresToPx(margins.left)}px`,
                  }}
                  dangerouslySetInnerHTML={{ __html: fallbackHtml }}
               />
            </div>
         </div>
         <div ref={slotRef} className="pointer-events-none absolute inset-0" />
      </div>
   )
}
