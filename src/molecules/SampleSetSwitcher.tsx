/*
 * The canvas toolbar's sample switcher, shown on a document filled from data: the name of the sample the page
 * shows, opening a menu of every sample (the shown one checked, with its item count), then the sample window
 * and reading a new sample from a file. A menu, not a select: the samples are named by the user and unbounded.
 * The label changes in the frame of the click; the pages follow when the compile lands.
 */

// -- React Imports --
import { useRef, useState } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'

// -- Icon Imports --
import { Check, ChevronDown, Database, FileJson, Pencil } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../contexts/LangContext'
import { useViewportClampedPosition } from '../hooks/useViewportClampedPosition'
import { selectedIconClassName, selectedRowClassName } from '../lib/selectedRow'

// -- Type Imports --
import type { ReactNode } from 'react'

export interface SampleSetEntry {
   id:        string
   name:      string
   /** "18 items", or '' when the fields hold no array. */
   countText: string
}

interface SampleSetSwitcherProps {
   samples:       readonly SampleSetEntry[]
   activeId:      string | null
   onShow:        (sampleId: string) => void
   onEdit:        () => void
   onNewFromJson: () => void
   /** The name cut shorter, the full name kept for the tooltip: a toolbar short of room. */
   isCompact?:    boolean
}

export function SampleSetSwitcher({ samples, activeId, onShow, onEdit, onNewFromJson, isCompact = false }: SampleSetSwitcherProps) {
   const { t } = useLang()
   const [anchor, setAnchor] = useState<DOMRect | null>(null)
   const buttonRef = useRef<HTMLButtonElement>(null)
   const active = samples.find(sample => sample.id === activeId) ?? null
   const isOpen = anchor !== null

   return (
      <>
         <button
            ref={buttonRef}
            type="button"
            title={active === null ? undefined : t.typstDataSetTitle.replace('{name}', () => active.name)}
            onClick={() => setAnchor(isOpen ? null : buttonRef.current?.getBoundingClientRect() ?? null)}
            className={`inline-flex ${isCompact ? 'max-w-[96px]' : 'max-w-[200px]'} shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-data/45 py-[3px] pl-2 pr-1.5 text-xs font-medium leading-4 text-data transition-colors hover:bg-data/18 ${
               isOpen ? 'bg-data/18' : 'bg-data/10'
            }`}
         >
            <Database size={13} className="shrink-0" />
            <span className="truncate">{active?.name ?? ''}</span>
            <ChevronDown size={12} className={`shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`} />
         </button>
         {anchor !== null && (
            <SampleSetMenu anchor={anchor} onClose={() => setAnchor(null)}>
               {samples.map(sample => (
                  <MenuRow
                     key={sample.id}
                     icon={<Database size={13} />}
                     label={sample.name}
                     count={sample.countText}
                     isChecked={sample.id === activeId}
                     onSelect={() => { setAnchor(null); onShow(sample.id) }}
                  />
               ))}
               <div className="mx-2 my-1 h-px bg-border" />
               <MenuRow icon={<Pencil size={13} />} label={t.typstDataEditSamples} onSelect={() => { setAnchor(null); onEdit() }} />
               <MenuRow icon={<FileJson size={13} />} label={t.typstDataNewFromJson} onSelect={() => { setAnchor(null); onNewFromJson() }} />
            </SampleSetMenu>
         )}
      </>
   )
}

function SampleSetMenu({ anchor, onClose, children }: { anchor: DOMRect; onClose: () => void; children: ReactNode }) {
   // Right-aligned under the button: the rect handed to the clamp is the button's, moved to end at its right edge.
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: new DOMRect(anchor.right - 248, anchor.top, anchor.width, anchor.height) })
   return createPortal(
      <>
         <div className="fixed inset-0 z-[9998]" onMouseDown={onClose} />
         <div
            ref={ref}
            role="menu"
            className="fixed z-[9999] w-[248px] overflow-hidden rounded-lg border border-border bg-raised py-1 shadow-xl"
            style={{ top: top + 6, left, animation: 'menu-in 120ms ease-out both', transformOrigin: '100% 0%' }}
            onKeyDown={event => { if (event.key === 'Escape') onClose() }}
         >
            {children}
         </div>
      </>,
      document.body,
   )
}

interface MenuRowProps {
   icon:       ReactNode
   label:      string
   count?:     string
   isChecked?: boolean
   onSelect:   () => void
}

function MenuRow({ icon, label, count, isChecked, onSelect }: MenuRowProps) {
   return (
      <button
         type="button"
         role="menuitemradio"
         aria-checked={isChecked}
         onClick={onSelect}
         className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors ${isChecked ? '' : 'text-muted'} ${selectedRowClassName(isChecked === true)}`}
      >
         <span className={`shrink-0 ${selectedIconClassName(isChecked === true, 'text-muted')}`}>{icon}</span>
         <span className="min-w-0 flex-1 truncate">{label}</span>
         {count !== undefined && count !== '' && <span className={`shrink-0 text-[11px] tabular-nums ${isChecked ? 'opacity-80' : 'text-muted'}`}>{count}</span>}
         <span className="flex w-[13px] shrink-0 items-center justify-center">{isChecked && <Check size={13} className="text-accent-text" />}</span>
      </button>
   )
}
