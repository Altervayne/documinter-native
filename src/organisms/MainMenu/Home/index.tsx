/*
 * Home, the Main menu's first section and the landing with nothing open: how many documents are open (each a row
 * that returns to it), three equal actions (a new Documint document, a new Typst document, the Binder), this
 * Binder's recent documents each on its own card, and the shortcuts. Nothing on it is promoted over the rest, so it
 * has no primary button. The strip under the section tab names the open Binder and, natively, its folder.
 */

// -- React Imports --
import { useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'

// -- Icon Imports --
import { FilePlus, FileType, Library } from 'lucide-react'

// -- Component Imports --
import { KindMark } from '../../../atoms/KindMark'
import { LogoColor } from '../../../atoms/Logo'
import { SectionStrip } from '../SectionParts'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useNativeBinderControls } from '../../../contexts/NativeBinderContext'

// -- Hook Imports --
import { useRecentDocuments } from '../../../hooks/useRecentDocuments'

// -- Utils Imports --
import { fillShown } from '../../../lib/errors'
import { formatRelativeTime } from '../../../lib/relativeTime'
import { shortcutText } from '../../../lib/shortcuts/shortcutText'

// -- Type Imports --
import type { DocumentKind } from '../../../types'
import type { RecentDocument } from '../../../lib/recentDocuments'

/** One open tab as Home lists it. */
export interface HomeOpenTab {
   tabKey: string
   title:  string
   kind:   DocumentKind
   press:  boolean
   /** The tab Back returns to. */
   active: boolean
}

interface HomeProps {
   /** The open Binder's name. */
   binderName:     string
   /** Bumped when the Binder's documents change behind this page's back (an import, a promotion). */
   refreshToken:   number
   /** The open tabs, in strip order; empty with nothing open. */
   openTabs:       readonly HomeOpenTab[]
   onNewDocument:  (kind: DocumentKind) => void
   onOpenBinder:   () => void
   onOpenDocument: (documentId: string) => void
   /** Makes the tab active and returns to the workspace. */
   onActivateTab:  (tabKey: string) => void
}

const CARD = 'rounded-lg bg-raised ring-1 ring-border transition-colors hover:bg-hover cursor-pointer text-left'

export function Home({ binderName, refreshToken, openTabs, onNewDocument, onOpenBinder, onOpenDocument, onActivateTab }: HomeProps) {
   const { t } = useLang()
   const binderPath = useNativeBinderControls()?.activePath ?? null
   const { documents, loading } = useRecentDocuments(refreshToken)
   const binder = { binder: binderName }
   const hasOpen = openTabs.length > 0

   return (
      <>
         <SectionStrip>
            <Library size={14} className="shrink-0" />
            <b className="shrink-0 font-semibold text-text">{binderName}</b>
            {binderPath !== null && <span className="min-w-0 truncate font-mono text-[11px]" title={binderPath}>{binderPath}</span>}
         </SectionStrip>
         <div data-start-surface="" className="flex-1 min-h-0 overflow-y-auto flex justify-center bg-start">
            <div className="w-full max-w-[640px] px-6 pt-[34px] pb-[30px] flex flex-col gap-[22px]">
               <div className="flex items-center gap-3">
                  <LogoColor className="h-8 w-auto shrink-0" />
                  <div className="min-w-0 text-[13px] text-muted">
                     <div className="text-[17px] leading-6 font-semibold text-text">
                        {hasOpen
                           ? (openTabs.length === 1 ? t.homeOpenOne : t.homeOpenCount.replace('{count}', String(openTabs.length)))
                           : t.startNoDocument}
                     </div>
                     <div className="truncate">{binderName}</div>
                  </div>
               </div>

               {hasOpen && <OpenTabList tabs={openTabs} onActivate={onActivateTab} />}

               <div className="grid grid-cols-3 gap-2.5">
                  <StartAction icon={<FilePlus size={18} />} title={t.startNewDocumint} line={t.startDocumintLine} onClick={() => onNewDocument('documint')} />
                  <StartAction icon={<FileType size={18} />} title={t.startNewTypst} line={t.startTypstLine} onClick={() => onNewDocument('typst')} />
                  <StartAction icon={<Library size={18} />} title={t.startOpenBinder} line={fillShown(t.startBinderLine, binder)} shortcut={shortcutText('openBinder', t)} onClick={onOpenBinder} />
               </div>

               <section>
                  <div className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                     <span className="min-w-0 truncate">{fillShown(t.startRecent, binder)}</span>
                     {documents.length > 0 && (
                        <button
                           type="button"
                           onClick={onOpenBinder}
                           className="ml-auto shrink-0 text-xs font-medium normal-case tracking-normal text-accent-text hover:underline cursor-pointer"
                        >
                           {t.startShowAll}
                        </button>
                     )}
                  </div>
                  {documents.length > 0
                     ? <RecentDocumentList documents={documents} onOpen={onOpenDocument} />
                     : !loading && <p className="px-2 py-2.5 text-xs text-muted">{t.startEmptyBinder}</p>}
               </section>

               <section>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{t.startHintsTitle}</div>
                  <div className="flex flex-wrap gap-x-[18px] gap-y-1.5 text-xs text-muted">
                     <ShortcutHint keys={shortcutText('newDocument', t)} label={t.hintNew} />
                     <ShortcutHint keys={shortcutText('openBinder', t)} label={t.hintOpen} />
                     <ShortcutHint keys={shortcutText('switchBinder', t)} label={t.hintSwitch} />
                     {hasOpen && <ShortcutHint keys={shortcutText('backToDocuments', t)} label={t.hintMainMenu} />}
                  </div>
               </section>
            </div>
         </div>
      </>
   )
}

// ##################################
// # SHARED PRIMITIVES (FILE-LOCAL) #
// ##################################

function ShortcutKey({ keys }: { keys: string }) {
   return (
      <kbd className="inline-flex h-[18px] items-center rounded border border-border bg-control px-[5px] font-mono text-[11px] leading-none text-muted">
         {keys}
      </kbd>
   )
}

function ShortcutHint({ keys, label }: { keys: string; label: string }) {
   return (
      <span className="inline-flex items-center gap-1.5">
         <ShortcutKey keys={keys} />
         {label}
      </span>
   )
}

interface StartActionProps {
   icon:      ReactNode
   title:     string
   line:      string
   shortcut?: string
   onClick:   () => void
}

function StartAction({ icon, title, line, shortcut, onClick }: StartActionProps) {
   return (
      <button type="button" onClick={onClick} className={`${CARD} flex flex-col items-start gap-2 px-3 pt-3 pb-[11px]`}>
         <span className="text-muted">{icon}</span>
         <span className="text-[13px] font-semibold text-text">{title}</span>
         <span className="text-[11.5px] leading-snug text-muted">{line}</span>
         {shortcut !== undefined && <span className="mt-auto"><ShortcutKey keys={shortcut} /></span>}
      </button>
   )
}

interface OpenTabListProps {
   tabs:       readonly HomeOpenTab[]
   onActivate: (tabKey: string) => void
}

/** One row per open tab, in strip order; a click makes it the active tab and returns to the workspace. */
function OpenTabList({ tabs, onActivate }: OpenTabListProps) {
   const { t } = useLang()
   return (
      <div className="flex flex-col gap-1.5" data-open-documents="">
         {tabs.map(tab => (
            <button
               key={tab.tabKey}
               type="button"
               data-open-tab={tab.tabKey}
               aria-current={tab.active ? 'true' : undefined}
               onClick={() => onActivate(tab.tabKey)}
               className={`${CARD} flex h-10 w-full items-center gap-2.5 px-3 text-[13px] text-text`}
            >
               <KindMark kind={tab.kind} press={tab.press} tone="list" />
               <span className="min-w-0 flex-1 truncate">{tab.title}</span>
               {tab.active && <span className="shrink-0 text-[11.5px] text-muted">{t.binderCurrentlyEditing}</span>}
            </button>
         ))}
      </div>
   )
}

interface RecentDocumentListProps {
   documents: RecentDocument[]
   onOpen:    (documentId: string) => void
}

/** One card per document. Up and Down move between the cards; Enter opens, as on any button. */
function RecentDocumentList({ documents, onOpen }: RecentDocumentListProps) {
   const { t, lang } = useLang()
   const rowRefs = useRef<(HTMLButtonElement | null)[]>([])

   function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (step === 0) return
      event.preventDefault()
      rowRefs.current[Math.min(documents.length - 1, Math.max(0, index + step))]?.focus()
   }

   return (
      <div className="flex flex-col gap-1.5" data-recent-documents="">
         {documents.map((recent, index) => (
            <button
               key={recent.id}
               ref={element => { rowRefs.current[index] = element }}
               type="button"
               onClick={() => onOpen(recent.id)}
               onKeyDown={event => handleKeyDown(event, index)}
               className={`${CARD} flex h-10 w-full items-center gap-2.5 px-3 text-[13px] text-text`}
            >
               <KindMark kind={recent.kind} press={recent.press} tone="list" />
               <span className="max-w-[260px] shrink-0 truncate">{recent.title || t.untitledDoc}</span>
               <span className="min-w-0 flex-1 truncate text-[11.5px] text-muted">{recent.folderPath}</span>
               <span className="shrink-0 text-[11.5px] text-muted">{formatRelativeTime(recent.touchedAt, lang)}</span>
            </button>
         ))}
      </div>
   )
}
