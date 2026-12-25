// -- Atom Imports --
import { Button } from '../../atoms/Button'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Utils Imports --
import { fillShown } from '../../lib/errors'

// -- Component Imports --
import { TextLink } from '../SchemaEditor/TextLink'
import { Box, EntryRow, GroupLabel, Pane, PaneTitle } from './PaneParts'
import { lookText, readyText } from './reviewWords'

// -- Type Imports --
import type { ReviewSnapshot } from '../../lib/schemaReview'

interface AllReadyPaneProps {
   shown:    ReviewSnapshot
   onSelect: (key: string) => void
   onUpdate: () => void
}

/** What updating every ready document does, and which ones are left out of it. */
export function AllReadyPane({ shown: { entries, run, isBusy, isReading }, onSelect, onUpdate }: AllReadyPaneProps) {
   const { t } = useLang()
   const ready = entries.filter(entry => entry.state === 'ready')
   const look = entries.filter(entry => entry.state === 'look')
   return (
      <Pane
         head={<PaneTitle>{fillShown(t.schemaReviewReadyHead, { count: ready.length })}</PaneTitle>}
         note={run === null ? t.schemaReviewNothingWritten : <span role="status">{fillShown(t.schemaReviewRunning, { done: run.done, total: run.total })}</span>}
         actions={<Button size="sm" variant="primary" disabled={isBusy || isReading} onClick={onUpdate}>{fillShown(t.schemaReviewUpdateMany, { count: run?.total ?? ready.length })}</Button>}
      >
         <Box>{ready.map(entry => <EntryRow key={entry.key} entry={entry} text={readyText(entry, t)}><TextLink label={t.schemaReviewSee} onClick={() => onSelect(entry.key)} /></EntryRow>)}</Box>
         {look.length > 0 && (
            <>
               <GroupLabel text={t.schemaReviewLeftOut} count={look.length} />
               <Box>{look.map(entry => <EntryRow key={entry.key} entry={entry} text={lookText(entry, t)}><TextLink label={t.schemaReviewSee} onClick={() => onSelect(entry.key)} /></EntryRow>)}</Box>
            </>
         )}
      </Pane>
   )
}
