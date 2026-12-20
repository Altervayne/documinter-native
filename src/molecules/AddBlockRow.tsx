import { useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { BlockTypePicker } from './BlockTypePicker'
import { useLang } from '../contexts/LangContext'
import { useCatalogDropLine } from '../contexts/DocumintCanvasBridge'
import { BlockInsertLine } from '../atoms/BlockInsertLine'
import type { BlockType } from '../types'

interface AddBlockRowProps {
   onAdd:            (type: BlockType) => void
   insideContainer?: boolean
   /** The key of the line a catalog card held below the list's last block lights on this row. */
   dropLineKey?:     string
}

export function AddBlockRow({ onAdd, insideContainer, dropLineKey }: AddBlockRowProps) {
   const { t } = useLang()
   const isDropLine = useCatalogDropLine(dropLineKey ?? '') && dropLineKey !== undefined
   const [open, setOpen]           = useState(false)
   const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
   const buttonRef = useRef<HTMLButtonElement>(null)

   function handleOpen() {
      setAnchorRect(buttonRef.current?.getBoundingClientRect() ?? null)
      setOpen(true)
   }

   return (
      <div className="pt-2 mt-1.5">
         <button
            ref={buttonRef}
            onClick={handleOpen}
            data-drop-end={dropLineKey}
            className="doc-add-btn relative w-full flex items-center justify-center gap-2 py-3 rounded-lg text-sm border border-dashed cursor-pointer"
         >
            {isDropLine && <BlockInsertLine />}
            <Plus size={15} />
            <span>{t.addBlock}</span>
         </button>

         {open && anchorRect && (
            <BlockTypePicker
               anchorRect={anchorRect}
               insideContainer={insideContainer}
               onSelect={(type: BlockType) => { onAdd(type); setOpen(false) }}
               onClose={() => setOpen(false)}
            />
         )}
      </div>
   )
}
