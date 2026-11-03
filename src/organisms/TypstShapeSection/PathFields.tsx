// -- Type Imports --
import type { PathShape, PlacedNode } from '../../lib/typst/model/types'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Icon Imports --
import { Circle, PenTool, Square, Trash2 } from 'lucide-react'

// -- Utils Imports --
import { formatSize } from '../../lib/lengthUnits'
import { canResize } from '../../lib/typst/editPermissions'
import { editedPath, PATH_NODES_MIN, removePathNode, setPathNodeSmooth } from '../../lib/typst/model/pathModel'
import { placedPathOf, setPlacedPath } from '../../lib/typst/model/placedOperations'
import { typstPropertyUndoKind } from '../../lib/typst/model/undoKinds'
import { lengthToPt, PT_PER_MM } from '../../lib/typst/pageContentArea'
import { canvasModeOf } from '../../lib/typst/templateMode'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

type PointKind = 'corner' | 'smooth'

const POINT_ICON_SIZE = 13

/** A path's last row: how many points it has, whether it is closed, and its frame, which is its curve's bounds; then
 *  Edit points, which enters point editing, or while points are edited the point group of the point picked. */
export function PathFields({ node, shape }: { node: PlacedNode; shape: PathShape }) {
   const { t } = useLang()
   const format = useLengthFormat()
   const editing = useTypstEditing()
   const widthMm = node.width === undefined ? 0 : lengthToPt(node.width) / PT_PER_MM
   const heightMm = node.height === undefined ? 0 : lengthToPt(node.height) / PT_PER_MM
   const info = (shape.closed ? t.typstShapePathInfoClosed : t.typstShapePathInfoOpen)
      .replace('{count}', String(shape.nodes.length))
      .replace('{size}', () => formatSize(widthMm, heightMm, format))
   const isEditingPoints = editing.pen === 'editing' && editing.selectedId === node.id
   const canEditPoints = canResize(editing.document, node.id, canvasModeOf(editing.templateMode))
   return (
      <>
         <div data-path-info="" className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] leading-snug text-muted">{info}</span>
            {!isEditingPoints && (
               <Button
                  variant="default"
                  size="sm"
                  disabled={!canEditPoints}
                  onClick={() => editing.setPen('editing')}
                  className="disabled:cursor-default disabled:opacity-50 disabled:hover:bg-control"
               >
                  <PenTool size={13} />{t.typstShapeEditPoints}
               </Button>
            )}
         </div>
         {isEditingPoints && editing.selectedPoint !== null && (
            <PointGroup node={node} shape={shape} index={editing.selectedPoint} />
         )}
      </>
   )
}

/** The point picked in point editing: which point of how many, its Corner or Smooth type, and Delete point, which
 *  keeps the path joined and is off at two points. Each change is one undo step. */
function PointGroup({ node, shape, index }: { node: PlacedNode; shape: PathShape; index: number }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const point = shape.nodes[index]
   if (point === undefined) return null

   /** Commits an edit of the path's nodes as one undo step; false when it changed nothing. */
   function commitEdit(edit: (current: PathShape) => PathShape | null): boolean {
      const path = placedPathOf(node)
      const edited = path === null ? null : editedPath(path, edit)
      if (edited === null) return false
      const touched = editing.commit(typstPropertyUndoKind(node.id, 'shape'), document => setPlacedPath(document, node.id, edited), { coalesce: false })
      return touched.length > 0
   }

   return (
      <div data-point-group="" className="flex min-w-0 flex-col gap-3">
         <div data-point-title="" className="text-[10.5px] leading-none font-semibold tracking-wider text-muted uppercase">
            {t.typstShapePointOf.replace('{index}', String(index + 1)).replace('{count}', String(shape.nodes.length))}
         </div>
         <TypstInspectorField label={t.typstShapePointType}>
            <SegmentedIconToggle<PointKind>
               options={[
                  { value: 'corner', label: t.typstShapePointCorner, icon: <Square size={POINT_ICON_SIZE} /> },
                  { value: 'smooth', label: t.typstShapePointSmooth, icon: <Circle size={POINT_ICON_SIZE} /> },
               ]}
               value={point.smooth === true ? 'smooth' : 'corner'}
               onChange={kind => commitEdit(current => setPathNodeSmooth(current, index, kind === 'smooth'))}
               ariaLabel={t.typstShapePointType}
            />
         </TypstInspectorField>
         <div className="flex min-w-0 items-center gap-2.5">
            <Button
               variant="ghost"
               size="sm"
               disabled={shape.nodes.length <= PATH_NODES_MIN}
               onClick={() => {
                  if (commitEdit(current => removePathNode(current, index))) editing.selectPoint(null)
               }}
               className="shrink-0 disabled:cursor-default disabled:opacity-50"
            >
               <Trash2 size={13} />{t.typstShapeDeletePoint}
            </Button>
            <span className="text-[11px] leading-snug text-muted">{t.typstShapeDeletePointHelp}</span>
         </div>
      </div>
   )
}
