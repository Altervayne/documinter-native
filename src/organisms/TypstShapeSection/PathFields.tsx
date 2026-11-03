// -- Type Imports --
import type { PathShape, PlacedNode } from '../../lib/typst/model/types'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Icon Imports --
import { PenTool } from 'lucide-react'

// -- Utils Imports --
import { formatSize } from '../../lib/lengthUnits'
import { lengthToPt, PT_PER_MM } from '../../lib/typst/pageContentArea'

// -- Component Imports --
import { Button } from '../../atoms/Button'

/** A path's last row: how many points it has, whether it is closed, and its frame, which is its curve's bounds; then
 *  Edit points, which enters point editing. */
export function PathFields({ node, shape }: { node: PlacedNode; shape: PathShape }) {
   const { t } = useLang()
   const format = useLengthFormat()
   const widthMm = node.width === undefined ? 0 : lengthToPt(node.width) / PT_PER_MM
   const heightMm = node.height === undefined ? 0 : lengthToPt(node.height) / PT_PER_MM
   const info = (shape.closed ? t.typstShapePathInfoClosed : t.typstShapePathInfoOpen)
      .replace('{count}', String(shape.nodes.length))
      .replace('{size}', () => formatSize(widthMm, heightMm, format))
   return (
      <div data-path-info="" className="flex min-w-0 flex-col gap-1">
         <span className="text-[11px] leading-snug text-muted">{info}</span>
         <Button variant="default" size="sm" disabled className="disabled:cursor-default disabled:opacity-50 disabled:hover:bg-control">
            <PenTool size={13} />{t.typstShapeEditPoints}
         </Button>
      </div>
   )
}
