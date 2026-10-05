/*
 * Chrome over a page for the nodes that hold nothing yet: a dashed placeholder over the blank line or box each one
 * keeps, naming its kind and how to fill it, or showing the text a slot's builder set as its placeholder. Never
 * printed, and transparent to the pointer, so a click still reaches the node's region under it. Typst boxes a line
 * from its cap height to its baseline, tighter than a screen line, so the placeholder fills the padded region less a
 * small inset to keep its label legible, cut to the page so a box at the paper's edge (a band's image) never shows
 * past it.
 */

// -- Type Imports --
import type { EmptyNodeMark } from '../lib/typst/emptyNodeMarks'

// -- Lib / Context Imports --
import { blockKindLabel } from '../lib/typst/blockKinds'
import { boxOnPage, paddedRegionBox } from '../lib/typst/svgMetrics'
import { useLang } from '../contexts/LangContext'

interface TypstEmptyNodeMarksProps {
   marks:        readonly EmptyNodeMark[]
   scale:        number
   pageWidthPt:  number
   pageHeightPt: number
}

// Pixels between the region's padded box (where its selection ring sits) and the placeholder.
const PLACEHOLDER_INSET_PX = 2

export function TypstEmptyNodeMarks({ marks, scale, pageWidthPt, pageHeightPt }: TypstEmptyNodeMarksProps) {
   const { t } = useLang()
   return (
      <>
         {marks.map((mark, index) => {
            const padded = paddedRegionBox(mark.region, scale)
            const box = boxOnPage({
               left:   padded.left + PLACEHOLDER_INSET_PX,
               top:    padded.top + PLACEHOLDER_INSET_PX,
               width:  Math.max(0, padded.width - PLACEHOLDER_INSET_PX * 2),
               height: Math.max(0, padded.height - PLACEHOLDER_INSET_PX * 2),
            }, pageWidthPt * scale, pageHeightPt * scale)
            const template = mark.opensEditor ? t.typstEmptyNode : t.typstEmptyNodePlain
            const kindLabel = mark.kind === 'cell' ? t.typstEmptyCell : blockKindLabel(mark.kind, t)
            const label = mark.placeholder ?? (mark.choosesFile ? t.typstEmptyImage : template.replace('{kind}', () => kindLabel))
            return (
               <div
                  key={`${mark.nodeId}:${index}`}
                  data-empty-node={mark.nodeId}
                  aria-hidden="true"
                  className="typst-empty-placeholder"
                  style={box}
               >
                  <span>{label}</span>
               </div>
            )
         })}
      </>
   )
}
