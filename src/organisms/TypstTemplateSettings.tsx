/*
 * The Block panel of a page template itself, shown in template mode with nothing selected: its name in the header,
 * renamed in place, then the Paper section (paper and orientation), the Margins section (the four margins every
 * page shares and where the text starts on the first page, from the paper's top edge) and Used by. The sections
 * collapse as the Block panel's do. Each field is one undo step through the master operations. A paper change keeps
 * the margins; when they leave little room for text on the new paper, a warning under them offers the margins
 * scaled to the paper, and marks Margins while it is collapsed.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { FileText, LayoutTemplate, RectangleHorizontal, RectangleVertical, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { PageMargins } from '../lib/format'
import type { NodeId } from '../lib/typst/model/types'
import type { BlockPanelFolds } from '../hooks/useBlockPanelFolds'
import type { Orientation } from '../lib/typst/paperCatalog'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { findMaster } from '../lib/typst/model/nodeIndex'
import { setFirstContentTop } from '../lib/typst/model/masters'
import { masterShape, renameMaster, setMasterMargins, setMasterOrientation } from '../lib/typst/model/templateOperations'
import { typstMasterUndoKind } from '../lib/typst/model/undoKinds'
import { lengthToPt, ptToMm } from '../lib/typst/pageContentArea'
import { formatMillimetres, pageOrientation, pageSizeMm } from '../lib/typst/paperCatalog'
import { isTextRoomSmall, scaledMargins, textRoomMm } from '../lib/typst/paperMargins'
import { pagesUsing, usedByText } from '../lib/typst/templateMode'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { NumberField } from '../atoms/NumberField'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstEditableName } from '../molecules/TypstEditableName'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstPanelNote } from '../molecules/TypstPanelNote'
import { TypstPanelSection } from '../molecules/TypstPanelSection'
import { TypstTemplatePaperField } from './TypstTemplatePaperField'

// #############
// # CONSTANTS #
// #############

const MARGIN_MAX_MM = 100

// #############
// # COMPONENT #
// #############

interface TypstTemplateSettingsProps {
   masterId: NodeId
   /** The Block panel's collapsed sections. */
   folds:    BlockPanelFolds
}

export function TypstTemplateSettings({ masterId, folds }: TypstTemplateSettingsProps) {
   const { t, lang } = useLang()
   const editing = useTypstEditing()
   const master = findMaster(editing.document, masterId)
   if (master === null) return null

   const page = masterShape(master)
   const paperSize = pageSizeMm(page)
   const textRoom = textRoomMm(paperSize, master.margins)

   const firstTop = master.firstContentTop === undefined ? master.margins.top : ptToMm(lengthToPt(master.firstContentTop))
   const usedBy = usedByText(pagesUsing((editing.canvasFacts?.pageMasterIds ?? []).map(id => ({ id })), masterId), {
      page:  t.typstTemplateUsedByPage,
      pages: t.typstTemplateUsedByPages,
   })

   const commitMargin = (side: keyof PageMargins, value: number | null): void => {
      if (value === null) return
      editing.commit(typstMasterUndoKind(masterId, 'margins'), document => setMasterMargins(document, masterId, { [side]: value }), { coalesce: false })
   }
   const marginField = (side: keyof PageMargins, label: string) => (
      <TypstInspectorField label={label}>
         <NumberField
            value={master.margins[side]}
            min={0}
            max={MARGIN_MAX_MM}
            step={0.5}
            unit="mm"
            ariaLabel={`${t.typstTemplateMargins}: ${label}`}
            invalidHint={t.fieldNotANumber}
            onCommit={value => commitMargin(side, value)}
            className="w-full"
         />
      </TypstInspectorField>
   )

   const isRoomSmall = isTextRoomSmall(textRoom)
   const section = (id: string, title: string, children: ReactNode, warning = false) => (
      <TypstPanelSection id={id} title={title} collapsed={folds.isCollapsed(id)} onToggle={() => folds.toggle(id)} warning={warning}>
         {children}
      </TypstPanelSection>
   )

   return (
      <div className="flex min-h-0 flex-1 flex-col">
         <div data-panel-header="" className="shrink-0 border-b border-border py-2 pr-2 pl-3">
            <div className="flex items-center gap-1.5 text-[10.5px] leading-[13px] font-semibold tracking-wider text-muted uppercase">
               <LayoutTemplate size={12} className="shrink-0 text-template" />
               <span className="truncate">{t.typstModeTemplate}</span>
            </div>
            <div className="mt-0.5 flex min-w-0">
               <TypstEditableName
                  key={master.name}
                  name={master.name}
                  value={master.name}
                  placeholder={t.typstTemplateName}
                  onCommit={name => editing.commit(typstMasterUndoKind(masterId, 'name'), document => renameMaster(document, masterId, name), { coalesce: false })}
               />
            </div>
         </div>

         <div className="min-h-0 flex-1 overflow-y-auto">
            {section('paper', t.typstTemplatePaper, (
               <>
                  <TypstTemplatePaperField master={master} />
                  <TypstInspectorField label={t.typstTemplateOrientation}>
                     <SegmentedIconToggle<Orientation>
                        options={[
                           { value: 'portrait', label: t.typstTemplatePortrait, icon: <RectangleVertical size={13} /> },
                           { value: 'landscape', label: t.typstTemplateLandscape, icon: <RectangleHorizontal size={13} /> },
                        ]}
                        value={pageOrientation(page)}
                        onChange={orientation => editing.commit(typstMasterUndoKind(masterId, 'orientation'), document => setMasterOrientation(document, masterId, orientation), { coalesce: false })}
                        ariaLabel={t.typstTemplateOrientation}
                     />
                  </TypstInspectorField>
               </>
            ))}

            {section('margins', t.typstTemplateMargins, (
               <>
                  <div className="flex gap-2">
                     {marginField('top', t.typstTemplateMarginTop)}
                     {marginField('bottom', t.typstTemplateMarginBottom)}
                  </div>
                  <div className="flex gap-2">
                     {marginField('left', t.typstTemplateMarginLeft)}
                     {marginField('right', t.typstTemplateMarginRight)}
                  </div>
                  {isRoomSmall && (
                     <TypstPanelNote icon={<TriangleAlert size={12} />} tone="warning">
                        {t.typstPaperSmallRoom
                           .replace('{width}', formatMillimetres(Math.max(0, textRoom.width), lang))
                           .replace('{height}', formatMillimetres(Math.max(0, textRoom.height), lang))}
                        <br />
                        <Button
                           size="sm"
                           className="mt-1.5"
                           onClick={() => editing.commit(typstMasterUndoKind(masterId, 'margins'), document => setMasterMargins(document, masterId, scaledMargins(paperSize)), { coalesce: false })}
                        >
                           {t.typstPaperScaleMargins}
                        </Button>
                     </TypstPanelNote>
                  )}
                  <TypstInspectorField label={t.typstTemplateFirstTop} help={t.typstTemplateFirstTopHelp}>
                     <NumberField
                        value={firstTop}
                        min={0}
                        step={0.5}
                        unit="mm"
                        ariaLabel={t.typstTemplateFirstTop}
                        invalidHint={t.fieldNotANumber}
                        onCommit={value => {
                           if (value === null) return
                           editing.commit(typstMasterUndoKind(masterId, 'firstContentTop'), document => setFirstContentTop(document, masterId, { unit: 'mm', value }), { coalesce: false })
                        }}
                        className="w-full"
                     />
                  </TypstInspectorField>
               </>
            ), isRoomSmall)}

            {usedBy !== null && section('usedBy', t.typstTemplateUsedBy, (
               <div className="flex items-center gap-1.5 text-xs text-text">
                  <FileText size={13} className="shrink-0 text-muted" />
                  <span>{usedBy}</span>
               </div>
            ))}

            <div className="px-3 py-3">
               <TypstPanelNote icon={<LayoutTemplate size={13} />}>{t.typstTemplateAppliesNote}</TypstPanelNote>
            </div>
         </div>
      </div>
   )
}
