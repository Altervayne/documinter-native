/*
 * What the updates did: the documents that were not updated first, then those that were, each with its way back.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { RotateCcw } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../atoms/Button'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillCounted, fillShown } from '../../lib/errors'

// -- Component Imports --
import { Box, EntryRow, GroupLabel, Pane, PaneTitle } from './PaneParts'
import { hasFailedUpdate, problemText, restoreProblemText } from './reviewWords'

// -- Type Imports --
import type { ReviewEntry, ReviewSnapshot } from '../../lib/schemaReview'

interface DonePaneProps {
   shown:     ReviewSnapshot
   onSelect:  (key: string) => void
   /** Tries the document again, or shows it when there is something to read first. */
   onRetry:   (entry: ReviewEntry) => void
   onRestore: (key: string) => void
   onGoTo:    (tabKey: string) => void
   onBack:    () => void
}

export function DonePane({ shown: { entries, schema, isBusy }, onSelect, onRetry, onRestore, onGoTo, onBack }: DonePaneProps) {
   const { t } = useLang()
   const updated = entries.filter(entry => entry.state === 'updated')
   const failed = entries.filter(entry => entry.state === 'look' && hasFailedUpdate(entry))
   const look = entries.filter(entry => entry.state === 'look' && !failed.includes(entry))
   const ready = entries.filter(entry => entry.state === 'ready')
   const next = look.length > 0 ? look : ready
   const title = updated.length === 0 && failed.length === 0 ? t.schemaReviewDoneNone : fillCounted(updated.length, t.schemaReviewDoneOne, t.schemaReviewDone)
   const left = look.length > 0 ? fillCounted(look.length, t.schemaReviewLeftOne, t.schemaReviewLeft)
      : ready.length > 0 ? fillCounted(ready.length, t.schemaReviewStillReadyOne, t.schemaReviewStillReady) : ''

   function updatedText(entry: ReviewEntry): string {
      if (entry.restoreProblem !== null) return restoreProblemText(entry.restoreProblem, t)
      if (entry.tabKey === null) return t.schemaReviewSaved
      return entry.isUnsaved ? t.schemaReviewUnsaved : entry.hasCopy ? t.schemaReviewCopyOpen : t.schemaReviewSavedOpen
   }

   return (
      <Pane
         head={<PaneTitle>{title}{failed.length > 0 && fillCounted(failed.length, t.schemaReviewNotOne, t.schemaReviewNot)}</PaneTitle>}
         note={left}
         actions={next.length > 0
            ? <Button size="sm" onClick={() => onSelect(next[0].key)}>{t.schemaReviewNext}</Button>
            : <Button size="sm" onClick={onBack}>{t.schemaReviewBack}</Button>}
      >
         {failed.length > 0 && (
            <Box>
               {failed.map(entry => (
                  <EntryRow key={entry.key} entry={entry} text={entry.problem === null ? '' : problemText(entry.problem, t)}>
                     <Button size="sm" disabled={isBusy} onClick={() => onRetry(entry)}>{t.schemaReviewTryAgain}</Button>
                  </EntryRow>
               ))}
            </Box>
         )}
         {updated.length > 0 && (
            <>
               <GroupLabel text={fillShown(t.schemaReviewUpdatedTo, { version: schema?.version ?? 0 })} count={updated.length} />
               <Box>
                  {updated.map(entry => (
                     <EntryRow key={entry.key} entry={entry} text={updatedText(entry)}>
                        <WayBack entry={entry} isBusy={isBusy} onRestore={onRestore} onGoTo={onGoTo} />
                     </EntryRow>
                  ))}
               </Box>
            </>
         )}
      </Pane>
   )
}

/** The way out of an update: the copy of a closed document, the undo of an open one. */
export function WayBack({ entry, isBusy, onRestore, onGoTo }: Pick<DonePaneProps, 'onRestore' | 'onGoTo'> & { entry: ReviewEntry; isBusy: boolean }): ReactNode {
   const { t } = useLang()
   const { tabKey } = entry
   if (tabKey !== null) return <Button size="sm" variant="ghost" onClick={() => onGoTo(tabKey)}>{t.schemaReviewGoTo}</Button>
   if (!entry.hasCopy) return null
   return <Button size="sm" variant="ghost" disabled={isBusy} onClick={() => onRestore(entry.key)}><RotateCcw size={13} />{t.schemaReviewRestore}</Button>
}
