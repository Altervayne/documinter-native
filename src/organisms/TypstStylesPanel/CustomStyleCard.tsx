/*
 * A card of the author's paragraph styles: the card every style has, with a menu to rename or delete it. A new name is
 * typed in the row; leaving the field or Enter keeps it, Escape does not. Delete puts the style's paragraphs back in
 * Body in one step, says so with their count, and offers that step's Undo.
 */

// -- React Imports --
import { useState } from 'react'

// -- Icon Imports --
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useToast } from '../../contexts/ToastContext'
import { useTypstEditingActions } from '../../contexts/TypstEditingContext'
import { customStyleUses } from '../../lib/typst/model/customStyles'
import { MAX_STYLE_NAME_LENGTH } from '../../lib/typst/model/styleFields'
import { deleteStyle, renameStyle } from '../../lib/typst/model/styleOperations'
import { TYPST_CUSTOM_STYLES_UNDO_KIND } from '../../lib/typst/model/undoKinds'
import { customCardId } from '../../lib/typst/styles/resolve'
import { countText } from './styleLabels'

// -- Component Imports --
import { ContextMenu, type ContextMenuEntry } from '../../molecules/ContextMenu'
import { StyleCard } from './StyleCard'

// -- Type Imports --
import type { CustomStyle } from '../../lib/typst/model/types'

interface CustomStyleCardProps {
   style:    CustomStyle
   isOpen:   boolean
   onToggle: () => void
   /** Its name is being typed. */
   isNamed:  boolean
   onName:   (isNamed: boolean) => void
}

export function CustomStyleCard({ style, isOpen, onToggle, isNamed, onName }: CustomStyleCardProps) {
   const { t } = useLang()
   const toast = useToast()
   const { commit, offerUndo, readDocument } = useTypstEditingActions()
   const [menu, setMenu] = useState<{ x: number; y: number; uses: number } | null>(null)

   const rename = (name: string): void => {
      commit(TYPST_CUSTOM_STYLES_UNDO_KIND, document => renameStyle(document, style.id, name), { coalesce: false })
      onName(false)
   }
   const remove = (): void => {
      const uses = customStyleUses(readDocument(), style.id)
      const edit = (): void => { commit(TYPST_CUSTOM_STYLES_UNDO_KIND, document => deleteStyle(document, style.id), { coalesce: false }) }
      const message = (uses === 0 ? t.typstStyleDeletedNone : countText(t.typstStyleDeletedOne, t.typstStyleDeletedMany, uses)).replace('{style}', () => style.name)
      if (offerUndo === undefined) {
         edit()
         toast.showToast(message, { type: 'success' })
      } else {
         offerUndo(t.undo, edit, action => toast.showToast(message, { type: 'success', action }))
      }
   }
   const entries = (uses: number): ContextMenuEntry[] => [
      { type: 'title', label: style.name },
      { label: t.typstPanelRename, icon: <Pencil size={13} />, onSelect: () => onName(true) },
      { label: t.typstCanvasDelete, icon: <Trash2 size={13} />, danger: true, onSelect: remove },
      ...(uses === 0 ? [] : [{ type: 'note' as const, label: countText(t.typstStyleDeleteOne, t.typstStyleDeleteMany, uses) }]),
   ]

   return (
      <>
         <StyleCard
            styleId={customCardId(style.id)}
            isOpen={isOpen}
            onToggle={onToggle}
            menu={(
               <button
                  type="button"
                  className="style-row-menu"
                  data-style-menu=""
                  title={t.moreActions}
                  aria-label={`${style.name}: ${t.moreActions}`}
                  aria-haspopup="menu"
                  aria-expanded={menu !== null}
                  onClick={event => {
                     const button = event.currentTarget.getBoundingClientRect()
                     setMenu({ x: button.left, y: button.bottom + 4, uses: customStyleUses(readDocument(), style.id) })
                  }}
               >
                  <MoreHorizontal size={14} />
               </button>
            )}
            nameField={isOpen && isNamed ? <NameField name={style.name} onCommit={rename} /> : undefined}
         />
         {menu !== null && <ContextMenu position={menu} entries={entries(menu.uses)} onClose={() => setMenu(null)} className="min-w-[200px] max-w-[300px]" />}
      </>
   )
}

function NameField({ name, onCommit }: { name: string; onCommit: (name: string) => void }) {
   const { t } = useLang()
   // The field takes the focus once, when it opens, its name selected.
   const takeFocus = (input: HTMLInputElement | null): void => {
      if (input === null || input.ownerDocument.activeElement === input) return
      input.focus()
      input.select()
   }
   return (
      <input
         ref={takeFocus}
         type="text"
         className="style-name"
         data-style-name=""
         defaultValue={name}
         maxLength={MAX_STYLE_NAME_LENGTH}
         aria-label={t.typstStyleNewName}
         onKeyDown={event => {
            if (event.key === 'Enter') event.currentTarget.blur()
            if (event.key === 'Escape') {
               event.stopPropagation()
               event.currentTarget.value = name
               event.currentTarget.blur()
            }
         }}
         onBlur={event => onCommit(event.currentTarget.value)}
      />
   )
}
