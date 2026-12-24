/*
 * The Export dialog's own-format exports: HTML (file or clipboard), the printed PDF, Markdown and the `.mint`
 * file. Each runs to its toast and closes the dialog, or is reported with the words the writer sees and a Try
 * again: writing the same export again is harmless.
 */

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'

// -- Lib Imports --
import { downloadMint } from '../lib/documentBackupFile'
import { reportError } from '../lib/errors'
import { generateExportHTML, type ExportOptions } from '../lib/export'
import { buildPagedExport, computeDocumentPages, downloadHTML, printDocument, withExportFonts } from '../lib/exportLayout'
import { exportMarkdownFile } from '../lib/markdown'
import { ensureTemmlReady } from '../lib/math'
import { buildPdfOutline } from '../lib/pdfOutline'
import { savePdf } from '../lib/platform/fileTransfer'
import { slugify } from '../lib/text'

// -- Type Imports --
import type { ErrorOperation, ErrorTarget } from '../lib/errors'
import type { MintBody } from '../lib/filesystem/mintFile'

export interface DocumintExport {
   downloadHtml:     () => Promise<void>
   copyHtml:         () => Promise<void>
   savePdf:          () => Promise<void>
   downloadMarkdown: () => Promise<void>
   downloadMint:     () => Promise<void>
}

/** HTML and PDF wait for the equation renderer first, so a fresh load exports equations rather than a
 *  "still loading" error. `options` carries the dialog's theme and accent overrides; the `.mint` file is the
 *  document as it is. */
export function useDocumintExport(body: MintBody, options: ExportOptions, onClose: () => void): DocumintExport {
   const { t } = useLang()
   const { showToast } = useToast()
   const { meta, format } = body
   const sections = body.kind === 'documint' ? body.sections : []

   async function attempt(operation: ErrorOperation, target: ErrorTarget, shown: string, run: () => Promise<void>): Promise<void> {
      const runOnce = async (): Promise<void> => {
         try {
            await run()
         } catch (error) {
            reportError(operation, error, { documentKind: body.kind, documentTitle: meta.title, target, surface: 'export-dialog' }, {
               shown,
               retry: () => { void runOnce() },
            })
         }
      }
      await runOnce()
   }

   return {
      downloadHtml: () => attempt('export.html', 'html', t.exportHtmlFailed, async () => {
         await ensureTemmlReady()
         await downloadHTML(meta, sections, options)
         showToast(t.downloaded, { type: 'success' })
         onClose()
      }),
      copyHtml: () => attempt('export.html-copy', 'html', t.copyHtmlFailed, async () => {
         await ensureTemmlReady()
         // Self-measure the paged layout so the copied HTML paginates from the model, not editor state.
         const fontOptions = await withExportFonts(options)
         const { pages } = await computeDocumentPages(meta, sections, fontOptions)
         const html = generateExportHTML(meta, sections, pages.length > 0 ? { ...fontOptions, pagedLayout: pages } : fontOptions)
         await navigator.clipboard.writeText(html)
         showToast(t.htmlCopied, { type: 'success' })
         onClose()
      }),
      // On native Windows, a save dialog then a WebView2 render straight to the file; everywhere else (and on a
      // native failure) the browser print dialog over the same export HTML. Paged documents only.
      savePdf: () => attempt('export.pdf', 'pdf', t.exportPdfFailed, async () => {
         await ensureTemmlReady()
         const { html, pages } = await buildPagedExport(meta, sections, options)
         const { bookmarksMissing } = await savePdf({
            suggestedName: slugify(meta.title) + '.pdf',
            html,
            landscape:     format?.kind === 'a4-landscape',
            outline:       buildPdfOutline(body.kind === 'documint' ? body.presentation?.nav : undefined, sections, pages),
            expectedPages: pages.length,
            fallback:      () => printDocument(meta, sections, options),
         })
         if (bookmarksMissing) showToast(t.pdfSavedWithoutBookmarks, { type: 'warning' })
         onClose()
      }),
      downloadMarkdown: () => attempt('export.markdown', 'markdown', t.exportMarkdownFailed, async () => {
         await exportMarkdownFile(sections, meta)
         showToast(t.markdownExported, { type: 'success' })
         onClose()
      }),
      downloadMint: () => attempt('export.mint', 'mint', t.exportMintFailed, async () => {
         await downloadMint(body)
         showToast(t.downloaded, { type: 'success' })
         onClose()
      }),
   }
}
