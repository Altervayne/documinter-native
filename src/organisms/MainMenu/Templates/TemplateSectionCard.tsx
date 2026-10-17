/*
 * A template as a card on the Templates page: a stand-in page (or, for a Typst template, its page one) over the kind
 * mark and the name, a line saying what it is, and the Use button with the ... menu. A Typst template whose page holds
 * value fields wears the Press mark, like a document does. The Templates dock panels keep their own compact cards
 * (Binder/TemplateCard, Binder/TypstTemplateCard); this one is the page's.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent } from 'react'

// -- Library Imports --
import { Copy, Download, MoreHorizontal, PaintRoller, Pencil, Trash2, Wand2 } from 'lucide-react'

// -- Atom Imports --
import { Button } from '../../../atoms/Button'
import { KindMark } from '../../../atoms/KindMark'

// -- Molecule Imports --
import { ContextMenu, type ContextMenuEntry } from '../../../molecules/ContextMenu'
import { TypstTemplateThumbnail } from '../../../molecules/TypstTemplateThumbnail'

// -- Context / Hook Imports --
import { useLang } from '../../../contexts/LangContext'
import { useLengthFormat } from '../../../hooks/useLengthFormat'

// -- Utils Imports --
import { clsx } from '../../../lib/clsx'
import { isTypstTemplate, type LibraryTemplate } from '../../../lib/libraryTemplate'
import { templateDisplayName } from '../../../lib/templateFilter'
import { isPressDocument } from '../../../lib/typst/press/isPressDocument'
import { dataFieldCount } from '../../../lib/typst/templateLibrary/typstTemplate'
import { paperTag } from '../../../lib/typst/templateWords'

// -- Type Imports --
import type { DocumentTemplate } from '../../../lib/documentTemplate'
import type { TypstTemplate } from '../../../lib/typst/templateLibrary/typstTemplate'

// The page of a Typst template is fitted in this box, in its paper's shape.
const THUMBNAIL_BOX_WIDTH_PX  = 132
const THUMBNAIL_BOX_HEIGHT_PX = 160
// The menu opens under the ... button, its right edge on the button's.
const MENU_WIDTH_PX = 180

interface TemplateSectionCardProps {
   template:    LibraryTemplate
   onUse:       () => void
   /** Documint templates only: lay the template's look over the document in the active tab. */
   onApply:     () => void
   onDuplicate: () => void
   onExport:    () => void
   onRename:    () => void
   onDelete:    () => void
}

export function TemplateSectionCard({ template, onUse, onApply, onDuplicate, onExport, onRename, onDelete }: TemplateSectionCardProps) {
   const { t } = useLang()
   const [menuPosition, setMenuPosition] = useState<{ x: number; y: number } | null>(null)

   const displayName = templateDisplayName(template, t)
   const typst = isTypstTemplate(template)
   const isBuiltIn = !typst && template.builtIn === true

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
      { label: t.templateUse, icon: <Wand2 size={13} />, onSelect: onUse },
      ...(typst ? [] : [{ label: t.templateApply, icon: <PaintRoller size={13} />, onSelect: onApply }]),
      { label: t.binderDuplicate, icon: <Copy size={13} />, onSelect: onDuplicate },
      { label: t.templateExport, icon: <Download size={13} />, onSelect: onExport },
      ...(isBuiltIn ? [] : [
         { type: 'separator' } as ContextMenuEntry,
         { label: t.templateRename, icon: <Pencil size={13} />, onSelect: onRename },
         { label: t.templateDelete, icon: <Trash2 size={13} />, danger: true, onSelect: onDelete },
      ]),
   ]

   return (
      <>
         <div
            data-template-card={template.id}
            data-template-kind={typst ? 'typst' : 'documint'}
            title={displayName}
            onDoubleClick={onUse}
            onContextMenu={openMenuAtPointer}
            className={clsx(
               'group flex flex-col overflow-hidden rounded-lg border bg-raised select-none transition-colors hover:border-faint',
               menuPosition === null ? 'border-border' : 'border-faint',
            )}
         >
            <div className="flex h-44 shrink-0 items-start justify-center overflow-hidden border-b border-border bg-canvas pt-3">
               {typst ? <TypstPreview template={template} /> : <DocumintPreview template={template} />}
            </div>
            <div className="flex min-w-0 flex-col gap-[5px] px-[11px] pt-[9px] pb-2.5">
               <div className="flex min-w-0 items-center gap-[7px]">
                  <KindMark kind={typst ? 'typst' : 'documint'} press={typst && isPressDocument(template.typst)} tone="list" />
                  <span className="min-w-0 truncate text-[13px] font-semibold leading-tight text-text">{displayName}</span>
               </div>
               <TemplateFacts template={template} />
               <div className="flex items-center gap-1.5 pt-1">
                  <Button size="sm" onClick={onUse}>{t.useTemplate}</Button>
                  <span className="flex-1" />
                  <button
                     type="button"
                     aria-label={t.typstTemplateMoreActions}
                     title={t.typstTemplateMoreActions}
                     onClick={openMenuUnderButton}
                     className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-hover hover:text-text cursor-pointer"
                  >
                     <MoreHorizontal size={14} />
                  </button>
               </div>
            </div>
         </div>

         {menuPosition && (
            <ContextMenu position={menuPosition} entries={entries} onClose={() => setMenuPosition(null)} className="min-w-[180px]" />
         )}
      </>
   )
}

// ##########
// # PARTS  #
// ##########

/** A Documint template carries no content to draw, so its page is a stand-in: the document's paper under its accent,
 *  running past the band's bottom edge like a Binder card's page. */
function DocumintPreview({ template }: { template: DocumentTemplate }) {
   const dark = template.docTheme === 'dark'
   return (
      <span
         aria-hidden="true"
         className="block h-[200px] w-[148px] shrink-0 shadow-sm"
         style={{ background: dark ? '#1f2328' : '#ffffff', borderTop: `3px solid ${template.docAccent}`, padding: '11px 12px' }}
      >
         {[70, 100, 100, 100, 55, 100, 100, 100, 60].map((width, index) => (
            <span
               key={index}
               className="mb-[7px] block rounded-[1px]"
               style={{ width: `${width}%`, height: index === 0 ? 9 : 5, background: dark ? '#3a4048' : index === 0 ? '#b9bcc3' : '#d9dbe0' }}
            />
         ))}
      </span>
   )
}

function TypstPreview({ template }: { template: TypstTemplate }) {
   const master = template.typst.masters[0]
   return (
      <TypstTemplateThumbnail
         thumbnail={template.thumbnail}
         paper={master.paper}
         landscape={master.landscape === true}
         boxWidth={THUMBNAIL_BOX_WIDTH_PX}
         boxHeight={THUMBNAIL_BOX_HEIGHT_PX}
         isLarge
      />
   )
}

/** One muted line: a Documint template's paper format (and that it is built in), a Typst template's paper and how
 *  many data fields it brings. */
function TemplateFacts({ template }: { template: LibraryTemplate }) {
   const { t } = useLang()
   const lengthFormat = useLengthFormat()

   if (isTypstTemplate(template)) {
      const master = template.typst.masters[0]
      const fieldCount = dataFieldCount(template.typst)
      return (
         <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
            <span className="truncate">{paperTag(master.paper, master.landscape === true, t, lengthFormat)}</span>
            {fieldCount > 0 && (
               <>
                  <span className="shrink-0">&middot;</span>
                  <span className="shrink-0">{fieldCount === 1 ? t.typstTemplateFieldsChipOne : t.typstTemplateFieldsChip.replace('{count}', String(fieldCount))}</span>
               </>
            )}
         </div>
      )
   }

   const formatLabel = !template.format || template.format.kind === 'infinite'
      ? t.formatKindInfinite
      : template.format.kind === 'a4-portrait'
         ? t.formatKindA4Portrait
         : t.formatKindA4Landscape
   return (
      <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted">
         <span className="truncate">{formatLabel}</span>
         {template.builtIn && (
            <>
               <span className="shrink-0">&middot;</span>
               <span className="shrink-0">{t.templateBuiltIn}</span>
            </>
         )}
      </div>
   )
}
