// -- Icon Imports --
import { FileCode, FolderArchive } from 'lucide-react'

// -- Type Imports --
import type { ReactNode } from 'react'
import type { TypstExportFiles } from '../lib/typst/exportFilesChoice'
import type { TypstFolder } from '../lib/typst/exportFolder'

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
   /** The Folder form the summary and the contents box describe; null while it is being built. */
   folderPreview: TypstFolder | null
   slug:          string
   hasLatex:      boolean
   disabled:      boolean
}

// #############
// # COMPONENT #
// #############

/** The .typ export's Files group: Single .typ or Folder (.zip), drawn like the dialog's Theme row, then the
 *  chosen form's description, the Folder contents, the image summary and, for a document with LaTeX math, the
 *  placeholder note. */
export function ExportTypstFilesGroup({ files, onChooseFiles, folderPreview, slug, hasLatex, disabled }: ExportTypstFilesGroupProps) {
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
                           ? 'bg-accent/10 border-accent/50 text-accent'
                           : 'border-border text-muted hover:text-text'
                        }`}
                  >
                     {option.icon}
                     {option.label}
                  </button>
               ))}
            </div>
         </div>

         <p className="text-xs text-muted leading-relaxed">{isFolder ? t.exportTypstFolderDescription : t.exportTypstSingleDescription}</p>

         {isFolder && (
            <div className="rounded-md border border-border bg-el/50 px-2.5 py-2 font-mono text-[0.7rem] leading-relaxed text-muted whitespace-pre overflow-hidden">
               {contents.lines.map((line, lineIndex) => (
                  <span key={lineIndex} className="block overflow-hidden text-ellipsis">{line}</span>
               ))}
               {contents.moreCount > 0 && (
                  <span className="block overflow-hidden text-ellipsis">{`    ${t.exportTypstMoreAssets.replace('{count}', String(contents.moreCount))}`}</span>
               )}
            </div>
         )}

         {summaryLine !== null && <p className="text-xs text-muted leading-relaxed">{summaryLine}</p>}
         {hasLatex && <p className="text-xs text-muted leading-relaxed">{t.exportTypstLatexNote}</p>}
      </>
   )
}
