// -- React Imports --
import { useState } from 'react'

// -- Util Imports --
import { errorCountText } from '../../../lib/errors'

// -- Hook Imports --
import { useErrorLog } from '../../../hooks/useErrorLog'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { LogEmpty } from '../../../molecules/errors/LogWindowParts'
import { LogBox, LogGroupLabel, LogPage } from '../SectionParts'
import { ErrorLogEntryRow } from './ErrorLogEntryRow'

// -- Type Imports --
import type { ErrorEntry } from '../../../lib/errors'

// #############
// # COMPONENT #
// #############

/** The error log's content: This session, then Earlier sessions, each entry opening on its report. Live: a new
 *  failure lands in it. The privacy line, Copy all and Clear belong to the section's strip and row 2. */
export function ErrorLogBody() {
   const { t } = useLang()
   const { session, earlier } = useErrorLog()
   const [openId, setOpenId] = useState<string | null>(null)

   if (session.length + earlier.length === 0) return <LogEmpty title={t.logEmptyTitle} body={t.logEmptyBody} />

   function group(label: string, entries: readonly ErrorEntry[], earlierSession: boolean) {
      if (entries.length === 0) return null
      return (
         <>
            <LogGroupLabel label={label} count={errorCountText(entries.length, t)} />
            <LogBox>
               {entries.map(entry => (
                  <ErrorLogEntryRow
                     key={entry.id}
                     entry={entry}
                     earlierSession={earlierSession}
                     open={openId === entry.id}
                     onToggle={() => setOpenId(current => current === entry.id ? null : entry.id)}
                  />
               ))}
            </LogBox>
         </>
      )
   }

   return (
      <LogPage>
         {group(t.logThisSession, session, false)}
         {group(t.logEarlier, earlier, true)}
      </LogPage>
   )
}
