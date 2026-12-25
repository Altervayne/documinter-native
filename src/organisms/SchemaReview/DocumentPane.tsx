/*
 * One document of the review: what needs its author first, then what follows by itself, and the button that updates it.
 */

// -- Library Imports --
import { CircleCheck, Info, TriangleAlert } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { updateRowKey } from '../../lib/typst/schemas/planUpdate'

// -- Component Imports --
import { ChangeRows } from '../SchemaEditor/ChangeRows'
import { AskedRow, BlockedRow, KeptRow } from './DecisionRows'
import { WayBack } from './DonePane'
import { Box, EntryMark, GroupLabel, Pane, PaneTitle } from './PaneParts'
import { appliedRows, changesText, effectOf, openNoteOf, problemText, restoreProblemText, takesSomething, titleOf } from './reviewWords'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { ReviewEntry, ReviewRow, ReviewSnapshot, SchemaReview } from '../../lib/schemaReview'

interface DocumentPaneProps {
   entry:    ReviewEntry
   shown:    ReviewSnapshot
   review:   SchemaReview
   onSelect: (key: string) => void
   onGoTo:   (tabKey: string) => void
   onBack:   () => void
}

function Say({ icon, children }: { icon: ReactNode; children: ReactNode }) {
   return <p className="mb-3.5 flex items-start gap-2 text-[12.5px] leading-[18px] text-text"><span className="mt-0.5 shrink-0">{icon}</span><span>{children}</span></p>
}

export function DocumentPane({ entry, shown, review, onSelect, onGoTo, onBack }: DocumentPaneProps) {
   const { t } = useLang()
   const { schema, entries, isBusy } = shown
   const version = schema?.version ?? 0
   const mark = <><EntryMark entry={entry} /><PaneTitle>{titleOf(entry, t)}</PaneTitle></>

   if (entry.state === 'updated') {
      const next = entries.find(other => other.state === 'look' && other.canUpdate) ?? entries.find(other => other.state === 'ready')
      return (
         <Pane
            head={mark}
            note={<WayBack entry={entry} isBusy={isBusy} onRestore={key => void review.restore(key)} onGoTo={onGoTo} />}
            actions={next === undefined
               ? <Button size="sm" onClick={onBack}>{t.schemaReviewBack}</Button>
               : <Button size="sm" onClick={() => onSelect(next.key)}>{t.schemaReviewNext}</Button>}
         >
            <Say icon={<CircleCheck size={14} className="text-muted" />}>{fillShown(t.schemaReviewUpToDate, { version })}</Say>
            {entry.restoreProblem !== null && <Say icon={<TriangleAlert size={14} className="text-yellow" />}>{restoreProblemText(entry.restoreProblem, t)}</Say>}
            {entry.isUnsaved && <Say icon={<Info size={14} className="text-muted" />}>{t.schemaReviewUnsaved}</Say>}
         </Pane>
      )
   }

   const applied = appliedRows(entry)
   const leftOut = entry.rows.filter(row => row.verdict === 'blocked').length
   const isUnread = entry.version === 0
   return (
      <Pane
         head={
            <>
               {mark}
               {!isUnread && <span className="shrink-0 text-[12.5px] text-muted">{fillShown(t.schemaReviewFromTo, { from: entry.version, to: version })}</span>}
               <span className="flex-1" />
               {entry.state === 'skipped' ? <span className="shrink-0 text-[12.5px] text-muted">{t.schemaReviewSkipped}</span>
                  : isUnread || entry.problem === 'readOnly' || entry.problem === 'gone' ? null
                  : <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => void review.skip(entry.key)} className="shrink-0">{t.schemaLineSkip}</Button>}
            </>
         }
         note={<>{leftOut > 0 && `${fillCounted(leftOut, t.schemaReviewWillBeMadeOne, t.schemaReviewWillBeMade, { changes: changesText(applied.length, t) })} `}{t.schemaReviewNothingWritten}</>}
         actions={isUnread
            ? <Button size="sm" disabled={isBusy} onClick={() => void review.read()}>{t.schemaReviewTryAgain}</Button>
            : <Button size="sm" variant="primary" disabled={isBusy || !entry.canUpdate} onClick={() => void review.update(entry.key)}>{entry.kind === 'template' ? t.schemaReviewUpdateTemplate : t.schemaReviewUpdateDocument}</Button>}
      >
         {entry.problem !== null && <Say icon={<TriangleAlert size={14} className="text-yellow" />}>{problemText(entry.problem, t)}</Say>}
         {openNoteOf(entry, t) !== null && <Say icon={<Info size={14} className="text-muted" />}>{openNoteOf(entry, t)}</Say>}
         {!isUnread && <Rows entry={entry} name={schema?.name ?? ''} applied={applied} review={review} />}
         {entry.isStuck && <Say icon={<TriangleAlert size={14} className="text-yellow" />}>{t.schemaReviewReasonStuck}</Say>}
      </Pane>
   )
}

function Rows({ entry, name, applied, review }: { entry: ReviewEntry; name: string; applied: ReviewRow[]; review: SchemaReview }) {
   const { t } = useLang()
   const { rows } = entry
   const asked = rows.filter(row => row.verdict === 'question')
   const blocked = rows.filter(row => row.verdict === 'blocked')
   const kept = rows.filter(row => row.verdict === 'kept')
   const detailOf = (row: ReviewRow) => {
      const effect = effectOf(row, entry, t)
      return takesSomething(row) ? <span className="text-yellow">{effect}</span> : effect
   }
   const decision = (row: ReviewRow) => {
      const rowKey = updateRowKey(row.change)
      return { row, entry, name, onAnswer: (answer: ReviewRow['answer']) => void review.answer(entry.key, rowKey, answer) }
   }
   return (
      <>
         {asked.length > 0 && <><GroupLabel text={t.schemaReviewDecide} /><Box>{asked.map(row => <AskedRow key={updateRowKey(row.change)} {...decision(row)} />)}</Box></>}
         {blocked.length > 0 && <><GroupLabel text={t.schemaReviewBlocked} /><Box>{blocked.map(row => <BlockedRow key={updateRowKey(row.change)} row={row} entry={entry} />)}</Box></>}
         {kept.length > 0 && <><GroupLabel text={entry.kind === 'template' ? t.schemaReviewKeptTemplate : t.schemaReviewKept} /><Box>{kept.map(row => <KeptRow key={updateRowKey(row.change)} {...decision(row)} />)}</Box></>}
         {applied.length > 0 && (
            <>
               <GroupLabel text={t.schemaReviewWillChange} count={applied.length} />
               <Box><ChangeRows changes={applied.map(row => row.change)} detailOf={change => detailOf(applied.find(row => row.change === change) ?? applied[0])} /></Box>
            </>
         )}
         {rows.length === 0 && <p className="text-[12.5px] text-muted">{t.schemaReviewNoChange}</p>}
      </>
   )
}
