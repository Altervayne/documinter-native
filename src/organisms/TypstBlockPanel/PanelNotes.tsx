/*
 * The notes closing the Block panel, under its sections: what a node is tied to and where it lives. A placed item
 * moving with the text names the block it moves with; a grid and a page number say how they behave; filled page
 * template content says what its lock holds, that a band is read-only there, and after a refused Delete where
 * template content is edited; then Lives on, and for template content that a change applies to every page using it.
 */

// -- Icon Imports --
import { Anchor, Columns2, FileDigit, Grid2x2, LayoutTemplate, Lock, Rows3, TriangleAlert } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { effectiveLock, isBandContent } from '../../lib/typst/editPermissions'
import { findNode } from '../../lib/typst/model/nodeIndex'
import { nodeHome } from '../../lib/typst/nodeHome'
import { anchorInfo } from '../../lib/typst/placedFrameWords'

// -- Component Imports --
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { TypstPanelNote } from '../../molecules/TypstPanelNote'

// -- Type Imports --
import type { NodeHome } from '../../lib/typst/nodeHome'
import type { FlowNode } from '../../lib/typst/model/types'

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
   const home = isFlowItem ? null : nodeHome(document, node.id)
   const lock = isFilled ? effectiveLock(document, node.id) : null

   return (
      <div className="flex flex-col gap-3 px-3 py-3">
         {anchor !== null && (
            <TypstPanelNote icon={<Anchor size={13} />}>{t.typstPlacedMovesWith.replace('{name}', () => anchor.name)}</TypstPanelNote>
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
