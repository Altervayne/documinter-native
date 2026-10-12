// -- React Imports --
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'

// -- Component Imports --
import { HeaderGrip } from '../atoms/HeaderGrip'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// #########
// # TYPES #
// #########

interface WindowTitleIconProps {
   icon?: ReactNode
   /** Gives the grip its own drag (a popped-out panel carried back to the docks). Without it the grip marks a
    *  title bar that moves the window as a whole. */
   onGripPointerDown?: (event: ReactPointerEvent<HTMLElement>) => void
}

// #############
// # COMPONENT #
// #############

/** What a floating window passes as its title-bar icon: the grip every draggable header starts with, then the
 *  window's own icon, both on the band. */
export function WindowTitleIcon({ icon, onGripPointerDown }: WindowTitleIconProps) {
   const { t } = useLang()
   return (
      <span className="flex items-center gap-1.5">
         <HeaderGrip label={t.dragToMove} band onPointerDown={onGripPointerDown} />
         {icon}
      </span>
   )
}
