// -- Type Imports --
import type { DocumintCatalogType } from '../../lib/documintCatalog/entries'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { BlockCardPreview } from '../TypstBlocksPanel/BlockCardPreview'
import { CatalogThumb } from '../../molecules/CatalogCard/CatalogThumb'
import { Landscape, Lines } from '../../molecules/CatalogCard/previewParts'

// ###########
// # HELPERS #
// ###########

const CALLOUT_TONE_COLORS = ['#2563eb', '#16a34a', '#d97706', '#e11d48']

/** The thumbnail of a type the Documint catalog draws itself: the Typst catalog has no card for it, or its card differs. */
function DocumintOnlyPreview({ type }: { type: 'h3' | 'h4' | 'callout' | 'container' | 'hr' | 'graph' | 'math' }) {
   const { t } = useLang()
   switch (type) {
      case 'h3':
         return (
            <CatalogThumb>
               <span className="preview-heading">{t.documintPreviewH3}</span>
               <Lines widths={[100, 64]} variant="tight" />
            </CatalogThumb>
         )
      case 'h4':
         return (
            <CatalogThumb>
               <span className="preview-heading is-h4">{t.documintPreviewH4}</span>
               <Lines widths={[100, 78, 52]} variant="tight" />
            </CatalogThumb>
         )
      case 'callout':
         return (
            <CatalogThumb>
               <span className="preview-callout is-bar">
                  <Lines widths={[92, 74, 84]} variant="tinted" />
                  <span className="preview-tones">
                     {CALLOUT_TONE_COLORS.map(color => <i key={color} style={{ background: color }} />)}
                  </span>
               </span>
            </CatalogThumb>
         )
      case 'container':
         return (
            <CatalogThumb>
               <span className="preview-split is-ratio">
                  <span className="preview-cell"><Lines widths={[100, 88, 95, 62]} /></span>
                  <span className="preview-ratio" />
                  <span className="preview-cell"><Landscape /></span>
               </span>
            </CatalogThumb>
         )
      case 'hr':
         return (
            <CatalogThumb>
               <span className="preview-hr">
                  <Lines widths={[100, 62]} variant="tight" />
                  <span className="preview-rule" />
                  <Lines widths={[100, 74]} variant="tight" />
               </span>
            </CatalogThumb>
         )
      case 'graph':
         return (
            <CatalogThumb variant="is-bottom">
               <span className="preview-chart">
                  <span className="preview-bars">
                     <span style={{ height: '34%' }} />
                     <span style={{ height: '54%' }} />
                     <span style={{ height: '74%' }} />
                     <span style={{ height: '92%' }} />
                     <span className="is-accent" style={{ height: '100%' }} />
                  </span>
                  <svg className="preview-trend" viewBox="0 0 100 40" preserveAspectRatio="none"><polyline points="8,30 28,22 50,15 72,9 92,4" /></svg>
               </span>
            </CatalogThumb>
         )
      case 'math':
         return (
            <CatalogThumb variant="is-centered">
               <span className="preview-tag">{t.blockMathLangLatex}</span>
               <span className="preview-math">
                  <span className="preview-sum">
                     <span className="preview-limit">n</span>
                     <span className="preview-sum-sign">{'\u2211'}</span>
                     <span className="preview-limit">i=1</span>
                  </span>
                  <span className="preview-math-term">x<sub>i</sub></span>
               </span>
            </CatalogThumb>
         )
   }
}

// #############
// # COMPONENT #
// #############

/** A Documint catalog card's miniature on paper. The types the Typst catalog also has reuse its preview as it is. */
export function DocumintCardPreview({ type }: { type: DocumintCatalogType }) {
   switch (type) {
      case 'p':         return <BlockCardPreview kind="paragraph" />
      case 'quote':     return <BlockCardPreview kind="quote" />
      case 'list':      return <BlockCardPreview kind="list" />
      case 'checklist': return <BlockCardPreview kind="checklist" />
      case 'image':     return <BlockCardPreview kind="image" />
      case 'table':     return <BlockCardPreview kind="table" />
      case 'diagram':   return <BlockCardPreview kind="diagram" />
      case 'code':      return <BlockCardPreview kind="code" />
      default:          return <DocumintOnlyPreview type={type} />
   }
}
