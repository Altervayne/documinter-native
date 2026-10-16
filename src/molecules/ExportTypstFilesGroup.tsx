// -- Icon Imports --
import { Database, FileCode, FolderArchive, Image, ImageOff, TriangleAlert } from 'lucide-react'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { TypstExportFiles } from '../lib/typst/exportFilesChoice'
import type { TypstFolder } from '../lib/typst/exportFolder'
import type { ImageExportNotes } from '../lib/typst/imageExportNotes'
import type { SampleId } from '../lib/typst/model/types'

// -- Component Imports --
import { Button } from '../atoms/Button'
import { Checkbox } from '../atoms/Checkbox'

// -- Lib / Context Imports --
import { formatByteSize } from '../lib/byteSize'
import { typstFolderAssetSummary, typstFolderContents } from '../lib/typst/exportFolder'
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

interface ExportTypstFilesGroupProps {
   files:         TypstExportFiles
   onChooseFiles: (files: TypstExportFiles) => void
   /** Whether a Single .typ carries the sample; asked only for a document filled from data. */
   includesSample: boolean
   onChooseIncludesSample: (includes: boolean) => void
   /** The Folder form the summary and the contents box describe; null while it is being built. */
   folderPreview: TypstFolder | null
   slug:          string
   hasLatex:      boolean
   disabled:      boolean
   /** The sample data.json holds, for a document filled from data; null otherwise. */
   dataSampleName: string | null
   /** What the Folder says about images (K9): the sample images it carries and the warnings; none of it blocks the
    *  download. Null for a document not filled from data. */
   imageNotes?:    ImageExportNotes | null
   /** Closes the dialog and opens a sample's window on its problems. */
   onShowInSample?: (sampleId: SampleId) => void
}

// #############
// # COMPONENT #
// #############

/** The .typ export's Files group: Single .typ or Folder (.zip), drawn like the dialog's Theme row, for a Single
 *  .typ of a document filled from data whether it carries the sample, then the chosen form's description, the
 *  Folder contents, the image summary, for a document filled from data the sample images and the file path
 *  warnings, and, for a document with LaTeX math, the placeholder note. */
export function ExportTypstFilesGroup({
   files, onChooseFiles, includesSample, onChooseIncludesSample, folderPreview, slug, hasLatex, disabled, dataSampleName, imageNotes = null, onShowInSample,
}: ExportTypstFilesGroupProps) {
   const { t } = useLang()
   const isFolder = files === 'folder'

   const options: { value: TypstExportFiles; label: string; tooltip: string; icon: ReactNode }[] = [
      { value: 'single', label: t.exportTypstSingle, tooltip: t.exportTypstSingleTooltip, icon: <FileCode size={13} /> },
      { value: 'folder', label: t.exportTypstFolder, tooltip: t.exportTypstFolderTooltip, icon: <FolderArchive size={13} /> },
   ]

   const contents = typstFolderContents(slug, folderPreview ?? { source: '', dataFiles: [], assets: [], fonts: [] })
   const summary = folderPreview === null ? null : typstFolderAssetSummary(folderPreview)
   const size = summary === null ? '' : formatByteSize(summary.bytes, { kilobytes: t.sizeKilobytes, megabytes: t.sizeMegabytes, decimalSeparator: t.decimalSeparator })
   let summaryLine: string | null = null
   if (summary !== null) {
      if (summary.count === 0) summaryLine = t.exportTypstNoImages
      else if (summary.count === 1) summaryLine = t.exportTypstImageCountOne.replace('{size}', () => size)
      else summaryLine = t.exportTypstImageCountMany.replace('{count}', String(summary.count)).replace('{size}', () => size)
   }

   return (
      <>
         <div className="flex flex-col gap-2">
            <span className="font-mono text-xs text-muted uppercase tracking-wider">{t.exportTypstFiles}</span>
            <div className="flex gap-2">
               {options.map(option => (
                  <button
                     key={option.value}
                     type="button"
                     title={option.tooltip}
                     onClick={() => { if (!disabled) onChooseFiles(option.value) }}
                     className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-xs font-medium transition-colors
                        ${files === option.value
                           ? 'bg-raised border-accent-fill text-text'
                           : 'border-border text-muted hover:text-text'
                        }`}
                  >
                     {option.icon}
                     {option.label}
                  </button>
               ))}
            </div>
         </div>

         {!isFolder && dataSampleName !== null && (
            <Checkbox
               checked={includesSample}
               onChange={onChooseIncludesSample}
               disabled={disabled}
               label={t.exportTypstIncludeSample.replace('{name}', () => dataSampleName)}
               className="self-start text-xs text-text"
            />
         )}

         <p className="text-xs text-muted leading-relaxed">
            {dataSampleName === null
               ? (isFolder ? t.exportTypstFolderDescription : t.exportTypstSingleDescription)
               : withCommands(isFolder
                  ? t.exportTypstFolderDataDescription.replace('{file}', () => `${slug}.typ`)
                  : includesSample
                     ? t.exportTypstSingleDataDescription.replace('{name}', () => dataSampleName)
                     : t.exportTypstSingleNoDataDescription)}
         </p>

         {isFolder && (
            <div className="rounded-md border border-border bg-control px-2.5 py-2 font-mono text-[0.7rem] leading-relaxed text-muted whitespace-pre overflow-hidden">
               {contents.lines.map((line, lineIndex) => (
                  <span key={lineIndex} className="block overflow-hidden text-ellipsis">{line}</span>
               ))}
               {contents.moreCount > 0 && (
                  <span className="block overflow-hidden text-ellipsis">{`${dataSampleName === null ? '    ' : '  '}${t.exportTypstMoreAssets.replace('{count}', String(contents.moreCount))}`}</span>
               )}
            </div>
         )}

         {isFolder && dataSampleName !== null && (
            <p className="flex items-center gap-1.5 text-xs leading-normal text-muted">
               <Database size={13} className="shrink-0 text-data" />
               <span>{t.exportTypstDataDefault.replace('{name}', () => dataSampleName)}</span>
            </p>
         )}

         {isFolder && imageNotes?.imagesLine != null && (
            <p data-export-images-line className="flex items-center gap-1.5 text-xs leading-normal text-muted">
               <Image size={13} className="shrink-0 text-data" />
               <span>{imageNotes.imagesLine}</span>
            </p>
         )}
         {isFolder && imageNotes?.fieldsWarning != null && (
            <p data-export-warning className="flex items-start gap-2 rounded-md bg-yellow/12 px-2.5 py-1.5 text-xs leading-relaxed text-text">
               <TriangleAlert size={14} className="mt-[3px] shrink-0 text-yellow" />
               <span>{imageNotes.fieldsWarning}</span>
            </p>
         )}
         {isFolder && imageNotes?.sampleWarnings.map(warning => (
            <div key={warning.sampleId} data-export-missing={warning.sampleId} className="flex items-start gap-2 rounded-md bg-yellow/12 px-2.5 py-1.5 text-xs leading-relaxed text-text">
               <ImageOff size={14} className="mt-[3px] shrink-0 text-yellow" />
               <span className="flex min-w-0 flex-col items-start gap-1.5">
                  {warning.text}
                  {onShowInSample !== undefined && <Button variant="default" size="sm" onClick={() => onShowInSample(warning.sampleId)}>{t.typstExportShowInSample}</Button>}
               </span>
            </div>
         ))}

         {summaryLine !== null && <p className="text-xs text-muted leading-relaxed">{summaryLine}</p>}
         {hasLatex && <p className="text-xs text-muted leading-relaxed">{t.exportTypstLatexNote}</p>}
      </>
   )
}

/** A description with its command line set in code: the text from "typst compile" or "--input" on, up to the
 *  closing period. */
function withCommands(text: string): ReactNode {
   const match = /(typst compile .*|--input data=\S+)/.exec(text)
   if (match === null) return text
   const command = match[1].replace(/\.$/, '')
   const start = match.index
   return (
      <>
         {text.slice(0, start)}
         <code className="font-mono text-[11px] text-text [overflow-wrap:anywhere]">{command}</code>
         {text.slice(start + command.length)}
      </>
   )
}
