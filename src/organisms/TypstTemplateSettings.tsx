/*
 * The Block panel of a page template itself, shown in template mode with nothing selected: its name, paper,
 * orientation, the four margins every page shares, where the text starts on the first page (from the paper's top
 * edge), and the pages that use it. Each field is one undo step through the master operations.
 */

// -- Icon Imports --
import { FileText, LayoutTemplate } from 'lucide-react'

// -- Type Imports --
import type { PageMargins } from '../lib/format'
import type { NodeId, PaperSize } from '../lib/typst/model/types'

// -- Lib / Context Imports --
import { useLang } from '../contexts/LangContext'
import { useTypstEditing } from '../contexts/TypstEditingContext'
import { findMaster } from '../lib/typst/model/nodeIndex'
import { setFirstContentTop } from '../lib/typst/model/masters'
import { renameMaster, setMasterMargins, setMasterOrientation, setMasterPaper } from '../lib/typst/model/templateOperations'
import { typstMasterUndoKind } from '../lib/typst/model/undoKinds'
import { lengthToPt, ptToMm } from '../lib/typst/pageContentArea'
import { pagesUsing, usedByText } from '../lib/typst/templateMode'
import { paperName } from '../lib/typst/templateWords'

// -- Component Imports --
import { NumberField } from '../atoms/NumberField'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../molecules/TypstInspectorField'
import { TypstPanelNote } from '../molecules/TypstPanelNote'

// #############
// # CONSTANTS #
// #############

const PAPERS: readonly PaperSize[] = ['a4', 'a5', 'us-letter']

const MARGIN_MAX_MM = 100

const INPUT_CLASS = 'w-full rounded-md border border-border bg-el px-2 py-1 text-xs text-text outline-none focus:border-accent/60'

// #############
// # COMPONENT #
// #############

export function TypstTemplateSettings({ masterId }: { masterId: NodeId }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const master = findMaster(editing.document, masterId)
   if (master === null) return null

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

   return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
         <div className="shrink-0 border-b border-border px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-wider text-muted/60">
               <LayoutTemplate size={12} className="shrink-0 text-template" />
               <span className="truncate">{t.typstModeTemplate}</span>
            </div>
            <div className="mt-0.5 min-w-0 truncate text-sm font-semibold text-text">{master.name}</div>
         </div>

         <div className="flex flex-col gap-4 px-3 py-3">
            <TypstInspectorField label={t.typstTemplateName}>
               <input
                  key={master.name}
                  type="text"
                  defaultValue={master.name}
                  aria-label={t.typstTemplateName}
                  spellCheck={false}
                  onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}
                  onBlur={event => {
                     const name = event.currentTarget.value
                     editing.commit(typstMasterUndoKind(masterId, 'name'), document => renameMaster(document, masterId, name), { coalesce: false })
                  }}
                  className={INPUT_CLASS}
               />
            </TypstInspectorField>

            <TypstInspectorField label={t.typstTemplatePaper}>
               <SegmentedIconToggle<PaperSize>
                  options={PAPERS.map(paper => ({ value: paper, label: paperName(paper, t) }))}
                  value={master.paper}
                  onChange={paper => editing.commit(typstMasterUndoKind(masterId, 'paper'), document => setMasterPaper(document, masterId, paper), { coalesce: false })}
                  ariaLabel={t.typstTemplatePaper}
               />
            </TypstInspectorField>

            <TypstInspectorField label={t.typstTemplateOrientation}>
               <SegmentedIconToggle<'portrait' | 'landscape'>
                  options={[{ value: 'portrait', label: t.typstTemplatePortrait }, { value: 'landscape', label: t.typstTemplateLandscape }]}
                  value={master.landscape === true ? 'landscape' : 'portrait'}
                  onChange={orientation => editing.commit(typstMasterUndoKind(masterId, 'orientation'), document => setMasterOrientation(document, masterId, orientation), { coalesce: false })}
                  ariaLabel={t.typstTemplateOrientation}
               />
            </TypstInspectorField>

            <TypstInspectorField label={t.typstTemplateMargins}>
               <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                     {marginField('top', t.typstTemplateMarginTop)}
                     {marginField('bottom', t.typstTemplateMarginBottom)}
                  </div>
                  <div className="flex gap-2">
                     {marginField('left', t.typstTemplateMarginLeft)}
                     {marginField('right', t.typstTemplateMarginRight)}
                  </div>
               </div>
            </TypstInspectorField>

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

            {usedBy !== null && (
               <TypstInspectorField label={t.typstTemplateUsedBy}>
                  <div className="flex items-center gap-1.5 text-xs text-text">
                     <FileText size={13} className="shrink-0 text-muted" />
                     <span>{usedBy}</span>
                  </div>
               </TypstInspectorField>
            )}

            <TypstPanelNote icon={<LayoutTemplate size={13} />}>{t.typstTemplateAppliesNote}</TypstPanelNote>
         </div>
      </div>
   )
}
