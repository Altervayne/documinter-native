/*
 * Chrome over a page for the nodes that hold nothing yet: a dashed placeholder over the blank line or box each one
 * keeps, naming its kind and how to fill it. Never printed, and transparent to the pointer, so a click still
 * reaches the node's region under it. Typst boxes a line from its cap height to its baseline, tighter than a
 * screen line, so the placeholder fills the padded region less a small inset to keep its label legible.
 */

// -- Type Imports --
import type { EmptyNodeMark } from '../lib/typst/emptyNodeMarks'

// -- Lib / Context Imports --
import { blockKindLabel } from '../lib/typst/blockKinds'
import { paddedRegionBox } from '../lib/typst/svgMetrics'
import { useLang } from '../contexts/LangContext'

interface TypstEmptyNodeMarksProps {
   marks: readonly EmptyNodeMark[]
   scale: number
}

// Pixels between the region's padded box (where its selection ring sits) and the placeholder.
const PLACEHOLDER_INSET_PX = 2

export function TypstEmptyNodeMarks({ marks, scale }: TypstEmptyNodeMarksProps) {
   const { t } = useLang()
   return (
      <>
         {marks.map((mark, index) => {
            const box = paddedRegionBox(mark.region, scale)
            const template = mark.opensEditor ? t.typstEmptyNode : t.typstEmptyNodePlain
            const kindLabel = mark.kind === 'cell' ? t.typstEmptyCell : blockKindLabel(mark.kind, t)
            const label = mark.choosesFile ? t.typstEmptyImage : template.replace('{kind}', () => kindLabel)
            return (
               <div
                  key={`${mark.nodeId}:${index}`}
                  data-empty-node={mark.nodeId}
                  aria-hidden="true"
                  className="typst-empty-placeholder"
                  style={{
                     left:   box.left + PLACEHOLDER_INSET_PX,
                     top:    box.top + PLACEHOLDER_INSET_PX,
                     width:  Math.max(0, box.width - PLACEHOLDER_INSET_PX * 2),
                     height: Math.max(0, box.height - PLACEHOLDER_INSET_PX * 2),
                  }}
               >
                  <span>{label}</span>
               </div>
            )
         })}
      </>
   )
}
