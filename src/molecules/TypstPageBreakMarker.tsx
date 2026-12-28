// -- Icon Imports --
import { SeparatorHorizontal } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

interface TypstPageBreakMarkerProps {
   nodeId:     string
   box:        { left: number; top: number; width: number; height: number }
   isSelected: boolean
   onSelect:   (nodeId: string) => void
}

// #############
// # COMPONENT #
// #############

/** A page break drawn on the page it ends: a dashed accent line across the content column around a small "Page
 *  break" label. Editor chrome over the page image, never printed. It selects like a node's region, with the
 *  same ring, so the break takes the floating toolbar and the Delete key. */
export function TypstPageBreakMarker({ nodeId, box, isSelected, onSelect }: TypstPageBreakMarkerProps) {
   const { t } = useLang()
   return (
      <button
         type="button"
         data-break-marker-id={nodeId}
         onClick={event => { event.stopPropagation(); onSelect(nodeId) }}
         onDoubleClick={event => event.stopPropagation()}
         title={t.typstNodeBreak}
         // Inset box-shadow rings, as on a region, so selection never shifts the marker.
         className={`absolute flex cursor-pointer items-center gap-2 rounded-[2px] transition-[background-color,box-shadow] ${
            isSelected
               ? 'bg-(--paper-accent)/10 shadow-[inset_0_0_0_2px_var(--paper-accent)]'
               : 'bg-transparent hover:shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--paper-accent)_70%,transparent)]'
         }`}
         style={box}
      >
         <span className="flex-1 border-t-[1.5px] border-dashed border-[#565f6b]/55" />
         <span className="inline-flex items-center gap-[5px] rounded border border-border bg-raised px-[7px] py-px text-[10.5px] font-medium leading-[15px] text-muted">
            <SeparatorHorizontal size={12} />
            {t.typstNodeBreak}
         </span>
         <span className="flex-1 border-t-[1.5px] border-dashed border-[#565f6b]/55" />
      </button>
   )
}
