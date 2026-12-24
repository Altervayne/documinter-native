// -- React Imports --
import { useEffect, useRef, useState } from 'react'

// -- Type Imports --
import type { Lang, T } from '../lib/i18n'
import type { MintBody } from '../lib/filesystem/mintFile'
import type { QuarantinedNode, TypstEnvelope } from '../lib/typst/emitDocument'
import type { TypstFolder } from '../lib/typst/exportFolder'
import type { ExportQuarantineIssue } from '../lib/typst/exportQuarantine'
import type { NodeId, TypstDocument } from '../lib/typst/model/types'
import type { DocumintSource } from '../lib/typst/model/promote'

// -- Lib Imports --
import { isTauri } from '../lib/platform'
import { exportTypstFile, exportTypstFolder } from '../lib/typst/exportTypst'
import { exportTypstPdf } from '../lib/typst/compilePdf'
import { buildTypstFolder, hasLatexEquation } from '../lib/typst/exportFolder'
import { loadExportFontFiles } from '../lib/typst/exportFonts'
import { typstExportSlug } from '../lib/typst/exportHeader'
import { checkTypstExport, omittedStandIns } from '../lib/typst/exportQuarantine'
import { readTypstExportFiles, readTypstExportIncludesSample, writeTypstExportFiles, writeTypstExportIncludesSample, type TypstExportFiles } from '../lib/typst/exportFilesChoice'
import { promoteDocumintForTypst } from '../lib/typst/documintPromotion'
import { TYPST_DOCUMENT_LOOK } from '../lib/typst/emitDocument'
import { quarantinePanelWording } from '../lib/typst/blockDiagnostics'
import { typstPageWords } from '../lib/typst/pageWords'
import { activeSampleOf } from '../lib/typst/press/sampleValues'
import { reportError, type ErrorOperation, type ErrorTarget } from '../lib/errors'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'

// #############
// # CONSTANTS #
// #############

// A write that settles sooner than this never relabels the button, so a quick export does not flicker.
const EXPORTING_LABEL_DELAY_MS = 400

// #########
// # TYPES #
// #########

type TypstExportTarget = 'single' | 'folder' | 'pdf'

/** How a failed export of each target is logged and what the writer is told. */
function exportFailure(target: TypstExportTarget, t: T): { operation: ErrorOperation; errorTarget: ErrorTarget; shown: string } {
   if (target === 'pdf') return { operation: 'export.typst.pdf', errorTarget: 'pdf', shown: t.exportPdfFailed }
   if (target === 'folder') return { operation: 'export.typst.folder', errorTarget: 'folder', shown: t.exportTypstFolderError }
   return { operation: 'export.typst.file', errorTarget: 'typ', shown: t.exportTypFailed }
}

/** An export held back because the document has blocks that do not compile. */
export interface TypstExportQuestion {
   issues:   ExportQuarantineIssue[]
   document: TypstDocument
}

interface PendingExport extends TypstExportQuestion {
   target: TypstExportTarget
}

export interface TypstExportState {
   files:            TypstExportFiles
   chooseFiles:      (files: TypstExportFiles) => void
   /** Whether a Single .typ of a document filled from data carries the active sample as its default data. */
   includesSample:   boolean
   chooseIncludesSample: (includes: boolean) => void
   /** The sample a document filled from data exports with (data.json, the PDF), or null for a document
    *  without data. */
   dataSampleName:   string | null
   /** The Folder form of the document with nothing left out, for the dialog's summary; null until built. */
   folderPreview:    TypstFolder | null
   slug:             string
   hasLatex:         boolean
   isBusy:           boolean
   isExportingLabel: boolean
   question:         TypstExportQuestion | null
   downloadTyp:      () => void
   savePdf:          () => void
   exportWithout:    () => void
   goToError:        () => void
   dismissQuestion:  () => void
}

interface UseTypstExportOptions {
   body:          MintBody
   /** The tab the body is open in, whose quarantine history the check compiles with; null when unknown. */
   documentKey?:  string | null
   /** True while the .typ format is selected: only then is the document's Typst form worked out ahead. */
   isTypSelected: boolean
   /** Called after a successful export, to toast and close the dialog. */
   onExported:    () => void
   onGoToError?:  (nodeId: NodeId) => void
}

// ###########
// # HELPERS #
// ###########

/** The theme and accent an export prints in: a Typst document's look, or a Documint document's own (never the
 *  HTML export's overrides). */
function printedLookOf(body: MintBody): Pick<TypstEnvelope, 'docTheme' | 'docAccent'> {
   return body.kind === 'typst' ? TYPST_DOCUMENT_LOOK : { docTheme: body.docTheme, docAccent: body.docAccent }
}

/** What the exports print beside the payload: the document's own title, its printed look, the page-number words
 *  of the exported Typst document's language, and the interface's missing-image wording. */
function envelopeOf(body: MintBody, document: TypstDocument, t: T, lang: Lang): TypstEnvelope {
   return {
      title:        body.meta.title,
      ...printedLookOf(body),
      pageWords:    typstPageWords(document.styles.text?.lang, lang),
      missingImage: t.typstMissingImage,
   }
}

function documintSourceOf(body: MintBody & { kind: 'documint' }): DocumintSource {
   const { meta, sections, docTheme, docAccent, presentation, format } = body
   return { meta, sections, docTheme, docAccent, presentation, format }
}

// ########
// # HOOK #
// ########

/**
 * The Typst exports of the dialog: the Files choice and what it previews, and the three exports (Single .typ,
 * Folder, PDF). A Typst document is compiled first, as the page compiles it; when that holds blocks out, the
 * export waits on a question (go to the error, or export without them). A Documint document exports what its
 * promotion produces and is never held.
 */
export function useTypstExport({ body, documentKey = null, isTypSelected, onExported, onGoToError }: UseTypstExportOptions): TypstExportState {
   const { t, lang } = useLang()
   const { showToast } = useToast()
   const dataSampleName = body.kind === 'typst' && (body.typst.press?.fields.length ?? 0) > 0 ? activeSampleOf(body.typst.press)?.name ?? '' : null
   const [files, setFiles]                     = useState<TypstExportFiles>(() => readTypstExportFiles(dataSampleName === null ? 'single' : 'folder'))
   const [includesSample, setIncludesSample]   = useState(readTypstExportIncludesSample)
   const [promoted, setPromoted]               = useState<TypstDocument | null>(null)
   const [folderPreview, setFolderPreview]     = useState<TypstFolder | null>(null)
   const [isBusy, setBusy]                     = useState(false)
   const [isExportingLabel, setExportingLabel] = useState(false)
   const [pending, setPending]                 = useState<PendingExport | null>(null)
   const labelTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

   const typstDocument = body.kind === 'typst' ? body.typst : promoted
   const documintSections = body.kind === 'documint' ? body.sections : null
   const { meta, presentation, format } = body
   const { docTheme, docAccent } = printedLookOf(body)

   // A Documint document's Typst form comes from its promotion, which hashes its images first.
   useEffect(() => {
      if (!isTypSelected || documintSections === null) return
      let isCurrent = true
      const source: DocumintSource = { meta, sections: documintSections, docTheme, docAccent, presentation, format }
      promoteDocumintForTypst(source, t.typstDefaultMasterName)
         .then(document => { if (isCurrent) setPromoted(document) })
         // The tab stays empty; exporting promotes again and says what fails.
         .catch(error => reportError('export.typst.promote', error, { documentKind: 'documint', surface: 'export-dialog' }, { kind: 'degraded' }))
      return () => { isCurrent = false }
   }, [isTypSelected, documintSections, meta, docTheme, docAccent, presentation, format, t])

   useEffect(() => {
      if (!isTypSelected || typstDocument === null) return
      let isCurrent = true
      const envelope: TypstEnvelope = { title: meta.title, docTheme, docAccent, missingImage: t.typstMissingImage }
      void loadExportFontFiles()
         .then(fonts => buildTypstFolder(typstDocument, envelope, { fonts }))
         .then(folder => { if (isCurrent) setFolderPreview(folder) })
         .catch((error: unknown) => reportError('export.typst.folder-preview', error, { surface: 'export-dialog', target: 'folder' }, { kind: 'degraded' }))
      return () => { isCurrent = false }
   }, [isTypSelected, typstDocument, meta.title, docTheme, docAccent, t])

   useEffect(() => () => {
      if (labelTimerRef.current !== null) clearTimeout(labelTimerRef.current)
   }, [])

   function chooseFiles(next: TypstExportFiles): void {
      setFiles(next)
      writeTypstExportFiles(next)
   }

   function chooseIncludesSample(next: boolean): void {
      setIncludesSample(next)
      writeTypstExportIncludesSample(next)
   }

   function startBusy(target: TypstExportTarget): void {
      setBusy(true)
      if (target === 'pdf') return
      labelTimerRef.current = setTimeout(() => setExportingLabel(true), EXPORTING_LABEL_DELAY_MS)
   }

   function endBusy(): void {
      if (labelTimerRef.current !== null) clearTimeout(labelTimerRef.current)
      labelTimerRef.current = null
      setBusy(false)
      setExportingLabel(false)
   }

   async function resolveDocument(): Promise<TypstDocument> {
      if (body.kind === 'typst') return body.typst
      return promoted ?? promoteDocumintForTypst(documintSourceOf(body), t.typstDefaultMasterName)
   }

   async function write(target: TypstExportTarget, document: TypstDocument, quarantine?: ReadonlyMap<NodeId, QuarantinedNode>): Promise<void> {
      const envelope = envelopeOf(body, document, t, lang)
      if (target === 'pdf') await exportTypstPdf(document, envelope, quarantine)
      else if (target === 'folder') await exportTypstFolder(document, envelope, quarantine)
      else await exportTypstFile(document, envelope, quarantine, includesSample)
   }

   /** Without `quarantine`, a Typst document is checked first and may stop on the question; with it, the listed
    *  nodes are left out and nothing is asked again. */
   async function checkAndWrite(target: TypstExportTarget, quarantine?: ReadonlyMap<NodeId, QuarantinedNode>, known?: TypstDocument): Promise<void> {
      const document = known ?? await resolveDocument()
      if (quarantine === undefined && body.kind === 'typst') {
         const check = await checkTypstExport(document, envelopeOf(body, document, t, lang), quarantinePanelWording(document, t), documentKey)
         if (check.kind === 'ask') {
            setPending({ target, document, issues: check.issues })
            return
         }
      }
      await write(target, document, quarantine)
      onExported()
   }

   /** Runs one export, reported with a retry when it fails. */
   async function run(target: TypstExportTarget, quarantine?: ReadonlyMap<NodeId, QuarantinedNode>, known?: TypstDocument): Promise<void> {
      const runOnce = async (): Promise<void> => {
         startBusy(target)
         try {
            await checkAndWrite(target, quarantine, known)
         } catch (error) {
            // The compiler's own diagnostics are the message of a PDF that does not compile: an export that was
            // asked for and failed, so it is logged like any other.
            const { operation, errorTarget, shown } = exportFailure(target, t)
            reportError(operation, error, { documentKind: body.kind, documentTitle: meta.title, target: errorTarget, surface: 'export-dialog' }, {
               shown,
               retry: () => { void runOnce() },
            })
         }
         endBusy()
      }
      await runOnce()
   }

   return {
      files,
      dataSampleName,
      chooseFiles,
      includesSample,
      chooseIncludesSample,
      folderPreview,
      slug:             typstExportSlug(meta.title),
      hasLatex:         typstDocument !== null && hasLatexEquation(typstDocument),
      isBusy,
      isExportingLabel,
      question:         pending === null ? null : { issues: pending.issues, document: pending.document },
      downloadTyp:      () => { if (!isBusy) void run(files) },
      savePdf:          () => {
         if (isBusy) return
         if (!isTauri()) {
            showToast(t.exportTypstPdfDesktopOnly, { type: 'error' })
            return
         }
         void run('pdf')
      },
      exportWithout:    () => {
         if (pending === null) return
         setPending(null)
         void run(pending.target, omittedStandIns(pending.issues), pending.document)
      },
      goToError:        () => {
         const first = pending?.issues[0]
         setPending(null)
         if (first !== undefined) onGoToError?.(first.blockId)
      },
      dismissQuestion:  () => setPending(null),
   }
}
