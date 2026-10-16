/*
 * The notes closing the Block panel, under its sections: what a node is tied to and where it lives. A placed item
 * moving with the text names the block it moves with, and one of a repeat's template says it moves in every copy; a
 * grid and a page number say how they behave; filled page
 * template content says what its lock holds, that a band is read-only there, and after a refused Delete where
 * template content is edited; then Lives on, and for template content that a change applies to every page using it.
 * A node of a repeat's template gets its line under the panel's header instead (CopyStatusLine): an edit applies to
 * every copy, and which copy was picked.
 */

// -- Icon Imports --
import { Anchor, Columns2, FileDigit, Grid2x2, LayoutTemplate, Lock, Repeat, Rows3, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { effectiveLock, isBandContent } from '../../lib/typst/editPermissions'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { nodeHome } from '../../lib/typst/nodeHome'
import { ownRepeatSource } from '../../lib/typst/model/pressScope'
import { anchorInfo } from '../../lib/typst/placedFrameWords'
import { copyStatusOf, copyStatusText, templateHolderOf, treeStatusText } from '../../lib/typst/press/repeatChrome'

// -- Component Imports --
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'

// -- Type Imports --
import type { NodeHome } from '../../lib/typst/nodeHome'
import type { FlowNode, NodeId } from '../../lib/typst/model/types'

// #############
// # COMPONENT #
// #############

export function PanelNotes({ node, isFilled }: { node: FlowNode; isFilled: boolean }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const { document } = editing
   const location = findNode(document, node.id)
   const isFlowItem = node.kind === 'placed' && location?.region === 'flow'
   const isTemplateContent = location !== null && location.region !== 'flow'
   // A placed item that moves with the text says where it lives through its anchor.
   const anchor = isFlowItem ? anchorInfo(document, node.id, t) : null
   const holder = isFlowItem ? templateHolderOf(document, node.id) : null
   const templateArray = holder === null ? null : ownRepeatSource(holder)?.array ?? null
   const home = isFlowItem ? null : nodeHome(document, node.id)
   const lock = isFilled ? effectiveLock(document, node.id) : null

   return (
      <div className="flex flex-col gap-3 px-3 py-3">
         {anchor !== null && (
            <TypstPanelNote icon={<Anchor size={13} />}>{t.typstPlacedMovesWith.replace('{name}', () => anchor.name)}</TypstPanelNote>
         )}
         {templateArray !== null && (
            <TypstPanelNote icon={<Repeat size={13} />}>
               <span data-template-item-note="">{t.typstInsideTemplateNote.replace('{array}', () => templateArray)}</span>
            </TypstPanelNote>
         )}
         {!isFilled && node.kind === 'grid' && <TypstPanelNote icon={<Columns2 size={13} />}>{t.typstGridNote}</TypstPanelNote>}
         {!isFilled && node.kind === 'pageNumber' && <TypstPanelNote icon={<FileDigit size={13} />}>{t.typstPageNumberNote}</TypstPanelNote>}
         {lock !== null && (
            <TypstPanelNote icon={<Lock size={13} />}>{lock === 'locked' ? t.typstTemplateLockedNote : t.typstTemplatePositionNote}</TypstPanelNote>
         )}
         {isFilled && isBandContent(document, node.id) && <TypstPanelNote icon={<Lock size={13} />}>{t.typstTemplateBandNote}</TypstPanelNote>}
         {isFilled && editing.deleteRefused === node.id && (
            <TypstPanelNote icon={<TriangleAlert size={13} />} tone="warning">{t.typstTemplateDeleteRefused}</TypstPanelNote>
         )}
         {home !== null && <LivesOnField home={home} />}
         {!isFilled && isTemplateContent && <TypstPanelNote icon={<LayoutTemplate size={13} />}>{t.typstTemplateAppliesNote}</TypstPanelNote>}
      </div>
   )
}

/** The line under the header for a node of a repeat's template: "Edits apply to all 6 copies. This copy: Reliure
 *  Ferrand, item 3 of 6." The copy is the one picked on the page, else the first that prints. Nothing while no copy
 *  prints. A table picked in a line of its tree says it at every level: "Edits apply to all 14 rows, at every level.
 *  This row: Sewn text block, 1.2, level 2." */
export function CopyStatusLine({ nodeId }: { nodeId: NodeId }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const status = copyStatusOf(editing.document, nodeId, editing.selectedCopy ?? null)
   const treeText = treeStatusText(editing.document, nodeId, editing.selectedCopy ?? null, t)
   const text = treeText ?? (status === null ? null : copyStatusText(status, t))
   if (text === null) return null
   return (
      <div data-copy-status="" className="flex shrink-0 items-center gap-1.5 border-b border-border bg-control px-3 py-1.5 text-[11.5px] leading-4 text-muted">
         <Repeat size={13} className="shrink-0 text-data" />
         <span>{text}</span>
      </div>
   )
}

function LivesOnField({ home }: { home: NodeHome }) {
   const { t } = useLang()
   const icon = home.kind === 'template' ? <LayoutTemplate size={13} /> : home.kind === 'cell' ? <Grid2x2 size={13} /> : <Rows3 size={13} />
   const text = home.kind === 'template'
      ? t.typstBlockLivesOnTemplate.replace('{name}', home.masterName)
      : home.kind === 'cell' ? t.typstBlockLivesOnCell : t.typstBlockLivesOnFlow
   return (
      <TypstInspectorField label={t.typstBlockLivesOn}>
         <div className="flex items-center gap-1.5 text-xs text-text">
            <span className="shrink-0 text-muted">{icon}</span>
            <span className="min-w-0 truncate">{text}</span>
         </div>
      </TypstInspectorField>
   )
}
