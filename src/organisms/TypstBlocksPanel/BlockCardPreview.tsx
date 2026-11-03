// -- React Imports --
import type { ReactNode } from 'react'

// -- Type Imports --
import type { CatalogCardKind } from '../../lib/typst/blockKinds'

// -- Utils Imports --
import { isActionCardKind, isShapeCardKind } from '../../lib/typst/blockKinds'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { LibraryCardPreview, PathCardPreview, ShapeCardPreview } from './ShapeCardPreview'

// ###########
// # HELPERS #
// ###########

/** Text lines of a paragraph, each as wide as its share of the column. */
function Lines({ widths, variant }: { widths: readonly number[]; variant?: 'tinted' | 'tight' }) {
   return (
      <span className={`preview-lines${variant === undefined ? '' : ` is-${variant}`}`}>
         {widths.map((width, index) => <span key={index} className="preview-line" style={{ width: `${width}%` }} />)}
      </span>
   )
}

/** Rows of a list, a marker before each line. */
function Rows({ widths, marker }: { widths: readonly number[]; marker: (index: number) => ReactNode }) {
   return (
      <span className="preview-rows">
         {widths.map((width, index) => (
            <span key={index} className="preview-row">
               {marker(index)}
               <span className="preview-row-line"><span className="preview-line" style={{ width: `${width}%` }} /></span>
            </span>
         ))}
      </span>
   )
}

function Landscape() {
   return (
      <span className="preview-landscape">
         <span className="preview-sun" />
         <svg viewBox="0 0 120 60" preserveAspectRatio="none"><path d="M0 60 32 30 50 42 72 20 120 46 120 60z" /></svg>
      </span>
   )
}

function CheckMark() {
   return <svg viewBox="0 0 10 10"><path d="M2 5.2 4.1 7.3 8 3" /></svg>
}

// ##############
// # THUMBNAILS #
// ##############

/** How a kind's thumbnail sits in its box: edge to edge, on dark code paper, without vertical padding, pushed
 *  to the bottom, or centered. */
const THUMB_VARIANTS: Partial<Record<CatalogCardKind, string>> = {
   'image':      'is-full-bleed',
   'figure':     'is-full-bleed',
   'code':       'is-dark',
   'raw':        'is-dark',
   'page-break': 'is-flush-vertical',
   'graph':      'is-bottom',
   'math':       'is-centered',
   'library':    'is-side',
}

function PreviewContent({ kind }: { kind: CatalogCardKind }) {
   const { t } = useLang()
   if (isActionCardKind(kind)) return kind === 'library' ? <LibraryCardPreview /> : <PathCardPreview />
   if (isShapeCardKind(kind)) return <ShapeCardPreview kind={kind} />
   switch (kind) {
      case 'paragraph':
         return <Lines widths={[100, 97, 99, 94, 58]} />
      case 'heading':
         return (
            <>
               <span className="preview-heading">{t.typstPreviewHeading}</span>
               <span className="preview-heading-caption">{t.typstPreviewHeadingCaption}</span>
            </>
         )
      case 'quote':
         return (
            <span className="preview-quote">
               <span className="preview-quote-body"><Lines widths={[100, 88, 62]} /></span>
               <span className="preview-quote-source"><span className="preview-line" /></span>
            </span>
         )
      case 'callout':
         return (
            <span className="preview-callout">
               <span className="preview-callout-badge">i</span>
               <Lines widths={[92, 74, 84]} variant="tinted" />
            </span>
         )
      case 'list':
         return <Rows widths={[100, 80, 90, 66]} marker={() => <span className="preview-bullet" />} />
      case 'checklist':
         return (
            <Rows
               widths={[70, 92, 80, 60]}
               marker={index => index === 0
                  ? <span className="preview-checkbox is-checked"><CheckMark /></span>
                  : <span className="preview-checkbox" />}
            />
         )
      case 'grid-row':
         return (
            <span className="preview-split">
               <span className="preview-cell"><Landscape /></span>
               <span className="preview-cell"><Lines widths={[100, 88, 95, 62]} /></span>
            </span>
         )
      case 'columns':
         return (
            <span className="preview-split">
               <Lines widths={[100, 92, 97, 88, 64]} />
               <Lines widths={[100, 88, 95, 80, 56]} />
            </span>
         )
      case 'repeat':
         return (
            <span className="preview-repeat">
               <span className="preview-repeat-bracket" />
               <span className="preview-repeat-copies">
                  {[86, 64, 76].map((width, index) => (
                     <span key={index} className="preview-repeat-copy"><span className="preview-line" style={{ width: `${width}%` }} /></span>
                  ))}
               </span>
            </span>
         )
      case 'placed':
         return (
            <span className="preview-placed">
               <Lines widths={[100, 96, 99, 92, 97, 60]} />
               <span className="preview-anchor-tick" />
               <span className="preview-stamp">{t.typstPreviewStamp}</span>
            </span>
         )
      case 'page-break':
         return (
            <span className="preview-page-break">
               <span className="preview-sheet is-end"><Lines widths={[96, 54]} variant="tight" /></span>
               <span className="preview-break-rule" />
               <span className="preview-sheet is-start"><Lines widths={[100, 82]} variant="tight" /></span>
            </span>
         )
      case 'divider':
         return (
            <span className="preview-divider">
               <span className="preview-line" />
               <span className="preview-section-mark">{'\u00a7'}</span>
               <span className="preview-line" />
            </span>
         )
      case 'slot':
         return (
            <>
               <span className="preview-slot">
                  <span className="preview-caret" />
                  <span className="preview-slot-placeholder">{t.typstPreviewSlot}</span>
               </span>
               <Lines widths={[100, 72]} variant="tight" />
            </>
         )
      case 'page-number':
         return (
            <span className="preview-page-number">
               <span className="preview-footer-rule" />
               <span className="preview-footer-row">
                  <Lines widths={[70, 46]} variant="tight" />
                  <span className="preview-folio">{t.typstPreviewPageNumber}</span>
               </span>
            </span>
         )
      case 'image':
         return <Landscape />
      case 'figure':
         return (
            <span className="preview-figure">
               <Landscape />
               <span className="preview-caption"><b>{t.typstPreviewFigureNumber}</b> {t.typstPreviewFigureCaption}</span>
            </span>
         )
      case 'table':
         return (
            <span className="preview-table">
               <span className="preview-table-row is-head"><span>{t.typstPreviewTableSegment}</span><span>{t.typstPreviewTableRevenue}</span></span>
               <span className="preview-table-row"><span>{t.typstPreviewTableFirst}</span><span>4.2M</span></span>
               <span className="preview-table-row"><span>{t.typstPreviewTableSecond}</span><span>2.6M</span></span>
               <span className="preview-table-row"><span>{t.typstPreviewTableThird}</span><span>1.1M</span></span>
            </span>
         )
      case 'graph':
         return (
            <span className="preview-bars">
               <span style={{ height: '34%' }} />
               <span style={{ height: '54%' }} />
               <span style={{ height: '74%' }} />
               <span style={{ height: '92%' }} />
               <span className="is-accent" style={{ height: '100%' }} />
            </span>
         )
      case 'diagram':
         return (
            <svg className="preview-diagram" viewBox="0 0 118 52">
               <rect className="preview-node" x="2" y="17" width="32" height="18" rx="3" />
               <rect className="preview-node is-accent" x="80" y="3" width="34" height="17" rx="3" />
               <rect className="preview-node" x="80" y="32" width="34" height="17" rx="3" />
               <path className="preview-node-text" d="M8 24h20M8 29h13M86 9.5h22M86 14h14M86 38.5h22M86 43h16" />
               <path className="preview-edge" d="M34 26H56V11.5H77M56 26V40.5H77M74 8.5l3 3-3 3M74 37.5l3 3-3 3" />
            </svg>
         )
      case 'math':
         return (
            <span className="preview-math">
               <span className="preview-sum">
                  <span className="preview-limit">n</span>
                  <span className="preview-sum-sign">{'\u2211'}</span>
                  <span className="preview-limit">i=1</span>
               </span>
               <span className="preview-math-term">x<sub>i</sub></span>
            </span>
         )
      case 'code':
         return (
            <span className="preview-code">
               <span className="preview-code-tag">python</span>
               <span className="preview-keyword">def</span> <span className="preview-name">total</span>(rows):<br />
               {'\u00a0\u00a0'}s = <span className="preview-number">0</span><br />
               {'\u00a0\u00a0'}<span className="preview-keyword">for</span> r <span className="preview-keyword">in</span> rows:<br />
               {'\u00a0\u00a0\u00a0\u00a0'}s += r.value<br />
               {'\u00a0\u00a0'}<span className="preview-keyword">return</span> s
            </span>
         )
      case 'raw':
         return (
            <span className="preview-code">
               <span className="preview-keyword">#let</span> <span className="preview-name">total</span> = sum(rows)<br />
               <span className="preview-keyword">#for</span> r <span className="preview-keyword">in</span> rows [<br />
               {'\u00a0\u00a0'}<span className="preview-content">[#r.name]</span>: #r.value<br />
               ]
            </span>
         )
   }
}

// #############
// # COMPONENT #
// #############

/** A catalog card's miniature of its block on paper. Decorative: the card's name says what it is. */
export function BlockCardPreview({ kind }: { kind: CatalogCardKind }) {
   const variant = THUMB_VARIANTS[kind]
   return (
      <span className={`catalog-thumb${variant === undefined ? '' : ` ${variant}`}`} aria-hidden="true">
         <PreviewContent kind={kind} />
      </span>
   )
}
