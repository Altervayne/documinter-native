/*
 * The head of a sample's column. Pressing its name, or a right click, offers to rename or delete the sample.
 */

// -- React Imports --
import { useState } from 'react'
import type { MouseEvent } from 'react'

// -- Library Imports --
import { Pencil, Trash2 } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { ContextMenu } from '../../../molecules/ContextMenu'
import { PromptDialog } from '../../../molecules/PromptDialog'

export const HEAD_CLASS = 'sticky top-0 z-10 h-8 border-y border-border bg-panel-head px-2.5 text-left text-[12.5px] leading-[18px] font-semibold text-text'

interface SampleHeadProps {
   name:     string
   onRename: (name: string) => void
   onDelete: () => void
}

export function SampleHead({ name, onRename, onDelete }: SampleHeadProps) {
   const { t } = useLang()
   const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
   const [isRenaming, setIsRenaming] = useState(false)

   function openMenu(event: MouseEvent<HTMLButtonElement>): void {
      event.preventDefault()
      const box = event.currentTarget.getBoundingClientRect()
      setMenu(event.type === 'contextmenu' && event.clientX > 0 ? { x: event.clientX, y: event.clientY } : { x: box.left, y: box.bottom })
   }

   return (
      <th scope="col" data-case-sample="" className={HEAD_CLASS}>
         <button type="button" aria-haspopup="menu" title={name} onClick={openMenu} onContextMenu={openMenu} className="block w-full cursor-pointer truncate rounded-[5px] text-left hover:bg-hover">
            {name}
         </button>
         {menu !== null && (
            <ContextMenu
               position={menu}
               focusFirst
               onClose={() => setMenu(null)}
               entries={[
                  { label: t.typstDataSampleRename, icon: <Pencil size={14} />, onSelect: () => setIsRenaming(true) },
                  { label: t.typstDataSampleDelete, icon: <Trash2 size={14} />, danger: true, onSelect: onDelete },
               ]}
            />
         )}
         {isRenaming && (
            <PromptDialog
               title={t.typstDataSampleRename.replace(/\.+$/, '')}
               label={t.typstDataSampleNamePrompt}
               initialValue={name}
               confirmLabel={t.typstDataSampleRename.replace(/\.+$/, '')}
               cancelLabel={t.binderUnsavedCancel}
               onCancel={() => setIsRenaming(false)}
               onConfirm={next => { setIsRenaming(false); onRename(next) }}
            />
         )}
      </th>
   )
}
