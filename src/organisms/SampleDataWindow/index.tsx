/*
 * The Sample data window: one sample, edited as a form field by field or as its JSON text, validated against
 * the fields. Every problem is a line linking to its input; keys no field declares can become fields in one
 * step. Text that is not valid JSON never reaches the page: the JSON view applies on blur only what reads as a
 * JSON object. Import reads a file into a new sample, Export writes this one. Opened at a value (an item of an
 * array), its first input takes the focus. A Color value opens the color picker and an Image value the sample
 * images; an Image value naming no sample image is listed with Import it... and Pick an image. An array whose items
 * hold items of their own kind is an outline (`SampleOutline`), numbered as the table printing it numbers it, with
 * its keys listed in the footer and its two warnings (items deeper than four levels, a total that is not its
 * sub-items' sum) counted beside the problems, each with a Show that unfolds, scrolls to and flashes the item. It opens over the left dock, so the page and the copy
 * being edited stay in view.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Library Imports --
import { PopAWindow } from 'react-pop-a-window'

// -- Icon Imports --
import { Braces, CircleCheck, ChevronDown, ChevronUp, Database, Download, ImageOff, Info, LayoutTemplate, Plus, TriangleAlert, Upload } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useSampleWindow } from '../../contexts/SampleWindowContext'
import { useToast } from '../../contexts/ToastContext'
import { useTypstEditing, useTypstEditingActions, useTypstTabState } from '../../contexts/TypstEditingContext'

// -- Lib Imports --
import { shortcutText } from '../../lib/shortcuts/shortcutText'
import { slugify } from '../../lib/text'
import { readJsonText } from '../../lib/typst/model/jsonText'
import { unknownSampleKeys, validateSample } from '../../lib/typst/model/pressData'
import { pressLocaleOf } from '../../lib/typst/model/pressFormat'
import { sampleColorsOf } from '../../lib/typst/press/sampleColors'
import { isValueProblem, problemMessage, sampleTreeProblems, treeProblemMessage } from '../../lib/typst/press/sampleProblems'
import { sampleForm, sampleInputId, stepsKey, stepsOfValuePath } from '../../lib/typst/press/sampleValues'
import { treeNumberingFor } from '../../lib/typst/press/treeFacts'
import { isOutlineEntry } from '../../lib/typst/press/treeOutline'

// -- Hook Imports --
import { usePressActions } from '../../hooks/usePressActions'
import { useSampleImageImport } from '../../hooks/useSampleImageImport'
import { useSampleTreeEdits } from '../../hooks/useSampleTreeEdits'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { HighlightedTextarea } from '../../atoms/HighlightedTextarea'
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { SampleForm } from './SampleForm'
import { cellKey } from './cellTools'
import { FloatingWindowBoundary } from '../errors/FloatingWindowBoundary'

// -- Type Imports --
import type { SampleWindowRequest } from '../../contexts/SampleWindowContext'
import type { T } from '../../lib/i18n'
import type { JsonStep } from '../../lib/typst/model/jsonText'
import type { SampleProblem } from '../../lib/typst/model/pressData'
import type { TreeNumberingFor } from '../../lib/typst/press/sampleTree'
import type { CellTools } from './cellTools'
import type { OutlineReveal } from './SampleOutline'
import type { WindowSize } from 'react-pop-a-window'

// #############
// # CONSTANTS #
// #############

const SIZE: WindowSize = { width: 612, height: 690 }
const TOP = 84
// The window floats over the left dock, so the page's right column and the copy being edited stay in view.
const MARGIN = 8
const INITIAL_POSITION = { top: TOP, left: MARGIN }

// The JSON view fills what the window body leaves below the notice, in both directions, and follows the window's
// resizes. The box carries the border and the fill; the two highlighted layers sit inside it and share the metrics.
const JSON_BOX = 'mt-2.5 min-h-[160px] flex-1 rounded-md border border-border bg-control focus-within:border-accent-fill/60'
const JSON_METRICS = 'font-mono text-[11.5px] leading-[1.6] px-3 py-2.5 whitespace-pre [tab-size:2]'

// #############
// # COMPONENT #
// #############

export function SampleDataWindow() {
   const control = useSampleWindow()
   // A request from outside the workspace (the Export dialog's Show in the sample) opens the window on the problems.
   const { sampleRequest } = useTypstTabState()
   const { requestSample } = useTypstEditingActions()
   const { open } = control
   useEffect(() => {
      if (sampleRequest === null) return
      open(sampleRequest, { problemsOpen: true })
      requestSample(null)
   }, [sampleRequest, requestSample, open])
   if (control.request === null) return null
   return (
      <FloatingWindowBoundary operation="render.typst-press" surface="typst-press" onClose={control.close} resetKey={control.request.serial}>
         <OpenSampleWindow key={control.request.serial} request={control.request} onClose={control.close} />
      </FloatingWindowBoundary>
   )
}

function OpenSampleWindow({ request, onClose }: { request: SampleWindowRequest; onClose: () => void }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = usePressActions()
   const sampleWindow = useSampleWindow()
   const { showToast } = useToast()
   const imageImport = useSampleImageImport()
   const [openCell, setOpenCell] = useState<string | null>(null)
   const [mode, setMode] = useState<'form' | 'json'>('form')
   const [problemsOpen, setProblemsOpen] = useState(request.problemsOpen ?? false)
   const [jsonDraft, setJsonDraft] = useState<string | null>(null)
   const [isReading, setIsReading] = useState(false)
   const [reveal, setReveal] = useState<OutlineReveal | null>(null)
   const treeEdits = useSampleTreeEdits(request.sampleId)

   const press = editing.document.press
   const sample = press?.samples.find(candidate => candidate.id === request.sampleId)
   const isGone = press === undefined || sample === undefined
   useEffect(() => { if (isGone) onClose() }, [isGone, onClose])
   const focus = request.focus
   useEffect(() => {
      if (focus === undefined) return
      const prefix = sampleInputId(request.sampleId, focus)
      // The form mounts with the window, so its inputs exist a frame later.
      const frame = requestAnimationFrame(() => {
         const input = Array.from(document.querySelectorAll<HTMLElement>('input, textarea, button, [data-sample-text]'))
            .find(element => element.id === prefix || element.id.startsWith(`${prefix}.`) || element.id.startsWith(`${prefix}[`))
         if (input === undefined) return
         input.scrollIntoView({ block: 'center' })
         input.focus()
      })
      return () => cancelAnimationFrame(frame)
   }, [focus, request.sampleId])
   if (press === undefined || sample === undefined) return null

   const locale = pressLocaleOf(editing.document.styles)
   const draftRead = jsonDraft === null ? null : readJsonText(jsonDraft)
   const problems = validateSample(press, sample.json)
   const valueProblems = problems.filter(isValueProblem)
   const problemKeys = new Set(valueProblems.map(problem => stepsKey(stepsOfValuePath(problem.path) ?? [])))
   const unknown = unknownSampleKeys(press, sample.json)
   // The outline numbers its items as the table printing the array does: the selected one, else the first.
   const numberingFor: TreeNumberingFor = array => treeNumberingFor(editing.document, array, editing.selectedId)
   const treeProblems = sampleTreeProblems(press, sample.json, numberingFor)
   const hasOutline = mode === 'form' && sampleForm(press, sample.json).some(isOutlineEntry)
   const tools: CellTools = {
      sampleId:   sample.id,
      swatches:   sampleColorsOf(press, sample.json),
      images:     (press.images ?? []).flatMap(image => {
         const src = editing.document.assets[image.asset]?.src
         return src === undefined ? [] : [{ path: image.path, src }]
      }),
      openCell,
      onOpenCell: setOpenCell,
      onImport:   imageImport.open,
   }

   // An outline item to bring into view: it unfolds, is selected, scrolls into view and flashes.
   function revealSteps(steps: readonly JsonStep[]): void {
      setMode('form')
      setReveal(current => ({ steps, serial: (current?.serial ?? 0) + 1 }))
   }

   function focusProblem(path: string): void {
      const steps = stepsOfValuePath(path)
      if (steps === null) return
      revealSteps(steps)
      // The form mounts in this commit when the JSON view was showing, so the input exists a frame later.
      requestAnimationFrame(() => {
         const input = document.getElementById(sampleInputId(request.sampleId, steps))
         if (input === null) return
         input.scrollIntoView({ block: 'center' })
         input.focus()
         if (input instanceof HTMLInputElement) input.select()
      })
   }

   // Import it...: a file read into the sample images lands at the path the value names, and the value takes it.
   function importMissing(problem: Extract<SampleProblem, { kind: 'unknownImage' }>): void {
      const steps = stepsOfValuePath(problem.path)
      imageImport.open(steps === null ? { as: problem.file } : { as: problem.file, assignTo: { sampleId: request.sampleId, steps } })
   }

   // Pick an image: the form shows the value's cell with its picker open.
   function pickForProblem(path: string): void {
      const steps = stepsOfValuePath(path)
      if (steps === null) return
      setMode('form')
      // The form mounts in this commit when the JSON view was showing, so the cell exists a frame later; scrolled to
      // before the picker opens, so the picker is placed beside the cell where it ends up.
      requestAnimationFrame(() => {
         document.getElementById(sampleInputId(request.sampleId, steps))?.scrollIntoView({ block: 'center' })
         setOpenCell(cellKey('image', stepsKey(steps)))
      })
   }

   async function importFile(): Promise<void> {
      setIsReading(true)
      try {
         const result = await actions.importSampleFile(press?.fields.length === 0)
         if (result === 'refused') showToast(t.typstDataImportFailed, { type: 'error' })
         else if (result !== null) sampleWindow.open(result, { problemsOpen: true })
      } finally {
         setIsReading(false)
      }
   }

   return (
      <PopAWindow
         title={t.typstDataSampleWindow.replace('{name}', () => sample.name)}
         icon={<WindowTitleIcon icon={<Database size={15} />} />}
         initialPosition={INITIAL_POSITION}
         initialSize={SIZE}
         bodyClassName="panel-window-body"
         closeLabel={t.blockWindowClose}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={onClose}
      >
         <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-panel-head px-3.5 py-2.5">
            <SegmentedIconToggle<'form' | 'json'>
               options={[
                  { value: 'form', label: t.typstDataForm, icon: <LayoutTemplate size={13} /> },
                  { value: 'json', label: t.typstDataJson, icon: <Braces size={13} /> },
               ]}
               value={mode}
               onChange={next => { setMode(next); setJsonDraft(null); setReveal(null) }}
               ariaLabel={t.typstDataForm}
            />
            <span className="font-mono text-[11px] text-muted">{`${slugify(sample.name) || 'sample'}.json`}</span>
         </div>

         <div className={`min-h-0 flex-1 overflow-y-auto px-3.5 pb-3.5 pt-1 ${mode === 'json' ? 'flex flex-col' : ''}`}>
            {unknown.length > 0 && (
               <div className="mb-0.5 mt-2.5 flex flex-col gap-1.5 rounded-md border border-data/40 bg-data/9 px-2.5 py-2 text-xs leading-[17px] text-text">
                  <div className="flex items-start gap-2">
                     <Info size={13} className="mt-px shrink-0 text-data" />
                     <span>
                        {(unknown.length === 1 ? t.typstDataUnknownKeyOne : t.typstDataUnknownKeys.replace('{count}', String(unknown.length)))
                           .split('{keys}')[0]}
                        {unknown.map((key, index) => (
                           <span key={key}>{index > 0 && ', '}<code className="font-mono text-[11.5px]">{key}</code></span>
                        ))}
                     </span>
                  </div>
                  <Button variant="default" size="sm" className="ml-[21px] self-start" onClick={() => actions.addSampleKeysAsFields(sample.id)}>
                     <Plus size={13} />{press.fields.length === 0 ? t.typstDataCreateFromFile : t.typstDataAddAsFields}
                  </Button>
               </div>
            )}
            {mode === 'form' ? (
               <SampleForm
                  press={press}
                  sample={sample}
                  locale={locale}
                  problemKeys={problemKeys}
                  tools={tools}
                  onWrite={(steps, valueText, gesture) => actions.setSampleValue(sample.id, steps, valueText, gesture)}
                  treeProblems={treeProblems}
                  treeEdits={treeEdits}
                  numberingFor={numberingFor}
                  reveal={reveal}
               />
            ) : (
               <HighlightedTextarea
                  value={jsonDraft ?? sample.json}
                  language="json"
                  ariaLabel={t.typstDataJson}
                  metrics={JSON_METRICS}
                  className={JSON_BOX}
                  onChange={event => setJsonDraft(event.target.value)}
                  onBlur={() => {
                     if (jsonDraft !== null && draftRead?.ok === true && draftRead.value !== null && typeof draftRead.value === 'object' && !Array.isArray(draftRead.value)) {
                        actions.replaceSampleJson(sample.id, jsonDraft)
                        setJsonDraft(null)
                     }
                  }}
               />
            )}
         </div>

         <input {...imageImport.inputProps} />
         <div className="flex shrink-0 flex-col gap-1.5 border-t border-border bg-footer px-3.5 py-2.5 text-xs leading-4">
            {problemsOpen && draftRead === null && (valueProblems.length > 0 || treeProblems.length > 0) && (
               // Capped so a long list scrolls here and leaves the form above most of the window.
               <div data-problem-list className="flex max-h-44 shrink-0 flex-col gap-1.5 overflow-y-auto">
                  {valueProblems.map(problem => (
                     <div key={`${problem.kind}:${problem.path}`} className="ml-[19px] flex flex-col items-start gap-1">
                        <button
                           type="button"
                           onClick={() => focusProblem(problem.path)}
                           className="flex cursor-pointer items-start gap-1.5 self-start text-left font-mono text-[11.5px] leading-4 text-yellow underline decoration-yellow/35 underline-offset-2 hover:decoration-yellow"
                        >
                           {problem.kind === 'unknownImage' && <ImageOff size={13} className="mt-px shrink-0" />}
                           {problemMessage(problem, t)}
                        </button>
                        {problem.kind === 'unknownImage' && (
                           <div className="flex gap-1.5">
                              <Button variant="default" size="sm" onClick={() => importMissing(problem)}><Upload size={12} />{t.typstImportIt}</Button>
                              <Button variant="ghost" size="sm" onClick={() => pickForProblem(problem.path)}>{t.typstPickImage}</Button>
                           </div>
                        )}
                     </div>
                  ))}
                  {treeProblems.map(problem => (
                     <div key={`${problem.kind}:${problem.path}`} className="flex items-start gap-2 rounded-md bg-yellow/10 px-2 py-1.5 text-[11.5px] leading-[1.45] text-text">
                        <TriangleAlert size={14} className="mt-px shrink-0 text-yellow" />
                        <span className="min-w-0 flex-1">{treeProblemMessage(problem, t, locale)}</span>
                        <Button variant="default" size="sm" onClick={() => revealSteps(problem.steps)}>{t.typstTreeShow}</Button>
                     </div>
                  ))}
               </div>
            )}
            {hasOutline && <OutlineKeys />}
            <div className="flex items-center gap-2">
               <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
                  {draftRead !== null && !draftRead.ok ? (
                     <span className="inline-flex items-center gap-1.5 self-start text-red">
                        <TriangleAlert size={13} />{draftRead.reason === 'tooDeep' ? t.typstDataJsonTooDeep : t.typstDataJsonInvalid.replace('{line}', String(draftRead.line))}
                     </span>
                  ) : draftRead !== null && (draftRead.value === null || typeof draftRead.value !== 'object' || Array.isArray(draftRead.value)) ? (
                     <span className="inline-flex items-center gap-1.5 self-start text-red"><TriangleAlert size={13} />{t.typstDataJsonNotObject}</span>
                  ) : valueProblems.length === 0 && treeProblems.length === 0 ? (
                     <span className="inline-flex items-center gap-1.5 self-start text-green"><CircleCheck size={13} />{t.typstDataValid}</span>
                  ) : (
                     <button
                        type="button"
                        onClick={() => setProblemsOpen(open => !open)}
                        className="inline-flex cursor-pointer items-center gap-1.5 self-start font-semibold text-yellow"
                     >
                        <TriangleAlert size={13} />
                        {problemCountText(valueProblems.length, treeProblems.length, t)}
                        {problemsOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                     </button>
                  )}
               </div>
               <div className="flex shrink-0 gap-1.5">
                  <Button variant="ghost" size="sm" disabled={isReading} onClick={() => void importFile()}>
                     <Upload size={13} />{isReading ? t.typstDataReading : t.typstDataImport}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void actions.exportSampleFile(sample.id)}>
                     <Download size={13} />{t.typstDataExport}
                  </Button>
               </div>
            </div>
         </div>
      </PopAWindow>
   )
}

// ##########
// # FOOTER #
// ##########

/** "2 problems, 1 warning": what the footer counts, the value problems and the tree warnings each in their words. */
function problemCountText(problems: number, warnings: number, t: T): string {
   const parts: string[] = []
   if (problems > 0) parts.push(problems === 1 ? t.typstDataProblemsOne : t.typstDataProblemsMany.replace('{count}', String(problems)))
   if (warnings > 0) parts.push(warnings === 1 ? t.typstTreeWarningsOne : t.typstTreeWarningsMany.replace('{count}', String(warnings)))
   return parts.join(', ')
}

/** The keys of an outline's number cell, listed under the problems. */
function OutlineKeys() {
   const { t } = useLang()
   const key = (text: string) => <kbd className="rounded border border-border bg-control px-[5px] font-mono text-[10.5px] leading-[15px] text-text">{text}</kbd>
   return (
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] leading-4 text-muted">
         {t.typstTreeKeysHint} {key(shortcutText('sampleIndent', t))}{t.typstTreeKeyIndent} {key(shortcutText('sampleOutdent', t))}{t.typstTreeKeyOutdent} {key(shortcutText('sampleMoveUp', t))}{key(shortcutText('sampleMoveDown', t))}{t.typstTreeKeyMove}
         {' '}{key(shortcutText('sampleAddBelow', t))}{t.typstTreeKeyAdd} {key(shortcutText('sampleDelete', t))}{t.typstTreeKeyDelete}
      </div>
   )
}
