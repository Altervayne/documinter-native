/*
 * The whole-app fallback: what the window shows when the app itself crashed. It lives above every provider,
 * so it brings its own language (the stored preference) and its own bar with the window controls: the
 * window is frameless and the menu bar that held them is gone. It lists each open document and where its
 * work stands, said honestly: unsaved changes are "kept in a recovery copy" only when that copy was written.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { ChevronDown, CircleCheck, RotateCcw, Save, TriangleAlert } from 'lucide-react'

// -- Library Imports --
import { revealItemInDir } from '@tauri-apps/plugin-opener'

// -- Util Imports --
import { clsx } from '../../lib/clsx'
import { formatReport } from '../../lib/errors'
import { isTauri } from '../../lib/platform'
import { readBinderRegistry } from '../../lib/native/binderRegistry'
import { clockTime, standingOf, type DocumentStanding } from '../../lib/recovery/documentStanding'
import { forgetRestoredTabs } from '../../lib/recovery/restoredTabs'
import { binderPathsIgnoreCase } from '../../lib/recovery/nativeRecoveryCopies'
import type { Lang, T } from '../../lib/i18n'
import type { ErrorEntry } from '../../lib/errors'
import type { MirroredDocument } from '../../lib/recovery/recoveryMirror'

// -- Context Imports --
import { LangProvider, useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { LogoColor, LogoMono } from '../../atoms/Logo'
import { CopyDetailsButton } from '../../molecules/errors/CopyDetailsButton'
import { ErrorMessageBox } from '../../molecules/errors/ErrorMessageBox'
import { WindowControls } from '../../molecules/WindowControls'

// #########
// # TYPES #
// #########

interface AppFallbackProps {
   entry:     ErrorEntry
   documents: readonly MirroredDocument[]
   /** The tabs whose recovery copy was written, or null while the copies are still being written. */
   kept:      ReadonlySet<string> | null
}

interface DocumentLine {
   tabKey:   string
   name:     string
   standing: DocumentStanding
}

// ###########
// # HELPERS #
// ###########

function storedLanguage(): Lang {
   try {
      return localStorage.getItem('documinter-lang') === 'fr' ? 'fr' : 'en'
   } catch {
      // Unreadable storage: the fallback speaks English.
      return 'en'
   }
}

function documentLines(documents: readonly MirroredDocument[], t: T): DocumentLine[] {
   const lines: DocumentLine[] = []
   for (const mirrored of documents) {
      const standing = standingOf(mirrored)
      if (standing !== null) lines.push({ tabKey: mirrored.document.tabKey, name: mirrored.document.meta.title || t.untitledDoc, standing })
   }
   return lines
}

function showWorkingFolder(): void {
   const folder = readBinderRegistry().activePath
   if (folder === null) return
   revealItemInDir(folder).catch((failure: unknown) => console.error('Could not show the working folder', failure))
}

function reloadWithNoDocuments(): void {
   forgetRestoredTabs(readBinderRegistry().activePath, isTauri() && binderPathsIgnoreCase())
   window.location.reload()
}

// #############
// # COMPONENT #
// #############

export function AppFallback(props: AppFallbackProps) {
   const [lang, setLang] = useState(storedLanguage)
   return (
      <LangProvider lang={lang} setLang={setLang}>
         <FallbackScreen {...props} />
      </LangProvider>
   )
}

function FallbackScreen({ entry, documents, kept }: AppFallbackProps) {
   const { t } = useLang()
   const [detailsOpen, setDetailsOpen] = useState(false)
   const lines = documentLines(documents, t)
   const anyKept = kept !== null && lines.some(line => kept.has(line.tabKey))
   const hasFolder = isTauri() && readBinderRegistry().activePath !== null
   const lightTheme = document.documentElement.dataset.theme === 'light'

   return (
      <div className="flex h-full min-h-0 flex-col bg-frame text-text">
         <div data-tauri-drag-region className="shrink-0 flex items-center gap-1 p-1 px-3 min-h-[2.25rem] bg-raised border-b border-border">
            <div className="flex items-center gap-2 mr-3 shrink-0 select-none pointer-events-none">
               {lightTheme
                  ? <LogoMono className="h-6 w-auto" style={{ color: 'var(--color-accent-fill)' }} />
                  : <LogoColor className="h-6 w-auto" />}
               <span className="font-mono text-lg font-bold text-text tracking-tight">Documinter</span>
            </div>
            <div data-tauri-drag-region className="flex-1 self-stretch" />
            {isTauri() && <WindowControls />}
         </div>

         <div className="flex-1 min-h-0 overflow-auto flex items-start justify-center px-6 pt-[72px] pb-8">
            <div role="alert" className="w-[600px] max-w-full flex flex-col gap-4 px-7 py-[26px] rounded-xl border border-border bg-raised shadow-xl">
               <div className="flex items-center gap-2.5 text-lg leading-[26px] font-semibold text-text">
                  <TriangleAlert size={22} className="shrink-0 text-red" />
                  <span>{t.appCrashTitle}</span>
               </div>
               <p className="text-[13px] leading-[1.6] text-text/85">{t.appCrashBody}</p>

               {kept !== null && lines.length > 0 && (
                  <>
                     <span className="text-[0.6rem] font-semibold leading-none tracking-[.05em] uppercase text-muted">{t.appOpenDocuments}</span>
                     <div className="flex flex-col overflow-hidden rounded-lg border border-border divide-y divide-border">
                        {lines.map(line => <DocumentStandingRow key={line.tabKey} line={line} kept={kept.has(line.tabKey)} />)}
                     </div>
                  </>
               )}

               <div className="flex flex-wrap items-center gap-2">
                  <Button variant="primary" onClick={() => window.location.reload()}>
                     <RotateCcw size={14} />{t.appReload}
                  </Button>
                  <CopyDetailsButton text={() => formatReport(entry)} label={t.errorCopyDetails} look="md" />
                  <button
                     type="button"
                     onClick={() => setDetailsOpen(wasOpen => !wasOpen)}
                     aria-expanded={detailsOpen}
                     className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs leading-4 text-muted hover:text-text hover:bg-border/50 transition-colors cursor-pointer"
                  >
                     <span>{t.errorDetails}</span>
                     <ChevronDown size={12} className={clsx('transition-transform duration-150', detailsOpen && 'rotate-180')} />
                  </button>
               </div>
               <p className="text-xs leading-normal text-muted">{anyKept ? t.appReloadHint : t.appReloadHintPlain}</p>
               {detailsOpen && <div className="-mt-1"><ErrorMessageBox text={formatReport(entry)} tall /></div>}

               <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-3 border-t border-border text-xs text-muted">
                  <span>{t.appStopsAgain}</span>
                  <button type="button" onClick={reloadWithNoDocuments} className="underline underline-offset-2 hover:text-text cursor-pointer">
                     {t.appReloadEmpty}
                  </button>
                  {hasFolder && (
                     <>
                        <span>{'\u00B7'}</span>
                        <button type="button" onClick={showWorkingFolder} className="underline underline-offset-2 hover:text-text cursor-pointer">
                           {t.appShowFolder}
                        </button>
                     </>
                  )}
               </div>
            </div>
         </div>
      </div>
   )
}

/** One open document and where its work stands. */
function DocumentStandingRow({ line, kept }: { line: DocumentLine; kept: boolean }) {
   const { t } = useLang()
   const { standing } = line
   let text: string
   let tone: 'saved' | 'kept' | 'risk'
   if (standing.state === 'saved') {
      tone = 'saved'
      text = standing.savedAt === null ? t.saved : t.appDocSaved.replace('{time}', clockTime(standing.savedAt))
   } else if (standing.state === 'unsaved' && standing.savedAt !== null) {
      tone = kept ? 'kept' : 'risk'
      const single = standing.changeCount === 1
      text = (kept ? (single ? t.appDocKeptOne : t.appDocKept) : (single ? t.appDocRiskOne : t.appDocRisk))
         .replace('{count}', String(standing.changeCount))
         .replace('{time}', clockTime(standing.savedAt))
   } else {
      tone = kept ? 'kept' : 'risk'
      text = kept ? t.appDocNeverKept : t.appDocNeverRisk
   }
   return (
      <div className="flex items-center gap-2.5 px-3 py-[9px] text-[12.5px] leading-[18px]">
         <span className="w-[180px] shrink-0 truncate font-medium text-text">{line.name}</span>
         <span className={clsx('flex min-w-0 flex-1 items-center gap-1.5', tone === 'risk' ? 'text-yellow' : 'text-muted')}>
            {tone === 'saved' && <CircleCheck size={13} className="shrink-0 text-green" />}
            {tone === 'kept' && <Save size={13} className="shrink-0 text-text" />}
            {tone === 'risk' && <TriangleAlert size={13} className="shrink-0" />}
            <span>{text}</span>
         </span>
      </div>
   )
}
