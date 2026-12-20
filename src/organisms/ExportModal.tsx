import { useState } from 'react'
import { Download, Copy, Image, Sun, Moon, Printer, TriangleAlert } from 'lucide-react'
import { Button } from '../atoms/Button'
import { AccentSwatchGrid, type AccentSwatchOption, type AccentCustomSwatchOption } from '../molecules/AccentSwatchGrid'
import { ExportTypstFilesGroup } from '../molecules/ExportTypstFilesGroup'
import { ExportQuarantineDialog } from '../molecules/ExportQuarantineDialog'
import { ModalFrame } from '../molecules/ModalFrame'
import { ModalHeader } from '../molecules/ModalHeader'
import type { MintBody } from '../lib/filesystem/mintFile'
import type { NodeId, SampleId } from '../lib/typst/model/types'
import type { ExportOptions } from '../lib/export'
import type { Lang } from '../lib/i18n'
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'
import { useTypstExport } from '../hooks/useTypstExport'
import { useDocumintExport } from '../hooks/useDocumintExport'
import { ACCENT_PRESETS, accentPresetName } from '../lib/constants'
import { imageExportNotes, imageExportSummary } from '../lib/typst/imageExportNotes'

// #########
// # TYPES #
// #########

type ExportFormat = 'html' | 'pdf' | 'markdown' | 'mint' | 'typ'

interface ExportModalProps {
   /** The active document, by kind. The kind drives which format rows show and how the PDF row renders: a
    *  Documint PDF prints the export HTML, a Typst PDF compiles the source through the native engine. Its
    *  own theme and accent are the defaults of the HTML export's overrides. */
   body: MintBody
   /** The tab the document is open in: a Typst export's check compiles with its quarantine history. */
   documentKey?: string | null
   lang: Lang
   onClose: () => void
   /** Opens the document-level Presentation window (watermark / header / nav editing). */
   onOpenPresentation?: () => void
   /** Closes the dialog and shows a Typst document's failing block, from the question an export asks when
    *  blocks do not compile. */
   onGoToTypstError?: (nodeId: NodeId) => void
   /** Closes the dialog and shows a sample's problems, from a warning about an image the sample names. */
   onShowInSample?: (sampleId: SampleId) => void
   /** How many slots set to Warn print past their boxes on the page: the formats that print them say so. */
   typstOverflowSlots?: number
}

// #############
// # COMPONENT #
// #############

/** Format-aware Export dialog; the format selector (HTML / PDF / Markdown / Mint) drives which options
 *  and actions show. Each reuses the document's own serializers. HTML and PDF await ensureTemmlReady()
 *  first because Temml renders math to MathML and loads asynchronously; the others need no await. Mint
 *  is the native document file, a full-fidelity copy that reopens here, the counterpart to Open. */
export function ExportModal({ body, documentKey = null, lang, onClose, onOpenPresentation, onGoToTypstError, onShowInSample, typstOverflowSlots = 0 }: ExportModalProps) {
   const { meta, docTheme: defaultTheme, docAccent: defaultAccent, presentation, format: docFormat } = body
   const isTypst = body.kind === 'typst'
   // Typst has no HTML target, so its dialog opens on the native document file instead of HTML.
   const [format, setFormat] = useState<ExportFormat>(isTypst ? 'mint' : 'html')
   const [theme, setTheme]   = useState<'light' | 'dark'>(defaultTheme)
   const [accent, setAccent] = useState(defaultAccent)
   // Whether the accent grid's "Custom accent..." tile is the selected choice (a genuine selection on
   // par with a preset swatch, not a disclosure toggle). A local flag because this modal owns its own
   // draft accent, independent of the document's.
   const [customAccentSelected, setCustomAccentSelected] = useState(false)
   const { t } = useLang()
   const { showToast } = useToast()

   // Presentation extras + document format ride into the HTML export via ExportOptions; the .md path
   // never sees them (content only). Aliased to docFormat to avoid colliding with this modal's own
   // `format` state (the export FILE format). The paged layout is not threaded in: downloadHTML /
   // printDocument / computeDocumentPages self-measure it from the model.
   const opts: ExportOptions = { theme, accent, lang, presentation, format: docFormat }

   // The Typst exports (.typ in either form, and a Typst document's PDF) snapshot the document's own theme and
   // accent, never the HTML overrides above.
   const typstExport = useTypstExport({
      body,
      documentKey,
      isTypSelected: format === 'typ',
      onExported:    () => {
         showToast(t.downloaded, { type: 'success' })
         onClose()
      },
      onGoToError:   nodeId => onGoToTypstError?.(nodeId),
   })

   const documintExport = useDocumintExport(body, opts, onClose)

   // What the Folder says about images, worked out only while it shows.
   const imageSummary = body.kind === 'typst' && format === 'typ' && typstExport.files === 'folder' ? imageExportSummary(body.typst) : null
   const imageNotes = imageSummary === null ? null : imageExportNotes(imageSummary, t)

   // =======
   //  Render
   // =======

   // PDF prints the paged export, so it is greyed out on an infinite canvas.
   const isPagedDocument = !!docFormat && docFormat.kind !== 'infinite'

   // Two rows: the content serializers above the rendered exports. The labels are extension-only; the
   // explanation lives in the hover tooltip. Typst has no HTML or Markdown target, so it shows only its
   // native / source serializers plus the engine-compiled PDF; a Typst PDF compiles regardless of page
   // format, so it is never gated on isPagedDocument (unlike the Documint print path).
   type FormatOption = { value: ExportFormat; label: string; tooltip: string; disabled?: boolean }
   const FORMAT_ROWS: FormatOption[][] = isTypst
      ? [
           [
              { value: 'mint', label: t.exportFormatMint,  tooltip: t.exportFormatMintTooltip },
              { value: 'typ',  label: t.exportFormatTypst, tooltip: t.exportFormatTypstTooltip },
           ],
           [
              { value: 'pdf', label: t.exportFormatPdf, tooltip: t.exportTypstPdfTooltip },
           ],
        ]
      : [
           [
              { value: 'mint',     label: t.exportFormatMint,     tooltip: t.exportFormatMintTooltip },
              { value: 'markdown', label: t.exportFormatMarkdown, tooltip: t.exportFormatMarkdownTooltip },
              { value: 'typ',      label: t.exportFormatTypst,    tooltip: t.exportFormatTypstTooltip },
           ],
           [
              { value: 'html', label: t.exportFormatHtml, tooltip: t.exportFormatHtmlTooltip },
              { value: 'pdf',  label: t.exportFormatPdf,  tooltip: isPagedDocument ? t.exportFormatPdfTooltip : t.exportPdfNeedsPaged, disabled: !isPagedDocument },
           ],
        ]

   // Accent grid data, built against this modal's own draft `accent` state rather than the live document
   // accent (a modal-scoped override the document never sees until re-applied).
   const isPresetAccentHex = (hex: string) => hex.toLowerCase() === accent.toLowerCase()

   const accentPresetOptions: AccentSwatchOption[] = ACCENT_PRESETS.map(hex => ({
      hex,
      name:   accentPresetName(hex, t),
      active: isPresetAccentHex(hex) && !customAccentSelected,
      onSelect: () => {
         setAccent(hex)
         setCustomAccentSelected(false)
      },
   }))

   const accentCustomOption: AccentCustomSwatchOption = {
      name:     t.bgMenuCustomAccentTitle,
      active:   customAccentSelected || !ACCENT_PRESETS.some(isPresetAccentHex),
      value:    accent,
      onSelect: () => setCustomAccentSelected(true),
      onChange: setAccent,
   }

   // The action row, by format; it sits in the footer, never scrolled away.
   const actions = (
      <>
         {format === 'html' && (
            <>
               <Button variant="ghost" className="flex-1" onClick={() => void documintExport.copyHtml()}>
                  <Copy size={13} />{t.copyHtml}
               </Button>
               <Button variant="primary" className="flex-1" onClick={() => void documintExport.downloadHtml()}>
                  <Download size={13} />{t.download}
               </Button>
            </>
         )}
         {format === 'pdf' && (
            <Button
               variant="primary"
               className="flex-1 disabled:opacity-60 disabled:cursor-not-allowed"
               disabled={isTypst && typstExport.isBusy}
               onClick={isTypst ? typstExport.savePdf : () => void documintExport.savePdf()}
            >
               <Printer size={13} />{t.saveAsPdf}
            </Button>
         )}
         {format === 'markdown' && (
            <Button variant="primary" className="flex-1" onClick={() => void documintExport.downloadMarkdown()}>
               <Download size={13} />{t.download}
            </Button>
         )}
         {format === 'mint' && (
            <Button variant="primary" className="flex-1" onClick={() => void documintExport.downloadMint()}>
               <Download size={13} />{t.download}
            </Button>
         )}
         {format === 'typ' && (
            <Button
               variant="primary"
               className="flex-1 disabled:opacity-60 disabled:cursor-not-allowed"
               disabled={typstExport.isBusy}
               onClick={typstExport.downloadTyp}
            >
               <Download size={13} />{typstExport.isExportingLabel ? t.exportTypstExporting : t.download}
            </Button>
         )}
      </>
   )

   const closeUnlessBusy = () => { if (!typstExport.isBusy) onClose() }

   return (
      <ModalFrame
         onDismiss={closeUnlessBusy}
         label={t.exportOptions}
         className="w-96 max-w-full"
         header={<ModalHeader title={t.exportOptions} className="px-5" onClose={closeUnlessBusy} closeLabel={t.close} />}
         // The format comes first and reshapes the rest of the dialog: the primary strip under the header.
         strip={
            <div className="flex flex-col gap-2 px-5 py-3">
               <span className="font-mono text-xs text-muted uppercase tracking-wider">{t.exportFormat}</span>
               <div className="flex flex-col gap-2">
                  {FORMAT_ROWS.map((row, rowIndex) => (
                     <div key={rowIndex} className="flex gap-2">
                        {row.map(formatOption => (
                           <button
                              key={formatOption.value}
                              title={formatOption.tooltip}
                              // aria-disabled, not `disabled`, so the tooltip still shows on a greyed-out
                              // PDF option (disabled elements swallow title hovers).
                              aria-disabled={formatOption.disabled || undefined}
                              onClick={() => { if (!formatOption.disabled && !typstExport.isBusy) setFormat(formatOption.value) }}
                              className={`flex-1 py-1.5 rounded-lg border bg-raised text-xs font-medium transition-colors
                                 ${format === formatOption.value
                                    ? 'border-accent-fill text-text'
                                    : 'border-border text-muted hover:text-text'
                                 }
                                 ${formatOption.disabled ? ' opacity-40 cursor-not-allowed hover:text-muted' : ''}`}
                           >
                              {formatOption.label}
                           </button>
                        ))}
                     </div>
                  ))}
               </div>
            </div>
         }
         footer={<div className="flex gap-2 border-t border-border px-5 py-3">{actions}</div>}
      >
         <div className="flex flex-col gap-4 px-5 py-4">

            {/* Styling options ride only the Documint HTML / PDF exports. The Typst PDF snapshots the
                document's own theme / accent / format through the emitter, so it shows a description
                instead (like the .typ and .mint serializers). */}
            {!isTypst && (format === 'html' || format === 'pdf') && (
               <>
                  <div className="flex flex-col gap-2">
                     <span className="font-mono text-xs text-muted uppercase tracking-wider">{t.theme}</span>
                     <div className="flex gap-2">
                        {(['light', 'dark'] as const).map(themeOption => (
                           <button
                              key={themeOption}
                              onClick={() => setTheme(themeOption)}
                              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border bg-raised text-xs font-medium transition-colors capitalize
                                 ${theme === themeOption
                                    ? 'border-accent-fill text-text'
                                    : 'border-border text-muted hover:text-text'
                                 }`}
                           >
                              {themeOption === 'light' ? <Sun size={13} /> : <Moon size={13} />}
                              {themeOption === 'light' ? t.light : t.dark}
                           </button>
                        ))}
                     </div>
                  </div>

                  {/* Accent color via the app's shared AccentSwatchGrid (same as the Document menu). The
                      grid ships its own px-3/py-2 dropdown-row padding; the negative-margin wrapper
                      cancels it so the grid sits flush with this modal's other rows. */}
                  <div className="flex flex-col gap-2">
                     <span className="font-mono text-xs text-muted uppercase tracking-wider">{t.accent}</span>
                     <div className="-mx-3 -my-2">
                        <AccentSwatchGrid presets={accentPresetOptions} custom={accentCustomOption} />
                     </div>
                  </div>

                  {/* Opens the non-modal Presentation window (watermark, header, nav editing), where the
                      live editing happens over the visible document. */}
                  {onOpenPresentation && (
                     <button
                        type="button"
                        onClick={onOpenPresentation}
                        className="flex items-center justify-center gap-2 py-1.5 rounded-lg border border-border text-xs font-medium text-muted hover:text-text hover:border-faint transition-colors"
                     >
                        <Image size={13} />{t.presentationOpen}
                     </button>
                  )}
               </>
            )}

            {/* Mint: the native, reopenable document file, no styling options (it snapshots the doc as-is). */}
            {format === 'mint' && (
               <p className="text-xs text-muted leading-relaxed">{t.exportMintDescription}</p>
            )}

            {/* Typst: a one-way .typ source export in one of two forms, no styling options (the preamble
                tracks the document). */}
            {format === 'typ' && (
               <ExportTypstFilesGroup
                  files={typstExport.files}
                  onChooseFiles={typstExport.chooseFiles}
                  includesSample={typstExport.includesSample}
                  onChooseIncludesSample={typstExport.chooseIncludesSample}
                  folderPreview={typstExport.folderPreview}
                  slug={typstExport.slug}
                  hasLatex={typstExport.hasLatex}
                  disabled={typstExport.isBusy}
                  dataSampleName={typstExport.dataSampleName}
                  imageNotes={imageNotes}
                  onShowInSample={onShowInSample}
               />
            )}

            {/* Typst PDF: compiled by the native engine from the doc as-is, no styling options. */}
            {isTypst && format === 'pdf' && (
               <p className="text-xs text-muted leading-relaxed">
                  {t.exportTypstPdfDescription}
                  {typstExport.dataSampleName !== null && ` ${t.exportTypstPdfSample.replace('{name}', () => typstExport.dataSampleName ?? '')}`}
               </p>
            )}

            {isTypst && typstOverflowSlots > 0 && (format === 'pdf' || format === 'typ') && (
               <p className="flex items-start gap-1.5 text-xs leading-relaxed text-yellow">
                  <TriangleAlert size={13} className="mt-[3px] shrink-0" />
                  <span>{typstOverflowSlots === 1 ? t.exportTypstOverflowOne : t.exportTypstOverflowMany.replace('{count}', String(typstOverflowSlots))}</span>
               </p>
            )}
         </div>

         {typstExport.question !== null && (
            <ExportQuarantineDialog
               title={meta.title || t.untitledDoc}
               issues={typstExport.question.issues}
               typstDocument={typstExport.question.document}
               onGoToError={typstExport.goToError}
               onExportWithout={typstExport.exportWithout}
               onCancel={typstExport.dismissQuestion}
            />
         )}
      </ModalFrame>
   )
}
