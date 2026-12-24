// -- React Imports --
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// -- Library Imports --
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'

// -- Hook Imports --
import { useViewportClampedPosition } from '../../hooks/useViewportClampedPosition'

interface StripMenuProps {
   label:    string
   /** In px; the panel ends at the button's right edge. */
   width:    number
   children: ReactNode
}

/** A quiet button of the strip that opens a panel to read: who uses the schema, what changed. */
export function StripMenu({ label, width, children }: StripMenuProps) {
   const buttonRef = useRef<HTMLButtonElement>(null)
   const [anchor, setAnchor] = useState<DOMRect | null>(null)
   const close = (): void => {
      setAnchor(null)
      buttonRef.current?.focus()
   }
   return (
      <>
         <button
            ref={buttonRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={anchor !== null}
            onClick={() => setAnchor(anchor === null ? buttonRef.current?.getBoundingClientRect() ?? null : null)}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-[7px] py-1 text-xs leading-4 whitespace-nowrap text-muted hover:bg-hover hover:text-text"
         >
            {label}
            <ChevronDown size={12} />
         </button>
         {anchor !== null && <StripPanel label={label} anchor={anchor} width={width} onClose={close}>{children}</StripPanel>}
      </>
   )
}

function StripPanel({ label, anchor, width, onClose, children }: StripMenuProps & { anchor: DOMRect; onClose: () => void }) {
   const { ref, top, left } = useViewportClampedPosition<HTMLDivElement>({ type: 'rect', rect: new DOMRect(anchor.right - width, anchor.top, width, anchor.height) })
   useEffect(() => { ref.current?.focus() }, [ref])
   return createPortal(
      <>
         <div className="fixed inset-0 z-[9998]" onMouseDown={onClose} />
         <div
            ref={ref}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }}
            className="fixed z-[9999] max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-raised shadow-xl outline-none"
            style={{ top: top + 4, left, width, animation: 'menu-in 120ms ease-out both', transformOrigin: '100% 0%' }}
         >
            {children}
         </div>
      </>,
      document.body,
   )
}
