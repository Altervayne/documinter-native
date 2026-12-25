/*
 * The changes of a document that do not simply apply: those to choose, those that cannot be made, and the fields it keeps
 * though the schema dropped them. Each says what happens and what an answer does.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { CircleQuestionMark, Minus, TriangleAlert } from 'lucide-react'

// -- Atom Imports --
import { Checkbox } from '../../atoms/Checkbox'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { dataTypeLabel } from '../../lib/typst/press/dataLabels'
import { settingsWords } from '../SchemaEditor/changeWords'

// -- Component Imports --
import { WordsAround } from '../SchemaEditor/WordsAround'
import { effectOf, ended, takenFromPage, takesSomething, withPlaces } from './reviewWords'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { ReviewEntry, ReviewRow } from '../../lib/schemaReview'
import type { UpdateAnswer } from '../../lib/typst/schemas/planUpdate'

interface DecisionProps {
   row:      ReviewRow
   entry:    ReviewEntry
   name:     string
   onAnswer: (answer: UpdateAnswer) => void
}

function Decision({ row, icon, sentence, children }: { row: ReviewRow; icon: ReactNode; sentence: ReactNode; children?: ReactNode }) {
   return (
      <div data-decision={`${row.change.kind} ${row.verdict}`} className="flex flex-col gap-[9px] border-t border-border px-3 pt-[11px] pb-3 text-[12.5px] leading-[18px] text-text first:border-t-0">
         <div className="flex items-start gap-2">
            <span className="mt-0.5 shrink-0">{icon}</span>
            <span className="min-w-0 break-words">{sentence}</span>
         </div>
         {children}
      </div>
   )
}

/** `isLoss`: the answer chosen takes something away. */
const Hint = ({ isLoss = false, children }: { isLoss?: boolean; children: ReactNode }) => <span className={`ml-6 text-xs ${isLoss ? 'text-yellow' : 'text-muted'}`}>{children}</span>

function pathsOf({ change, mine }: ReviewRow): Record<string, string> {
   return { before: change.before?.path ?? '', after: change.after?.path ?? change.before?.path ?? '', mine: mine?.path ?? change.before?.path ?? '' }
}

// ##########
// # CHOICE #
// ##########

function askedWords({ change: { kind, after }, mine }: ReviewRow, t: T): { sentence: string; keep: string; take: string } {
   const own = mine?.field
   const next = after?.field
   const choice = (keep: string, take: string): { keep: string; take: string } => ({
      keep: fillShown(t.schemaReviewKeepYours, { value: keep }), take: fillShown(t.schemaReviewUseTheirs, { value: take }),
   })
   switch (kind) {
      case 'renamed':  return { sentence: t.schemaReviewAskRenamed, ...choice(own?.key ?? '', next?.key ?? '') }
      case 'moved':    return { sentence: t.schemaReviewAskMoved, ...choice(mine?.path ?? '', after?.path ?? '') }
      case 'retyped':  return { sentence: t.schemaReviewAskRetyped, ...choice(own === undefined ? '' : dataTypeLabel(own.type, t), next === undefined ? '' : dataTypeLabel(next.type, t)) }
      case 'removed':  return { sentence: t.schemaReviewAskRemoved, keep: t.schemaReviewKeepField, take: t.schemaReviewRemoveField }
      case 'settings':
      case 'added':    return { sentence: t.schemaReviewAskSettings, keep: t.schemaReviewKeepSettings, take: t.schemaReviewUseSettings }
   }
}

export function AskedRow({ row, entry, name, onAnswer }: DecisionProps) {
   const { t } = useLang()
   const { change, mine, answer } = row
   const { sentence, keep, take } = askedWords(row, t)
   const plain = {
      name,
      ownType:  mine === undefined ? '' : dataTypeLabel(mine.field.type, t),
      newType:  change.after === undefined ? '' : dataTypeLabel(change.after.field.type, t),
      settings: settingsWords(change, t),
   }
   const isRemoved = change.kind === 'removed'
   const effect = answer === 'schema' ? (isRemoved ? t.schemaReviewNotUsed : effectOf(row, entry, t)) : isRemoved ? t.schemaReviewBecomesOwn : t.schemaReviewNothingForField
   return (
      <Decision row={row} icon={<CircleQuestionMark size={14} className="text-muted" />} sentence={<WordsAround text={sentence} values={pathsOf(row)} plain={plain} />}>
         <div className="ml-6">
            <SegmentedIconToggle<UpdateAnswer>
               ariaLabel={mine?.path ?? ''}
               value={answer}
               onChange={onAnswer}
               options={[{ value: 'mine', label: keep }, { value: 'schema', label: take }]}
            />
         </div>
         <Hint isLoss={answer === 'schema' && takesSomething(row)}>{effect}</Hint>
      </Decision>
   )
}

// ###########
// # BLOCKED #
// ###########

function blockedText({ change: { kind }, reason, takenIn }: ReviewRow, t: T): string {
   const isAdded = kind === 'added'
   switch (reason) {
      case 'takenKey':       return isAdded ? t.schemaReviewAddTaken : t.schemaReviewTaken
      case 'sampleHoldsKey': return isAdded ? t.schemaReviewAddSampleTaken : takenIn.length === 0 ? t.schemaReviewSampleTaken : t.schemaReviewSampleTakenIn
      case 'readAcrossList': return t.schemaReviewAcrossList
      case 'parentGone':     return t.schemaReviewNoParent
      case 'holdsKept':      return t.schemaReviewHolds
      default:               return t.schemaReviewBlockedOther
   }
}

export function BlockedRow({ row, entry }: Pick<DecisionProps, 'row' | 'entry'>) {
   const { t } = useLang()
   const { kind } = row.change
   const effect = kind === 'renamed' ? t.schemaReviewKeepsName : kind === 'added' ? t.schemaReviewNothingMoves : t.schemaReviewStaysAsIs
   const line = entry.differences === 0 ? null
      : fillShown(entry.kind === 'template' ? t.schemaReviewReadsTemplate : t.schemaReviewReadsDocument, { state: fillCounted(entry.differences, t.schemaLineOneDifference, t.schemaLineDifferences) })
   return (
      <Decision row={row} icon={<TriangleAlert size={14} className="text-yellow" />} sentence={<WordsAround text={blockedText(row, t)} values={pathsOf(row)} plain={{ sample: row.takenIn.join(', ') }} />}>
         <Hint>{effect}{line !== null && ` ${line}`}</Hint>
      </Decision>
   )
}

// ########
// # KEPT #
// ########

export function KeptRow({ row, entry, name, onAnswer }: DecisionProps) {
   const { t } = useLang()
   const icon = <Minus size={14} className="text-muted" />
   const isTaken = row.answer === 'schema'
   const answerTo = (isChecked: boolean): void => onAnswer(isChecked ? 'schema' : 'mine')
   if (row.reason === 'stillUsed') {
      const isTemplate = entry.kind === 'template'
      const text = withPlaces(row.places, isTemplate ? t.schemaReviewStillPrintedTemplateOne : t.schemaReviewStillPrintedOne, isTemplate ? t.schemaReviewStillPrintedTemplate : t.schemaReviewStillPrinted, t)
      return (
         <Decision row={row} icon={icon} sentence={<WordsAround text={text} values={pathsOf(row)} plain={{ name }} />}>
            <div className="ml-6"><Checkbox checked={isTaken} onChange={answerTo} label={t.schemaReviewRemoveField} /></div>
            {isTaken && <Hint isLoss={takesSomething(row)}>{[t.schemaReviewPlacesEmpty, ...takenFromPage(row, t).map(ended)].join(' ')}</Hint>}
         </Decision>
      )
   }
   if (row.reason === 'deletedHere') {
      return (
         <Decision row={row} icon={icon} sentence={<WordsAround text={t.schemaReviewDeletedHere} values={pathsOf(row)} plain={{ name }} />}>
            <div className="ml-6"><Checkbox checked={isTaken} onChange={answerTo} label={t.schemaReviewBringBack} /></div>
         </Decision>
      )
   }
   return <Decision row={row} icon={icon} sentence={<WordsAround text={blockedText(row, t)} values={pathsOf(row)} plain={{ sample: row.takenIn.join(', ') }} />} />
}
