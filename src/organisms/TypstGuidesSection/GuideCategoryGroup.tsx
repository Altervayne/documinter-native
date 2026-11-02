/*
 * One category of the Guides section: a header (fold chevron, color swatch, name, count, show and lock toggles and a
 * More button) over the category's guides on this page template. The name renames in place on a double-click; a
 * right-click, the Menu key or More opens the category menu, whose Delete asks first and moves the guides to
 * Uncategorized. Uncategorized has no menu and keeps its name. A hidden category keeps its rows, dimmed.
 */

// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'

// -- Icon Imports --
import { ChevronDown, Ellipsis, Eye, EyeOff, Lock, LockOpen } from 'lucide-react'

// -- Type Imports --
import type { BlockPanelFolds } from '../../hooks/useBlockPanelFolds'
import type { PageGuide } from '../../lib/typst/model/types'
import type { PaperDimensions } from '../../lib/typst/paperCatalog'
import type { ResolvedGuideCategory } from '../../lib/typst/model/guideCategories'
import type { GuideCategoryMenuRequest } from './GuideCategoryMenu'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { clsx } from '../../lib/clsx'
import { GUIDE_CATEGORY_PRESETS, guideCategoryNameProblem, guideCountIn } from '../../lib/typst/model/guideCategories'
import {
   deleteGuideCategory, renameGuideCategory, setGuideCategoryColor, setGuideCategoryLocked, setGuideCategoryShown,
} from '../../lib/typst/model/guideCategoryOperations'
import { TYPST_GUIDE_CATEGORIES_UNDO_KIND, typstGuideCategoryUndoKind } from '../../lib/typst/model/undoKinds'
import { guideCategoryFoldId } from './guideFolds'

// -- Component Imports --
import { ColorSwatchField } from '../../molecules/ColorSwatchField'
import { ConfirmDialog } from '../../molecules/ConfirmDialog'
import { GuideCategoryMenu } from './GuideCategoryMenu'
import { GuideRow } from './GuideRow'

// #############
// # CONSTANTS #
// #############

const TOGGLE_CLASS = 'flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[5px] border-0 bg-transparent transition-colors hover:bg-hover hover:text-text'

const MORE_CLASS = 'opacity-0 group-hover/head:opacity-100 group-focus-within/head:opacity-100'

// #########
// # TYPES #
// #########

interface GuideCategoryGroupProps {
   category:      ResolvedGuideCategory
   /** The guides of the category on this page template, in list order. */
   guides:        readonly PageGuide[]
   masterId:      string
   paper:         PaperDimensions
   folds:         BlockPanelFolds
   selectedId:    string | null
   isRenaming:    boolean
   onRenameStart: () => void
   onRenameEnd:   () => void
   fieldIdOf:     (guideId: string) => string
}

// #############
// # COMPONENT #
// #############

export function GuideCategoryGroup({ category, guides, masterId, paper, folds, selectedId, isRenaming, onRenameStart, onRenameEnd, fieldIdOf }: GuideCategoryGroupProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const moreRef = useRef<HTMLButtonElement>(null)
   const [menu, setMenu] = useState<GuideCategoryMenuRequest | null>(null)
   const [isConfirming, setIsConfirming] = useState(false)
   const categoryId = category.id
   const name = category.name ?? t.typstGuideUncategorized
   const isCollapsed = folds.isCollapsed(guideCategoryFoldId(categoryId))
   const deleteCount = guideCountIn(editing.document, categoryId)

   function openMenuAtPointer(event: MouseEvent): void {
      event.preventDefault()
      setMenu({ x: event.clientX, y: event.clientY, keyboard: false })
   }
   function toggleMenuAtButton(): void {
      const box = moreRef.current?.getBoundingClientRect()
      if (box !== undefined) setMenu(current => (current === null ? { x: box.left, y: box.bottom + 4, keyboard: false } : null))
   }
   function openMenuFromKeys(event: KeyboardEvent): void {
      if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
      event.preventDefault()
      const box = moreRef.current?.getBoundingClientRect()
      if (box !== undefined) setMenu({ x: box.left, y: box.bottom + 4, keyboard: true })
   }

   function commitRename(next: string): void {
      if (categoryId !== null) editing.commit(typstGuideCategoryUndoKind(categoryId, 'name'), document => renameGuideCategory(document, categoryId, next), { coalesce: false })
      onRenameEnd()
   }
   function confirmDelete(): void {
      setIsConfirming(false)
      if (categoryId !== null) editing.commit(TYPST_GUIDE_CATEGORIES_UNDO_KIND, document => deleteGuideCategory(document, categoryId), { coalesce: false })
   }

   const deleteMessage = (deleteCount === 0 ? t.typstGuideCategoryDeleteEmpty : deleteCount === 1 ? t.typstGuideCategoryDeleteOne : t.typstGuideCategoryDeleteMany)
      .replace('{name}', () => name)
      .replace('{count}', () => String(deleteCount))

   return (
      <div data-guide-category={categoryId ?? ''} data-hidden={category.isShown ? undefined : ''} data-locked={category.isLocked ? '' : undefined} className="flex flex-col gap-0.5">
         <div
            data-category-head=""
            onContextMenu={categoryId === null ? undefined : openMenuAtPointer}
            onKeyDown={categoryId === null ? undefined : openMenuFromKeys}
            className="group/head flex min-h-[30px] items-center gap-1 rounded-md pr-0.5 hover:bg-hover/55"
         >
            <button
               type="button"
               aria-expanded={!isCollapsed}
               aria-label={name}
               onClick={() => folds.toggle(guideCategoryFoldId(categoryId))}
               className="flex h-[22px] w-4 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-muted"
            >
               <ChevronDown size={13} className={clsx('transition-transform', isCollapsed && '-rotate-90')} />
            </button>
            <ColorSwatchField
               value={category.color}
               title={t.typstGuideCategoryColor}
               ariaLabel={t.typstGuideCategoryColor}
               swatches={[...GUIDE_CATEGORY_PRESETS]}
               onChange={color => editing.commit(typstGuideCategoryUndoKind(categoryId, 'color'), document => setGuideCategoryColor(document, categoryId, color))}
               className="guide-category-swatch"
            />
            {isRenaming && categoryId !== null
               ? <CategoryNameInput categoryId={categoryId} name={name} onCommit={commitRename} onCancel={onRenameEnd} />
               : (
                  <span
                     data-category-name=""
                     title={categoryId === null ? undefined : t.typstGuideCategoryNameHint}
                     onDoubleClick={categoryId === null ? undefined : onRenameStart}
                     className={clsx('min-w-0 flex-1 truncate text-xs', category.isShown ? 'font-semibold text-text' : 'font-medium text-muted')}
                  >
                     {name}
                  </span>
               )}
            <span data-category-count="" className="shrink-0 font-mono text-[10.5px] text-muted">{guides.length}</span>
            <button
               type="button"
               aria-pressed={!category.isShown}
               title={category.isShown ? t.typstGuideCategoryHide : t.typstGuideCategoryShow}
               aria-label={category.isShown ? t.typstGuideCategoryHide : t.typstGuideCategoryShow}
               onClick={() => editing.applyView(document => setGuideCategoryShown(document, categoryId, !category.isShown))}
               className={clsx(TOGGLE_CLASS, category.isShown ? 'text-muted' : 'text-faint')}
            >
               {category.isShown ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
            <button
               type="button"
               aria-pressed={category.isLocked}
               title={category.isLocked ? t.typstGuideCategoryUnlock : t.typstGuideCategoryLock}
               aria-label={category.isLocked ? t.typstGuideCategoryUnlock : t.typstGuideCategoryLock}
               onClick={() => editing.commit(typstGuideCategoryUndoKind(categoryId, 'locked'), document => setGuideCategoryLocked(document, categoryId, !category.isLocked), { coalesce: false })}
               className={clsx(TOGGLE_CLASS, category.isLocked ? 'bg-selected text-accent-text' : 'text-faint')}
            >
               {category.isLocked ? <Lock size={14} /> : <LockOpen size={14} />}
            </button>
            {categoryId !== null && (
               <button
                  ref={moreRef}
                  type="button"
                  title={t.moreActions}
                  aria-label={t.moreActions}
                  aria-haspopup="menu"
                  aria-expanded={menu !== null}
                  onPointerDown={event => event.stopPropagation()}
                  onClick={toggleMenuAtButton}
                  className={clsx(TOGGLE_CLASS, 'text-muted', menu === null ? MORE_CLASS : 'bg-hover text-text')}
               >
                  <Ellipsis size={14} />
               </button>
            )}
         </div>
         {!isCollapsed && !category.isShown && <span className="ml-6 text-[11px] leading-snug text-muted">{t.typstGuideCategoryHidden}</span>}
         {!isCollapsed && (guides.length === 0
            ? <span className="ml-6 text-[11px] leading-snug text-muted">{t.typstGuidesEmpty}</span>
            : (
               <div className={clsx('ml-1.5 flex flex-col gap-0.5', !category.isShown && 'opacity-45')}>
                  {guides.map(guide => (
                     <GuideRow
                        key={guide.id}
                        guide={guide}
                        masterId={masterId}
                        paper={paper}
                        category={category}
                        fieldId={fieldIdOf(guide.id)}
                        isSelected={selectedId === guide.id}
                     />
                  ))}
               </div>
            ))}
         {menu !== null && categoryId !== null && (
            <GuideCategoryMenu
               name={name}
               color={category.color}
               isLocked={category.isLocked}
               request={menu}
               onRename={onRenameStart}
               onDelete={() => setIsConfirming(true)}
               onClose={() => setMenu(null)}
            />
         )}
         {isConfirming && (
            <ConfirmDialog
               title={t.typstGuideCategoryDelete}
               message={deleteMessage}
               confirmLabel={t.typstGuideCategoryDelete}
               cancelLabel={t.binderUnsavedCancel}
               danger
               onConfirm={confirmDelete}
               onCancel={() => setIsConfirming(false)}
            />
         )}
      </div>
   )
}

// ##############
// # NAME INPUT #
// ##############

interface CategoryNameInputProps {
   categoryId: string
   name:       string
   onCommit:   (name: string) => void
   onCancel:   () => void
}

/** The category's name in edit: Enter commits, Escape and a blur on a refused name put the old one back. A name that is
 *  empty or taken is refused with a line saying why. */
function CategoryNameInput({ categoryId, name, onCommit, onCancel }: CategoryNameInputProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const inputRef = useRef<HTMLInputElement>(null)
   const isSettled = useRef(false)
   const [text, setText] = useState(name)
   const [problem, setProblem] = useState<'empty' | 'duplicate' | null>(null)

   useEffect(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
   }, [])

   /** Commits the text when it is a good name; false when it is refused. */
   function commit(): boolean {
      const found = guideCategoryNameProblem(editing.document, text, categoryId)
      setProblem(found)
      if (found !== null) return false
      isSettled.current = true
      onCommit(text.trim())
      return true
   }
   function cancel(): void {
      isSettled.current = true
      onCancel()
   }

   return (
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
         <input
            ref={inputRef}
            type="text"
            value={text}
            spellCheck={false}
            aria-label={t.typstGuideCategoryName}
            aria-invalid={problem !== null || undefined}
            onChange={event => { setText(event.target.value); setProblem(null) }}
            onKeyDown={event => {
               if (event.key === 'Enter') {
                  event.preventDefault()
                  commit()
               } else if (event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  cancel()
               }
            }}
            onBlur={() => { if (!isSettled.current && !commit()) cancel() }}
            className={clsx(
               'h-6 min-w-0 rounded-[5px] border bg-control px-1.5 text-xs font-semibold text-text outline-none',
               problem === null ? 'border-accent-fill/60' : 'border-yellow/75',
            )}
         />
         {problem !== null && <span data-category-name-problem="" className="text-[11px] leading-snug text-yellow">{problem === 'empty' ? t.typstGuideCategoryNameEmpty : t.typstGuideCategoryNameTaken}</span>}
      </span>
   )
}
