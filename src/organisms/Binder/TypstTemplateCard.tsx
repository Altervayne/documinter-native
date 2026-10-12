// -- React Imports --
import { useState } from 'react'
import type { MouseEvent } from 'react'

// -- Library Imports --
import { Copy, Download, MoreHorizontal, Pencil, Trash2, Wand2 } from 'lucide-react'

// -- Type Imports --
import type { TypstTemplate } from '../../lib/typst/templateLibrary/typstTemplate'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'

// -- Lib / Context Imports --
import { clsx } from '../../lib/clsx'
import { paperTag } from '../../lib/typst/templateWords'
import { dataFieldCount } from '../../lib/typst/templateLibrary/typstTemplate'
import { useLang } from '../../contexts/LangContext'
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Component Imports --
import { ContextMenu } from '../../molecules/ContextMenu'
import { TypstTemplateThumbnail } from '../../molecules/TypstTemplateThumbnail'

// Page one is fitted in this box, in its paper's shape.
const THUMBNAIL_BOX_WIDTH_PX  = 40
const THUMBNAIL_BOX_HEIGHT_PX = 52
// The menu opens under the ... button, its right edge on the button's.
const MENU_WIDTH_PX = 180

interface TypstTemplateCardProps {
   template:    TypstTemplate
   onUse:       () => void
   onDuplicate: () => void
   onExport:    () => void
   onRename:    () => void
   onDelete:    () => void
}

/** A Typst template: page one, the name, the paper, and what new documents start with. The ... button or a
 *  right-click opens its actions; a double-click uses it. */
export function TypstTemplateCard({ template, onUse, onDuplicate, onExport, onRename, onDelete }: TypstTemplateCardProps) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()
   const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null)

   const master = template.typst.masters[0]
   const landscape = master.landscape === true
   const fieldCount = dataFieldCount(template.typst)

   function openMenuAtPointer(event: MouseEvent) {
      event.preventDefault()
      event.stopPropagation()
      setMenuPosition({ x: event.clientX, y: event.clientY })
   }

   function openMenuUnderButton(event: MouseEvent<HTMLButtonElement>) {
      event.stopPropagation()
      const rect = event.currentTarget.getBoundingClientRect()
      setMenuPosition({ x: Math.max(0, rect.right - MENU_WIDTH_PX), y: rect.bottom + 4 })
   }

   const entries: ContextMenuEntry[] = [
      { label: t.templateUse,     icon: <Wand2 size={13} />,    onSelect: onUse },
      { label: t.binderDuplicate, icon: <Copy size={13} />,     onSelect: onDuplicate },
      { label: t.templateExport,  icon: <Download size={13} />, onSelect: onExport },
      { type: 'separator' },
      { label: t.templateRename,  icon: <Pencil size={13} />,   onSelect: onRename },
      { label: t.templateDelete,  icon: <Trash2 size={13} />,   danger: true, onSelect: onDelete },
   ]

   return (
      <>
         <div
            data-typst-template-card={template.id}
            title={template.name}
            onDoubleClick={onUse}
            onContextMenu={openMenuAtPointer}
            className={clsx(
               'relative flex items-start gap-2.5 rounded-lg border bg-raised py-2.5 pl-2.5 pr-7 select-none transition-colors hover:border-faint',
               menuPosition === null ? 'border-border' : 'border-faint',
            )}
         >
            <span className="flex h-[54px] w-[42px] shrink-0 items-center justify-center">
               <TypstTemplateThumbnail
                  thumbnail={template.thumbnail}
                  paper={master.paper}
                  landscape={landscape}
                  boxWidth={THUMBNAIL_BOX_WIDTH_PX}
                  boxHeight={THUMBNAIL_BOX_HEIGHT_PX}
               />
            </span>
            <span className="flex min-w-0 flex-col gap-[3px]">
               <span className="truncate text-[13px] font-semibold leading-[17px] text-text">{template.name}</span>
               <span className="text-[11px] leading-[14px] text-muted">{paperTag(master.paper, landscape, t, lengthFormat)}</span>
               <span className="mt-[3px] flex flex-wrap gap-1">
                  <span className="whitespace-nowrap rounded border border-border px-1.5 py-0.5 text-[0.65rem] leading-[14px] text-muted">
                     {template.startsWith === 'pageTemplateAndText' ? t.typstTemplatePageTemplateAndText : t.typstTemplatePageTemplateOnly}
                  </span>
                  {fieldCount > 0 && (
                     <span className="whitespace-nowrap rounded border border-border px-1.5 py-0.5 text-[0.65rem] leading-[14px] text-muted">
                        {fieldCount === 1 ? t.typstTemplateFieldsChipOne : t.typstTemplateFieldsChip.replace('{count}', String(fieldCount))}
                     </span>
                  )}
               </span>
            </span>
            <button
               type="button"
               aria-label={t.typstTemplateMoreActions}
               title={t.typstTemplateMoreActions}
               onClick={openMenuUnderButton}
               className="absolute top-1.5 right-1 flex h-[22px] w-[22px] items-center justify-center rounded-md text-muted transition-colors hover:bg-border/60 hover:text-text cursor-pointer"
            >
               <MoreHorizontal size={14} />
            </button>
         </div>

         {menuPosition && (
            <ContextMenu position={menuPosition} entries={entries} onClose={() => setMenuPosition(null)} className="min-w-[180px]" />
         )}
      </>
   )
}
