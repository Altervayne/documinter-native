/*
 * The update prompt: a dialog that opens when a check finds a newer version. It names the version with a short
 * excerpt of the release notes; Update now turns it into a progress bar until the installer takes over and the
 * app restarts. A failed install, or work that could not be saved first, shows its reason with a retry. Later
 * closes it and remembers the version, so startup stays quiet about it until a newer one ships. Mount once: it also
 * schedules the check after launch. A pre-release says that it is one; one that installs by itself counts down here
 * first, with a way to refuse.
 */

// -- React Imports --
import { useEffect } from 'react'

// -- Icon Imports --
import { TriangleAlert } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../atoms/Button'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Molecule Imports --
import { ModalFrame } from '../molecules/ModalFrame'
import { ModalHeader } from '../molecules/ModalHeader'

// -- Hook Imports --
import { useAutomaticUpdateNotice } from '../hooks/useAutomaticUpdateNotice'
import { useStartupUpdateCheck } from '../hooks/useStartupUpdateCheck'

// -- Utils Imports --
import { fillCounted } from '../lib/errors'
import { isPreRelease } from '../lib/updater/releaseVersion'
import { COUNTDOWN_SECONDS, dismissUpdatePrompt, installAnnouncedUpdate, useUpdater } from '../lib/updater/updaterStore'
import { notesExcerpt, updateOf } from '../lib/updater/updaterMachine'

// #############
// # CONSTANTS #
// #############

/** How many lines of the release notes the prompt shows. */
const NOTES_EXCERPT_LINES = 6

// #############
// # COMPONENT #
// #############

export function UpdateDialog() {
   useStartupUpdateCheck()
   useAutomaticUpdateNotice()
   const { state, promptOpen } = useUpdater()
   const update = updateOf(state)
   const open = promptOpen && update !== null
   const installing = state.kind === 'downloading' || state.kind === 'ready'

   useEffect(() => {
      if (!open || installing) return
      function handleKeyDown(event: KeyboardEvent): void {
         if (event.key === 'Escape') dismissUpdatePrompt()
      }
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
   }, [open, installing])

   if (!open) return null
   return <UpdateDialogContent />
}

function UpdateDialogContent() {
   const { t } = useLang()
   const { state } = useUpdater()
   const update = updateOf(state)!
   const notes = notesExcerpt(update.notes, NOTES_EXCERPT_LINES)

   if (state.kind === 'downloading' || state.kind === 'ready') {
      const fraction = state.kind === 'ready' ? 1 : state.progress
      return (
         <ModalFrame
            label={t.updateDialogTitle}
            className="w-full max-w-sm"
            header={<ModalHeader title={t.updateDialogTitle} />}
         >
            <div className="flex flex-col gap-3 px-4 py-4">
               <p className="text-sm text-muted leading-relaxed">{t.updateDownloading.replace('{version}', update.version)}</p>
               <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={fraction === null ? undefined : Math.round(fraction * 100)}
                  className="h-1.5 overflow-hidden rounded-full bg-control"
               >
                  <div
                     className={`h-full bg-accent-fill transition-[width] duration-100 ${fraction === null ? 'w-1/3 animate-pulse' : ''}`}
                     style={fraction === null ? undefined : { width: `${Math.round(fraction * 100)}%` }}
                  />
               </div>
            </div>
         </ModalFrame>
      )
   }

   const notesBox = notes === '' ? null : <p className="whitespace-pre-line rounded-md bg-control px-3 py-2 text-xs leading-relaxed text-muted">{notes}</p>

   if (state.kind === 'counting') {
      return (
         <ModalFrame
            label={t.preReleaseInstalling}
            className="w-full max-w-sm"
            header={<ModalHeader title={t.preReleaseInstalling} onClose={dismissUpdatePrompt} closeLabel={t.preReleaseNotNow} />}
            footer={
               <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
                  <Button size="sm" variant="ghost" onClick={dismissUpdatePrompt}>{t.preReleaseNotNow}</Button>
                  <Button size="sm" variant="primary" onClick={() => void installAnnouncedUpdate()}>{t.preReleaseRestart}</Button>
               </div>
            }
         >
            <div className="flex flex-col gap-3 px-4 py-4">
               <p className="text-sm text-muted leading-relaxed">{fillCounted(state.seconds, t.preReleaseCountOne, t.preReleaseCount, { version: update.version })}</p>
               <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-control">
                  <div className="h-full bg-accent-fill transition-[width] duration-1000 ease-linear" style={{ width: `${(state.seconds / COUNTDOWN_SECONDS) * 100}%` }} />
               </div>
               {notesBox}
            </div>
         </ModalFrame>
      )
   }

   const failed = state.kind === 'error'
   const held = state.kind === 'held'
   const isUnfinished = !failed && !held && isPreRelease(update.version)
   const title = failed ? t.updateFailedTitle : isUnfinished ? t.preReleaseTitle : t.updateDialogTitle
   let body = t.updateDialogBody.replace('{version}', update.version)
   if (held) body = state.message
   if (failed) body = t.updateInstallFailed.replace('{reason}', () => state.message)
   return (
      <ModalFrame
         onDismiss={dismissUpdatePrompt}
         label={title}
         className="w-full max-w-sm"
         header={<ModalHeader title={title} onClose={dismissUpdatePrompt} closeLabel={t.updateLater} />}
         footer={
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border">
               <Button size="sm" variant="ghost" onClick={dismissUpdatePrompt}>{t.updateLater}</Button>
               <Button size="sm" variant="primary" onClick={() => void installAnnouncedUpdate()}>
                  {failed || held ? t.updateRetry : t.updateNow}
               </Button>
            </div>
         }
      >
         <div className="flex flex-col gap-3 px-4 py-3">
            <p className="text-sm text-muted leading-relaxed">
               {body}
            </p>
            {isUnfinished && (
               <p className="flex gap-2 rounded-md border border-yellow/50 bg-yellow/10 px-3 py-2 text-xs leading-relaxed text-text">
                  <TriangleAlert size={16} className="mt-px shrink-0 text-yellow" />
                  <span>{t.preReleaseNote}</span>
               </p>
            )}
            {!failed && !held && notesBox}
         </div>
      </ModalFrame>
   )
}
