// -- Type Imports --
import type { FlowNode, NodeId } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { findCell, walkNodes } from '../lib/typst/model/nodeIndex'
import { typstNodeLabel } from '../lib/typst/nodeLabel'
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// #############
// # CONSTANTS #
// #############

const PREVIEW_LENGTH = 40

// A nested row steps in by this much per level, so a grid cell's content reads as inside its grid.
const INDENT_PX = 12

// ###########
// # HELPERS #
// ###########

/** A short plain-text preview of a node, or '' when it holds no text. */
function nodePreview(node: FlowNode): string {
   switch (node.kind) {
      case 'block': return (node.richText ?? node.items?.[0]?.richText ?? []).map(run => run.text).join('').slice(0, PREVIEW_LENGTH)
      case 'title': return node.text.slice(0, PREVIEW_LENGTH)
      case 'slot':  return node.richText.map(run => run.text).join('').slice(0, PREVIEW_LENGTH)
      case 'raw':   return node.source.split('\n')[0].slice(0, PREVIEW_LENGTH)
      default:      return ''
   }
}

// #############
// # COMPONENT #
// #############

/** The Structure panel of a Typst document: every node of the main flow in reading order, nested nodes
 *  indented under their grid, columns or placed parent. A click selects the node on the page (a node that
 *  prints nothing yet, an empty paragraph, is reachable here); a double-click opens its editor window. */
export function TypstStructureList() {
   const { t } = useLang()
   const editing = useTypstEditing()
   const rows: { node: FlowNode; depth: number }[] = []
   walkNodes(editing.document.flow, { kind: 'flow' }, [], 'flow', location => {
      // A cell id sits between a grid and its content, so a cell's content is two ancestors deeper.
      rows.push({ node: location.node, depth: location.ancestors.filter(id => findCell(editing.document, id) === null).length })
   })

   function openEditor(nodeId: NodeId, anchor: HTMLElement): void {
      editing.openEditor({ nodeId, anchorRect: anchor.getBoundingClientRect() })
   }

   return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2">
         <div className="px-2 pb-1 text-[0.65rem] font-semibold uppercase tracking-wider text-muted/60">{t.typstStructureFlow}</div>
         {rows.map(({ node, depth }) => {
            const preview = nodePreview(node)
            const isSelected = editing.selectedId === node.id
            const canEdit = node.kind === 'block' || node.kind === 'raw'
            return (
               <button
                  key={node.id}
                  type="button"
                  onClick={() => editing.select(node.id)}
                  onDoubleClick={event => { if (canEdit) openEditor(node.id, event.currentTarget) }}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs transition-colors cursor-pointer ${
                     isSelected ? 'bg-accent/10 text-accent' : 'text-text/80 hover:bg-border/50 hover:text-text'
                  }`}
                  style={{ paddingLeft: 8 + depth * INDENT_PX }}
               >
                  <span className="shrink-0 font-medium">{typstNodeLabel(node, t)}</span>
                  <span className={`min-w-0 flex-1 truncate ${preview === '' ? 'italic text-muted/50' : 'text-muted'}`}>
                     {preview === '' ? t.typstStructureEmptyText : preview}
                  </span>
               </button>
            )
         })}
      </div>
   )
}
