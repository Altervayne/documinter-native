// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { LayoutTemplate, Plus } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Lib Imports --
import { clsx } from '../../lib/clsx'
import { pageSizeMm } from '../../lib/typst/paperCatalog'
import { paperTag } from '../../lib/typst/templateWords'

// -- Component Imports --
import { TypstTemplateThumbnail } from '../TypstTemplateThumbnail'

// -- Type Imports --
import type { PageShape } from '../../lib/typst/paperCatalog'
import type { TypstTemplate } from '../../lib/typst/templateLibrary/typstTemplate'

interface TypstLibraryListProps {
   templates:  TypstTemplate[]
   isLoading:  boolean
   /** The chosen template's id; null for Blank. */
   selectedId: string | null
   /** The page chosen on the right, which Blank is drawn in and named by. */
   page:       PageShape
   onSelect:   (template: TypstTemplate | null) => void
   /** A double-click on a template creates from it at once. */
   onCreate:   () => void
}

// Page one is fitted in this box, in its paper's shape.
const THUMBNAIL_BOX_WIDTH_PX  = 34
const THUMBNAIL_BOX_HEIGHT_PX = 44

/** The Typst template library of the New document dialog: Blank first, in the chosen paper's shape and named by
 *  it, then the saved Typst templates, each with page one, its name and its paper. With none saved, the empty
 *  library's hint. */
export function TypstLibraryList({ templates, isLoading, selectedId, page, onSelect, onCreate }: TypstLibraryListProps) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const size = pageSizeMm(page)
   const scale = Math.min(THUMBNAIL_BOX_WIDTH_PX / size.width, THUMBNAIL_BOX_HEIGHT_PX / size.height)

   return (
      <div role="listbox" aria-label={t.binderTemplates} data-new-document-library="" className="w-62 shrink-0 border-r border-border bg-dialog-side overflow-y-auto p-2 flex flex-col gap-1">
         <LibraryRow
            name={t.newDocumentBlank}
            meta={paperTag(page.paper, page.landscape, t, lengthFormat)}
            isSelected={selectedId === null}
            onSelect={() => onSelect(null)}
            thumbnail={
               <span
                  data-blank-page=""
                  className={clsx(
                     'inline-flex items-center justify-center rounded-[1.5px] border border-dashed',
                     selectedId === null ? 'border-accent-fill text-accent-text' : 'border-text/40 text-muted',
                  )}
                  style={{ width: `${(size.width * scale).toFixed(1)}px`, height: `${(size.height * scale).toFixed(1)}px` }}
               >
                  <Plus size={12} />
               </span>
            }
         />
         <div className="my-1 h-px bg-border mx-1 shrink-0" />
         {templates.map(template => {
            const master = template.typst.masters[0]
            return (
               <LibraryRow
                  key={template.id}
                  name={template.name}
                  meta={paperTag(master.paper, master.landscape === true, t, lengthFormat)}
                  isSelected={selectedId === template.id}
                  onSelect={() => onSelect(template)}
                  onDoubleClick={onCreate}
                  thumbnail={
                     <TypstTemplateThumbnail
                        thumbnail={template.thumbnail}
                        paper={master.paper}
                        landscape={master.landscape === true}
                        boxWidth={THUMBNAIL_BOX_WIDTH_PX}
                        boxHeight={THUMBNAIL_BOX_HEIGHT_PX}
                     />
                  }
               />
            )
         })}
         {!isLoading && templates.length === 0 && (
            <div data-new-document-library-empty="" className="mt-1.5 mx-0.5 flex flex-col items-center gap-1.5 py-4.5 px-3 rounded-lg border border-dashed border-border text-center">
               <LayoutTemplate size={20} className="text-faint" />
               <span className="text-xs font-medium text-muted">{t.typstTemplatesEmpty}</span>
               <span className="text-xs text-muted">{t.typstTemplatesEmptyHint}</span>
            </div>
         )}
      </div>
   )
}

// #################################
// # SHARED PRIMITIVE (FILE-LOCAL) #
// #################################

interface LibraryRowProps {
   name:           string
   meta:           string
   thumbnail:      ReactNode
   isSelected:     boolean
   onSelect:       () => void
   onDoubleClick?: () => void
}

function LibraryRow({ name, meta, thumbnail, isSelected, onSelect, onDoubleClick }: LibraryRowProps) {
   return (
      <button
         type="button"
         role="option"
         aria-selected={isSelected}
         title={name}
         onClick={onSelect}
         onDoubleClick={onDoubleClick}
         className={clsx(
            'shrink-0 w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-left cursor-pointer transition-colors',
            isSelected ? 'bg-accent-fill/14 shadow-[inset_0_0_0_1px_var(--color-accent-fill)]' : 'hover:bg-hover',
         )}
      >
         <span className="shrink-0 w-[38px] h-[46px] inline-flex items-center justify-center">{thumbnail}</span>
         <span className="min-w-0 flex flex-col gap-px">
            <span className="truncate text-[13px] leading-[18px] text-text">{name}</span>
            <span className="truncate text-[11px] leading-[14px] text-muted">{meta}</span>
         </span>
      </button>
   )
}
