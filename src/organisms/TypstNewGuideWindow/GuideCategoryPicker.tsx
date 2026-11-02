/*
 * The New guide window's Category row: the document's categories with their color chips, Uncategorized last, then
 * New category... A locked category is shown with its lock and cannot be picked: it takes no new guide. New
 * category... reveals a name field and a color swatch under the picker; an empty name or one another category has is
 * refused with a line saying why.
 */

// -- Icon Imports --
import { Lock, Plus } from 'lucide-react'

// -- Type Imports --
import type { SelectMenuOption } from '../../molecules/SelectMenu'

// -- Lib / Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { clsx } from '../../lib/clsx'
import { GUIDE_CATEGORY_PRESETS, resolvedGuideCategories } from '../../lib/typst/model/guideCategories'

// -- Component Imports --
import { GuideCategoryChip } from '../../atoms/GuideCategoryChip'
import { ColorSwatchField } from '../../molecules/ColorSwatchField'
import { SelectMenu } from '../../molecules/SelectMenu'

// #########
// # TYPES #
// #########

/** The category a new guide goes to: one of the document's (null for Uncategorized), or a new one. */
export type CategoryChoice =
   | { kind: 'category'; id: string | null }
   | { kind: 'new' }

/** The new category's name and color, as typed and picked. */
export interface NewCategoryDraft {
   name:  string
   color: string
}

interface GuideCategoryPickerProps {
   choice:        CategoryChoice
   onChoose:      (choice: CategoryChoice) => void
   draft:         NewCategoryDraft
   onDraftChange: (draft: NewCategoryDraft) => void
   /** What is wrong with the new category's name, null when nothing is. */
   problem:       'empty' | 'duplicate' | null
}

// #############
// # CONSTANTS #
// #############

const UNCATEGORIZED_VALUE = 'uncategorized'
const NEW_VALUE = 'new'

const TRIGGER_CLASS = 'h-7 w-full rounded-md border border-border bg-control pl-2 pr-7 text-xs text-text outline-none focus-visible:border-accent-fill'

// ###########
// # HELPERS #
// ###########

function valueOf(choice: CategoryChoice): string {
   if (choice.kind === 'new') return NEW_VALUE
   return choice.id === null ? UNCATEGORIZED_VALUE : `category:${choice.id}`
}

function choiceOf(value: string): CategoryChoice {
   if (value === NEW_VALUE) return { kind: 'new' }
   return { kind: 'category', id: value === UNCATEGORIZED_VALUE ? null : value.slice('category:'.length) }
}

// #############
// # COMPONENT #
// #############

export function GuideCategoryPicker({ choice, onChoose, draft, onDraftChange, problem }: GuideCategoryPickerProps) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const isNew = choice.kind === 'new'

   const options: SelectMenuOption<string>[] = [
      ...resolvedGuideCategories(editing.document).map(category => ({
         value:    valueOf({ kind: 'category', id: category.id }),
         label:    category.name ?? t.typstGuideUncategorized,
         icon:     <GuideCategoryChip color={category.color} />,
         disabled: category.isLocked,
         title:    category.isLocked ? t.typstGuideCategoryLockedNoNew : undefined,
         trailing: category.isLocked ? <Lock size={12} /> : undefined,
      })),
      {
         value:           NEW_VALUE,
         label:           t.typstGuideNewCategory,
         icon:            isNew ? <GuideCategoryChip color={draft.color} /> : <Plus size={13} />,
         separatorBefore: true,
      },
   ]

   return (
      <div className="new-guide-field">
         <span className="new-guide-label">{t.typstGuideCategoryMenu}</span>
         <SelectMenu<string>
            options={options}
            value={valueOf(choice)}
            onChange={value => onChoose(choiceOf(value))}
            ariaLabel={t.typstGuideCategoryMenu}
            className={TRIGGER_CLASS}
         />
         {isNew && (
            <>
               <div className="mt-1 flex items-center gap-2">
                  <input
                     type="text"
                     value={draft.name}
                     placeholder={t.typstGuideCategoryName}
                     spellCheck={false}
                     autoComplete="off"
                     aria-label={t.typstGuideCategoryName}
                     aria-invalid={problem !== null || undefined}
                     onChange={event => onDraftChange({ ...draft, name: event.target.value })}
                     className={clsx(
                        'h-7 min-w-0 flex-1 rounded-md border bg-control px-2 text-xs text-text outline-none',
                        problem === null ? 'border-border focus:border-accent-fill/60' : 'border-yellow/75 bg-yellow/10',
                     )}
                  />
                  <ColorSwatchField
                     value={draft.color}
                     title={t.typstGuideCategoryColor}
                     ariaLabel={t.typstGuideCategoryColor}
                     swatches={[...GUIDE_CATEGORY_PRESETS]}
                     onChange={color => onDraftChange({ ...draft, color })}
                     className="new-guide-swatch"
                  />
               </div>
               {problem !== null && (
                  <span data-category-name-problem="" className="text-[0.68rem] leading-[1.3] text-yellow">
                     {problem === 'empty' ? t.typstGuideCategoryNameEmpty : t.typstGuideCategoryNameTaken}
                  </span>
               )}
            </>
         )}
      </div>
   )
}
