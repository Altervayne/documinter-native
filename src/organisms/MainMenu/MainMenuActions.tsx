/*
 * The verbs of a Main menu section, at the right end of row 2 in the band's own button. Home: New document. Binder:
 * New document, New folder and Import... (the page registers what they do, see sectionVerbs). Templates: Import
 * template (likewise). Schemas: New schema (likewise), or Undo and Redo while a schema is open. Error log: Copy all and Clear (which asks first, in the section's strip). Recovery copies:
 * Discard all (likewise). Settings adds its own with its page. The destructive two only set `asking`; the question
 * and the answer are the section's strip, so the page and its verbs share one flag, held by App.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Library Imports --
import { Check, Copy, FilePlus, FolderPlus, Plus, Redo2, Trash2, Undo2, Upload } from 'lucide-react'

// -- Atom Imports --
import { BandButton } from '../../atoms/BandButton'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useRecovery } from '../../contexts/RecoveryContext'

// -- Hook Imports --
import { useCopyFeedback } from '../../hooks/useCopyFeedback'
import { useErrorLog } from '../../hooks/useErrorLog'
import { useOpenSchema } from '../../hooks/useSchemaDraft'

// -- Utils Imports --
import { formatReportLog } from '../../lib/errors'
import { shortcutText } from '../../lib/shortcuts/shortcutText'

// -- Type Imports --
import type { MainMenuSection } from '../../lib/appView'
import type { SchemaSession } from '../../lib/schemaSession'
import type { SectionVerbsRef } from './sectionVerbs'

interface MainMenuActionsProps {
   section:       MainMenuSection
   /** Clear or Discard all was asked for and waits for its answer in the strip. */
   asking:        boolean
   onAsk:         (asking: boolean) => void
   onNewDocument: () => void
   /** What the Binder, Templates and Schemas pages registered for their verbs. */
   verbsRef:      SectionVerbsRef
   schemaSession: SchemaSession
   /** The documents of a schema are under review, over whatever schema is open. */
   isReviewing?:  boolean
}

export function MainMenuActions({ section, asking, onAsk, onNewDocument, verbsRef, schemaSession, isReviewing = false }: MainMenuActionsProps) {
   if (section === 'home') return <Verbs><NewDocument onNewDocument={onNewDocument} /></Verbs>
   if (section === 'binder') return <BinderVerbs verbsRef={verbsRef} />
   if (section === 'templates') return <TemplatesVerbs verbsRef={verbsRef} />
   if (section === 'schemas') return isReviewing ? null : <SchemasVerbs verbsRef={verbsRef} session={schemaSession} />
   if (section === 'errorLog') return <ErrorLogVerbs asking={asking} onAsk={onAsk} />
   if (section === 'recovery') return <RecoveryVerbs asking={asking} onAsk={onAsk} />
   return null
}

function Verbs({ children }: { children: ReactNode }) {
   return <div data-main-menu-actions="" className="shrink-0 self-center flex items-center gap-1 pr-2.5">{children}</div>
}

function NewDocument({ onNewDocument }: { onNewDocument: () => void }) {
   const { t } = useLang()
   return <BandButton icon={<FilePlus size={16} />} label={t.newDocument} name={t.newDocument} title={`${t.newDocument} (${shortcutText('newDocument', t)})`} onClick={onNewDocument} />
}

function BinderVerbs({ verbsRef }: { verbsRef: SectionVerbsRef }) {
   const { t } = useLang()
   return (
      <Verbs>
         <BandButton icon={<FilePlus size={16} />} label={t.newDocument} name={t.newDocument} title={`${t.newDocument} (${shortcutText('newDocument', t)})`} onClick={() => verbsRef.current.newDocument?.()} />
         <BandButton icon={<FolderPlus size={16} />} label={t.binderNewFolder} name={t.binderNewFolder} onClick={() => verbsRef.current.newFolder?.()} />
         <BandButton icon={<Upload size={16} />} label={t.fileImport} name={t.fileImport} onClick={() => verbsRef.current.importFile?.()} />
      </Verbs>
   )
}

function TemplatesVerbs({ verbsRef }: { verbsRef: SectionVerbsRef }) {
   const { t } = useLang()
   return (
      <Verbs>
         <BandButton icon={<Upload size={16} />} label={t.templateImport} name={t.templateImport} onClick={() => verbsRef.current.importTemplate?.()} />
      </Verbs>
   )
}

function SchemasVerbs({ verbsRef, session }: { verbsRef: SectionVerbsRef; session: SchemaSession }) {
   const { t } = useLang()
   const open = useOpenSchema(session)
   if (open === null) return <Verbs><BandButton icon={<Plus size={16} />} label={t.schemaNew} name={t.schemaNew} onClick={() => verbsRef.current.newSchema?.()} /></Verbs>
   return (
      <Verbs>
         <BandButton icon={<Undo2 size={16} />} label={null} name={t.undo} title={`${t.undo} (${shortcutText('undo', t)})`} disabled={!open.canUndo} onClick={session.undo} />
         <BandButton icon={<Redo2 size={16} />} label={null} name={t.redoAction} title={`${t.redoAction} (${shortcutText('redo', t)})`} disabled={!open.canRedo} onClick={session.redo} />
      </Verbs>
   )
}

function ErrorLogVerbs({ asking, onAsk }: Pick<MainMenuActionsProps, 'asking' | 'onAsk'>) {
   const { t } = useLang()
   const { session, earlier } = useErrorLog()
   const { copied, copy } = useCopyFeedback(() => formatReportLog([...session, ...earlier]), 'the error report')
   if (session.length + earlier.length === 0) return null
   return (
      <Verbs>
         <BandButton
            icon={copied ? <Check size={16} /> : <Copy size={16} />}
            label={copied ? t.errorCopied : t.logCopyAll}
            name={t.logCopyAll}
            onClick={copy}
         />
         <BandButton icon={<Trash2 size={16} />} label={t.logClear} name={t.logClear} onClick={() => onAsk(true)} on={asking} />
      </Verbs>
   )
}

function RecoveryVerbs({ asking, onAsk }: Pick<MainMenuActionsProps, 'asking' | 'onAsk'>) {
   const { t } = useLang()
   const recovery = useRecovery()
   if (recovery === null || recovery.rows.here.length + recovery.rows.elsewhere.length === 0) return null
   return (
      <Verbs>
         <BandButton icon={<Trash2 size={16} />} label={t.recoveryDiscardAll} name={t.recoveryDiscardAll} onClick={() => onAsk(true)} on={asking} />
      </Verbs>
   )
}
