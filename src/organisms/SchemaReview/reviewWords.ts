/*
 * What the review says of a document in one line: where it is, what its update does, and what stops it.
 */

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'
import { placeName } from '../../lib/typst/press/dataLabels'

// -- Type Imports --
import type { T } from '../../lib/i18n'
import type { LossKind } from '../../lib/typst/schemas/planUpdate'
import type { RestoreProblem, ReviewEntry, ReviewProblem, ReviewRow } from '../../lib/schemaReview'

export function titleOf({ title }: Pick<ReviewEntry, 'title'>, t: T): string {
   return title === '' ? t.untitledDoc : title
}

/** Whether the document is open as itself, and not as a recovery copy. */
function isNeverSaved({ id, tabKey }: ReviewEntry): boolean {
   return tabKey !== null && id === null
}

export function whereOf(entry: ReviewEntry, t: T): string {
   if (entry.kind === 'template') return t.schemaReviewTemplate
   if (entry.tabKey === null) return t.schemaReviewClosed
   if (entry.problem === 'readOnly') return t.schemaReviewOpen
   if (isNeverSaved(entry)) return t.schemaReviewOpenNew
   return entry.hasEdits ? t.schemaReviewOpenEdits : t.schemaReviewOpen
}

export function openNoteOf(entry: ReviewEntry, t: T): string | null {
   if (entry.tabKey === null || entry.problem === 'readOnly') return null
   if (isNeverSaved(entry)) return t.schemaReviewOpenNewNote
   return entry.hasEdits ? t.schemaReviewOpenEditsNote : t.schemaReviewOpenNote
}

export function problemText(problem: ReviewProblem, t: T): string {
   switch (problem) {
      case 'gone':       return t.schemaReviewGone
      case 'unreadable': return t.schemaReviewUnreadable
      case 'locked':     return t.schemaReviewLocked
      case 'readOnly':   return t.schemaReviewReadOnly
      case 'replanned':  return t.schemaReviewReplanned
      case 'changed':    return t.schemaReviewChanged
      case 'failed':     return t.schemaReviewWriteFailed
      case 'busy':       return t.schemaReviewBusy
   }
}

export function restoreProblemText(problem: RestoreProblem, t: T): string {
   switch (problem) {
      case 'changed': return t.schemaReviewRestoreChanged
      case 'open':    return t.schemaReviewRestoreOpen
      case 'noCopy':  return t.schemaReviewRestoreGone
      case 'gone':    return t.schemaReviewGone
      case 'failed':  return t.schemaReviewRestoreFailed
   }
}

/** A document whose update was tried and did not go through. */
export function hasFailedUpdate({ problem }: ReviewEntry): boolean {
   return problem === 'changed' || problem === 'failed' || problem === 'busy' || problem === 'gone' || problem === 'unreadable' || problem === 'locked'
}

export function changesText(count: number, t: T): string {
   return count === 0 ? t.schemaReviewNoChange : fillCounted(count, t.schemaReviewChangeOne, t.schemaReviewChanges)
}

/** Whether a change removes sample values, or anything from the page. */
export function takesSomething({ samples, takesAway }: ReviewRow): boolean {
   return samples.cleared + samples.shortened + takesAway.length > 0
}

/** The changes that are made. */
export function appliedRows(entry: ReviewEntry): ReviewRow[] {
   return entry.rows.filter(row => row.verdict === 'applies')
}

/** What the update of a ready document does. */
export function readyText(entry: ReviewEntry, t: T): string {
   const count = appliedRows(entry).length
   const where = entry.tabKey === null ? '' : entry.hasEdits || isNeverSaved(entry) ? t.schemaReviewInTab : t.schemaReviewInTabClean
   const kept = entry.rows.filter(row => row.reason === 'stillUsed' && row.answer === 'mine').flatMap(row => row.mine?.path ?? [])
   return [
      `${changesText(count, t)}${where}`,
      ...(kept.length === 0 ? [] : [fillShown(kept.length === 1 ? t.schemaReviewKeptOne : t.schemaReviewKeptMany, { fields: kept.join(', ') })]),
   ].join('. ')
}

/** Why a document is not ready. */
export function lookText({ problem, rows, isStuck }: ReviewEntry, t: T): string {
   if (problem !== null) return problemText(problem, t)
   const blocked = rows.filter(row => row.verdict === 'blocked')
   if (blocked.length > 0) {
      return blocked.length === 1 && blocked[0].change.kind === 'renamed' ? t.schemaReviewReasonRenameBlocked : fillCounted(blocked.length, t.schemaReviewReasonBlockedOne, t.schemaReviewReasonBlocked)
   }
   const asked = rows.filter(row => row.verdict === 'question')
   if (asked.length === 0) {
      const taking = rows.filter(takesSomething).length
      return isStuck ? t.schemaReviewReasonStuck : taking === 0 ? changesText(rows.length, t) : fillCounted(taking, t.schemaReviewReasonTakesOne, t.schemaReviewReasonTakes)
   }
   return asked.length === 1 && asked[0].change.kind === 'renamed' ? t.schemaReviewReasonRenamed : fillCounted(asked.length, t.schemaReviewReasonChangedOne, t.schemaReviewReasonChanged)
}

// ##########
// # PLACES #
// ##########

/** The names of the places reading a field, each once. */
function placesText(places: ReviewRow['places'], t: T): string {
   return [...new Set(places.map(node => (node === null ? t.accent : placeName(node, t))))].join(', ')
}

/** A sentence with its period, left out after the ellipsis of a name cut short. */
export function ended(sentence: string): string {
   return sentence.endsWith('\u2026') ? sentence : `${sentence}.`
}

/** Fills the sentence for one place or for several. */
export function withPlaces(places: ReviewRow['places'], one: string, many: string, t: T, count = places.length): string {
   const names = placesText(places, t)
   return (count === 1 ? one : many).replace('{count}', String(count)).replace(/\{places\}(\.?)/, (_slot, period) => (period === '' ? names : ended(names)))
}

const TAKEN_WORDS: Record<LossKind, [one: keyof T, many: keyof T]> = {
   chip:     ['schemaReviewLosesOne', 'schemaReviewLosesMany'],
   property: ['schemaReviewLosesPropertyOne', 'schemaReviewLosesProperties'],
   repeat:   ['schemaReviewLosesRepeatOne', 'schemaReviewLosesRepeats'],
   nested:   ['schemaReviewLosesNestingOne', 'schemaReviewLosesNestings'],
   rule:     ['schemaReviewLosesRuleOne', 'schemaReviewLosesRules'],
}

/** What a change takes from the page, a sentence for each kind of place. */
export function takenFromPage({ takesAway }: ReviewRow, t: T): string[] {
   return takesAway.map(({ kind, places, count }) => {
      const [one, many] = TAKEN_WORDS[kind]
      return withPlaces(places, t[one], t[many], t, count)
   })
}

function followsText(row: ReviewRow, t: T): string[] {
   if (row.places.length === 0) return [t.schemaReviewNotUsed]
   return [...(row.follows.length === 0 ? [] : [withPlaces(row.follows, t.schemaReviewFollowsOne, t.schemaReviewFollows, t)]), ...takenFromPage(row, t)]
}

/** What becomes of the sample values, each sample counted where they do not all fare the same. */
function samplesText({ samples: { kept, cleared, shortened } }: ReviewRow, t: T): string[] {
   const isMixed = [kept, cleared, shortened].filter(count => count > 0).length > 1
   const said = (count: number, one: string, many: string): string[] => (count === 0 ? [] : [fillCounted(count, one, many)])
   return [
      ...(isMixed ? said(kept, t.schemaReviewSampleKeptInOne, t.schemaReviewSampleKeptIn) : said(kept, t.schemaReviewSampleKeptOne, t.schemaReviewSampleKept)),
      ...said(shortened, t.schemaReviewSampleCutOne, t.schemaReviewSampleCut),
      ...(isMixed ? said(cleared, t.schemaReviewSampleClearedInOne, t.schemaReviewSampleClearedIn) : said(cleared, t.schemaReviewSampleClearedOne, t.schemaReviewSampleCleared)),
   ]
}

/** Sentences one after the other, the last without a period. */
function inOneLine(sentences: string[]): string {
   return sentences.map((sentence, index) => (index === sentences.length - 1 ? sentence : ended(sentence))).join(' ')
}

/** What one change does to the document. */
export function effectOf(row: ReviewRow, entry: ReviewEntry, t: T): string {
   switch (row.change.kind) {
      case 'added':    return t.schemaReviewEmpty
      case 'removed':  return entry.kind === 'template' ? t.schemaReviewNotUsedTemplate : t.schemaReviewNotUsedDocument
      case 'renamed':
      case 'moved':    return inOneLine([...followsText(row, t), ...(takesSomething(row) ? samplesText(row, t) : [])])
      case 'settings': return row.places.length === 0 ? t.schemaReviewNothingOnPage : withPlaces(row.places, t.schemaReviewPrintsAt, t.schemaReviewPrintsAt, t)
      case 'retyped':  return inOneLine([...followsText(row, t), ...samplesText(row, t)])
   }
}
