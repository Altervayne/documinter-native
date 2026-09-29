// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'
import { Code, Database, FileText, Image, LayoutTemplate, Minus, Palette, Ruler, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { TypstTemplate, TypstTemplateSource, TypstTemplateStart } from '../lib/typst/templateLibrary/typstTemplate'
import type { SummaryLineKind } from '../lib/typst/templateLibrary/templateSummary'

// -- Lib / Hook / Context Imports --
import { clsx } from '../lib/clsx'
import { paperTag } from '../lib/typst/templateWords'
import { summarizeTypstTemplate, templateSummaryLines } from '../lib/typst/templateLibrary/templateSummary'
import { useTemplates } from '../hooks/useTemplates'
import { useTypstTemplateThumbnail } from '../hooks/useTypstTemplateThumbnail'
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { SegmentedIconToggle } from '../atoms/SegmentedIconToggle'
import { TypstTemplateThumbnail } from '../molecules/TypstTemplateThumbnail'

// Page one's preview is fitted in this box, in its paper's shape.
const THUMBNAIL_BOX_WIDTH_PX  = 64
const THUMBNAIL_BOX_HEIGHT_PX = 90

const KEPT_ICONS: Record<SummaryLineKind, ReactNode> = {
   pageTemplate: <LayoutTemplate size={13} />,
   paper:        <Ruler size={13} />,
   styles:       <Palette size={13} />,
   preamble:     <Code size={13} />,
   images:       <Image size={13} />,
   text:         <FileText size={13} />,
   data:         <Database size={13} />,
}

/** What Save template hands over. The thumbnail may still be on its way when the dialog closes. */
export interface SaveTypstTemplateChoice {
   name:       string
   startsWith: TypstTemplateStart
   /** The Typst template of the same name this save replaces, keeping its id; null for a new template. */
   replaces:   TypstTemplate | null
   thumbnail:  Promise<string | null>
}

interface SaveTypstTemplateDialogProps {
   source:   TypstTemplateSource
   /** The document title, the name the template is offered under. */
   title:    string
   onSave:   (choice: SaveTypstTemplateChoice) => void
   onCancel: () => void
}

/**
 * Save as template for a Typst document: page one beside the name, what new documents start with, and what the
 * template keeps and leaves out, built from the document. A name a Typst template already has turns the save into
 * Replace template, which is how a template is updated. Enter saves from the name field, Escape cancels.
 */
export function SaveTypstTemplateDialog({ source, title, onSave, onCancel }: SaveTypstTemplateDialogProps) {
   const { t, lang } = useLang()
   const { typstTemplates } = useTemplates(0, () => {})
   const [name, setName] = useState(title)
   const [startsWith, setStartsWith] = useState<TypstTemplateStart>('pageTemplateAndText')
   const { thumbnail, whenReady } = useTypstTemplateThumbnail(source, startsWith)
   const inputRef = useRef<HTMLInputElement>(null)

   useEffect(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
   }, [])

   useEffect(() => {
      function handleKeyDown(event: KeyboardEvent) {
         if (event.key === 'Escape') onCancel()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [onCancel])

   const trimmed = name.trim()
   const replaces = trimmed === '' ? null : typstTemplates.find(template => template.name.trim().toLowerCase() === trimmed.toLowerCase()) ?? null
   const master = source.typst.masters[0]
   const landscape = master.landscape === true
   const lines = templateSummaryLines(summarizeTypstTemplate(source.typst, startsWith), t, lang)

   function save() {
      if (trimmed === '') return
      onSave({ name: trimmed, startsWith, replaces, thumbnail: whenReady() })
   }

   return createPortal(
      <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40 px-4" onMouseDown={onCancel}>
         <div
            role="dialog"
            aria-modal="true"
            aria-label={t.saveAsTemplateTitle}
            data-save-typst-template=""
            className="w-full max-w-[560px] max-h-[calc(100%-48px)] rounded-lg border border-border bg-raised shadow-xl overflow-hidden flex flex-col"
            style={{ animation: 'menu-in 120ms ease-out both' }}
            onMouseDown={event => event.stopPropagation()}
         >
            <div className="shrink-0 px-4 pt-4 pb-3 border-b border-border text-sm font-semibold text-text">{t.saveAsTemplateTitle}</div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 flex flex-col gap-4">
               <div className="flex items-start gap-4">
                  <span className="flex h-[90px] w-16 shrink-0 items-center justify-center">
                     <TypstTemplateThumbnail
                        thumbnail={thumbnail ?? undefined}
                        paper={master.paper}
                        landscape={landscape}
                        boxWidth={THUMBNAIL_BOX_WIDTH_PX}
                        boxHeight={THUMBNAIL_BOX_HEIGHT_PX}
                        isLarge
                     />
                  </span>
                  <div className="min-w-0 flex-1 flex flex-col gap-2">
                     <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium leading-4 text-text">{t.saveAsTemplateLabel}</span>
                        <input
                           ref={inputRef}
                           type="text"
                           value={name}
                           spellCheck={false}
                           onChange={event => setName(event.target.value)}
                           onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); save() } }}
                           className="w-full rounded border border-border bg-bg px-3 py-1.5 text-sm text-text outline-none focus:border-accent transition-colors"
                        />
                     </label>
                     {replaces !== null ? (
                        <div data-save-template-replace="" className="flex items-center gap-2 rounded-md border border-yellow/40 bg-yellow/10 px-2.5 py-2 text-xs leading-[17px] text-yellow">
                           <TriangleAlert size={12} className="shrink-0" />
                           <span className="min-w-0 flex-1">{t.typstTemplateReplaceNote}</span>
                        </div>
                     ) : (
                        <span className="text-xs text-muted">{paperTag(master.paper, landscape, t, lang)}</span>
                     )}
                  </div>
               </div>

               <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium leading-4 text-text">{t.typstTemplateStartsWith}</span>
                  <SegmentedIconToggle<TypstTemplateStart>
                     ariaLabel={t.typstTemplateStartsWith}
                     value={startsWith}
                     onChange={setStartsWith}
                     options={[
                        { value: 'pageTemplate',        label: t.typstTemplatePageTemplateOnly,    icon: <LayoutTemplate size={13} /> },
                        { value: 'pageTemplateAndText', label: t.typstTemplatePageTemplateAndText, icon: <FileText size={13} /> },
                     ]}
                  />
               </div>

               <div className="grid grid-cols-[1.35fr_1fr] gap-4">
                  <SummaryList title={t.typstTemplateKept}>
                     {lines.kept.map(line => (
                        <SummaryItem key={line.kind + line.text} icon={KEPT_ICONS[line.kind]} text={line.text} isLeftOut={false} />
                     ))}
                  </SummaryList>
                  <SummaryList title={t.typstTemplateLeftOut}>
                     {lines.leftOut.map(text => (
                        <SummaryItem key={text} icon={<Minus size={13} />} text={text} isLeftOut />
                     ))}
                  </SummaryList>
               </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={onCancel}>{t.binderUnsavedCancel}</Button>
               <Button
                  size="sm"
                  variant="primary"
                  onClick={save}
                  disabled={trimmed === ''}
                  className="disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:brightness-100"
               >
                  {replaces !== null ? t.typstTemplateReplaceTemplate : t.saveAsTemplateConfirm}
               </Button>
            </div>
         </div>
      </div>,
      document.body,
   )
}

// #################################
// # SHARED PRIMITIVES (FILE-LOCAL) #
// #################################

function SummaryList({ title, children }: { title: string; children: ReactNode }) {
   return (
      <div>
         <div className="mb-1.5 text-[0.6rem] leading-none font-semibold uppercase tracking-[0.05em] text-muted/75">{title}</div>
         <ul className="flex flex-col gap-1.5">{children}</ul>
      </div>
   )
}

function SummaryItem({ icon, text, isLeftOut }: { icon: ReactNode; text: string; isLeftOut: boolean }) {
   return (
      <li className={clsx('flex items-start gap-2 text-xs leading-4', isLeftOut ? 'text-muted' : 'text-text')}>
         <span className={clsx('mt-px flex shrink-0', isLeftOut ? 'text-muted' : 'text-accent')}>{icon}</span>
         <span>{text}</span>
      </li>
   )
}
