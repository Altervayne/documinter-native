// -- React Imports --
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

// -- Hook Imports --
import { SUBMENU_MARGIN, submenuPosition } from '../hooks/useViewportClampedPosition'

// #########
// # TYPES #
// #########

interface ContextSubmenuProps {
   /** The menu's tree id (`data-context-menu`), shared by every level. */
   treeId:   string
   level:    number
   /** The id of the row it opens from, in the level above. */
   anchorId: string
   label:    string
   onPointerEnter: () => void
   children: ReactNode
}

// ############
// # INTERNAL #
// ############

function anchorRowOf(treeId: string, level: number, anchorId: string): Element | null {
   const parent = Array.from(window.document.querySelectorAll(`[data-menu-level="${level - 1}"]`))
      .find(element => element.getAttribute('data-context-menu') === treeId)
   if (parent === undefined) return null
   return Array.from(parent.querySelectorAll('[data-menu-row-id]'))
      .find(row => row.getAttribute('data-menu-row-id') === anchorId) ?? null
}

// #############
// # COMPONENT #
// #############

/**
 * One open submenu of a context menu, beside the row that opens it. Placed from its measured size before paint
 * and again when it or the window resizes; the position is written straight onto the element, so it never waits
 * a render.
 */
export function ContextSubmenu({ treeId, level, anchorId, label, onPointerEnter, children }: ContextSubmenuProps) {
   const ref = useRef<HTMLDivElement>(null)

   useLayoutEffect(() => {
      const element = ref.current
      if (element === null) return
      const box = element
      function place(): void {
         const row = anchorRowOf(treeId, level, anchorId)
         if (row === null) return
         const rect = box.getBoundingClientRect()
         const viewport = { width: window.innerWidth, height: window.innerHeight }
         const { top, left } = submenuPosition(row.getBoundingClientRect(), { width: rect.width, height: rect.height }, viewport)
         box.style.top = `${top}px`
         box.style.left = `${left}px`
         box.style.visibility = 'visible'
      }
      place()
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
      observer?.observe(box)
      window.addEventListener('resize', place)
      return () => {
         observer?.disconnect()
         window.removeEventListener('resize', place)
      }
   }, [treeId, level, anchorId])

   return (
      <div
         ref={ref}
         role="menu"
         aria-label={label}
         data-context-menu={treeId}
         data-menu-level={level}
         className="fixed z-[9999] min-w-[172px] rounded-xl border border-border bg-raised shadow-xl overflow-x-hidden overflow-y-auto"
         style={{
            top: 0,
            left: 0,
            visibility: 'hidden',
            maxHeight: `calc(100vh - ${2 * SUBMENU_MARGIN}px)`,
            animation: 'menu-in 120ms ease-out both',
            transformOrigin: '0% 0%',
         }}
         onPointerEnter={onPointerEnter}
      >
         {children}
      </div>
   )
}
