/*
 * The page where the documents behind a schema are updated, skipped or put back: the documents on the left, what an
 * update does to the one picked on the right. It opens on all those that are ready, or on the document it was opened for.
 */

// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { ArrowLeft, ChevronRight, Info } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'

// -- Molecule Imports --
import { SectionStrip } from '../../molecules/SectionStrip'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useSchemaReview } from '../../hooks/useSchemaReview'

// -- Utils Imports --
import { fillShown } from '../../lib/errors'
import { savedDay } from '../../lib/shortDate'

// -- Component Imports --
import { AllReadyPane } from './AllReadyPane'
import { DocumentPane } from './DocumentPane'
import { DonePane } from './DonePane'
import { ReviewList } from './ReviewList'
import { hasFailedUpdate } from './reviewWords'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { ReviewSnapshot, ReviewTabs } from '../../lib/schemaReview'
import type { SchemaRecord } from '../../lib/schemaRecord'

interface SchemaReviewProps {
   schemaId:   string
   /** The document it opens on. */
   target:     string | null
   tabs:       ReviewTabs
   onWritten:  () => void
   onGoToTab:  (tabKey: string) => void
   /** To the library. */
   onLeave:    () => void
   /** To the schema's own page. */
   onOpenSchema: () => void
}

export function SchemaReview({ schemaId, target, tabs, onWritten, onGoToTab, onLeave, onOpenSchema }: SchemaReviewProps) {
   const { t } = useLang()
   const { review, shown } = useSchemaReview({ schemaId, firstKey: target, tabs, onWritten })
   const [picked, setPicked] = useState<string | null>(target)
   const { schema, entries } = shown
   const selected = selectionOf(shown, picked)
   const entry = entries.find(({ key }) => key === selected)
   const name = schema === null || schema.name === '' ? t.schemaNew : schema.name

   async function updateReady(): Promise<void> {
      setPicked('all')
      await review.updateReady()
      setPicked('done')
   }

   let pane: ReactNode = null
   if (shown.isMissing) pane = <Message text={t.schemaReviewMissing}><Button size="sm" onClick={onLeave}>{t.schemas}</Button></Message>
   else if (shown.hasFailed && entries.length === 0) pane = <Message text={t.schemaReviewFailed}><Button size="sm" onClick={() => void review.read()}>{t.schemaReviewTryAgain}</Button></Message>
   else if (selected === 'all') pane = <AllReadyPane shown={shown} onSelect={setPicked} onUpdate={() => void updateReady()} />
   else if (entry !== undefined) pane = <DocumentPane key={entry.key} entry={entry} shown={shown} review={review} onSelect={setPicked} onGoTo={onGoToTab} onBack={onOpenSchema} />
   else if (selected === 'done') {
      pane = (
         <DonePane
            shown={shown}
            onSelect={setPicked}
            onRetry={failed => { if (failed.canUpdate) void review.update(failed.key); else void review.read() }}
            onRestore={key => void review.restore(key)}
            onGoTo={onGoToTab}
            onBack={onOpenSchema}
         />
      )
   }

   return (
      <div data-schema-review={schemaId} className="flex min-h-0 flex-1 flex-col bg-panel">
         <SectionStrip>
            <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-text">
               <button type="button" onClick={onLeave} className="-ml-1.5 inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-text">
                  <ArrowLeft size={14} />
                  {t.schemas}
               </button>
               {schema !== null && (
                  <>
                     <ChevronRight size={13} className="shrink-0 text-muted" />
                     <button type="button" onClick={onOpenSchema} title={name} className="min-w-0 cursor-pointer truncate rounded-md px-1.5 py-1 text-muted hover:bg-hover hover:text-text">{name}</button>
                  </>
               )}
               <ChevronRight size={13} className="shrink-0 text-muted" />
               <b className="shrink-0 font-semibold">{t.schemaReviewTitle}</b>
            </span>
            <span className="flex-1" />
            {schema !== null && <SavedVersion schema={schema} />}
         </SectionStrip>
         {shown.isNewVersion && (
            <div role="status" className="flex min-h-[42px] shrink-0 items-center gap-2 border-b border-border px-4 py-1.5 text-[12.5px] text-text">
               <Info size={15} className="shrink-0 text-muted" />
               <span>{fillShown(t.schemaReviewNewVersion, { name })}</span>
            </div>
         )}
         <div className="flex min-h-0 flex-1">
            <div className="flex w-[320px] shrink-0 flex-col border-r border-border">
               <ReviewList shown={shown} selected={selected} onSelect={setPicked} />
            </div>
            <div data-review-pane={selected ?? ''} className="flex min-w-0 flex-1 flex-col">{pane}</div>
         </div>
      </div>
   )
}

/** What the right side shows: the author's pick while it is there, otherwise what is most useful once all is read. */
function selectionOf({ entries, isReading, isBusy, run }: ReviewSnapshot, picked: string | null): string | null {
   const ready = entries.filter(entry => entry.state === 'ready')
   if (picked === 'all' && (ready.length > 1 || run !== null)) return 'all'
   if (picked === 'done' && entries.some(entry => entry.state === 'updated' || hasFailedUpdate(entry))) return 'done'
   if (picked !== null && entries.some(({ key }) => key === picked)) return picked
   if (isReading || isBusy) return null
   if (ready.length > 1) return 'all'
   return (ready[0] ?? entries.find(entry => entry.state === 'look'))?.key ?? 'done'
}

function SavedVersion({ schema: { version, savedOn } }: { schema: SchemaRecord }) {
   const { t, lang } = useLang()
   const [now] = useState(() => Date.now())
   const day = savedOn === null ? null : savedDay(Date.parse(savedOn), Math.max(now, Date.parse(savedOn)), lang)
   return <span className="shrink-0 px-[7px] text-xs whitespace-nowrap">{day === null ? fillShown(t.schemaSavedToday, { version }) : fillShown(t.schemaSavedOn, { version, date: day })}</span>
}

function Message({ text, children }: { text: string; children: ReactNode }) {
   return <div className="flex flex-col items-start gap-3 px-6 pt-[18px] text-[12.5px] text-text"><p>{text}</p>{children}</div>
}
