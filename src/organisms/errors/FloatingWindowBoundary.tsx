// -- React Imports --
import { useState } from 'react'
import type { ReactNode } from 'react'

// -- Library Imports --
import { PopAWindow, computeAnchoredPosition, usePopAWindowBounds } from 'react-pop-a-window'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { SurfaceBoundary } from './SurfaceBoundary'
import { WindowRecoveryCard } from './WindowBoundary'

// -- Type Imports --
import type { ErrorOperation, ErrorSurface } from '../../lib/errors'

// #############
// # CONSTANTS #
// #############

// Sized to the card it holds.
const CARD_WINDOW_SIZE = { width: 460, height: 240 }
const CARD_WINDOW_TOP = 120
// The anchored editor windows' own placement inputs, so the card lands where the editor would have.
const ANCHOR_GAP = 16
const VIEWPORT_MARGIN = 12

// #########
// # TYPES #
// #########

/** The window the boundary stands in for: its title, its icon and the rect it opens beside. */
export interface StandInWindow {
   title:       string
   icon?:       ReactNode
   anchorRect?: DOMRect
}

interface FloatingWindowBoundaryProps {
   operation: ErrorOperation
   surface:   ErrorSurface
   /** Closes what the window was showing, so the card goes with it. */
   onClose:   () => void
   /** The thing the window shows (a node id): showing another one starts fresh. */
   resetKey?: string | number
   /** Titled and placed as the editor it replaces; without it the card window is centred near the top and says
    *  which window stopped. */
   standIn?:  StandInWindow
   children:  ReactNode
}

// #############
// # COMPONENT #
// #############

/** Around a part that draws its own floating window (the Typst editor windows): when it fails before its
 *  window exists there is no frame to keep, so the card comes in a window of its own, with Close. */
export function FloatingWindowBoundary({ operation, surface, onClose, resetKey, standIn, children }: FloatingWindowBoundaryProps) {
   const { t } = useLang()
   return (
      <SurfaceBoundary
         operation={operation}
         context={{ surface }}
         shown={t.crashWindowTitle}
         resetKey={resetKey}
         fallback={crash => (
            <CardWindow onClose={onClose} standIn={standIn}>
               <WindowRecoveryCard crash={crash} onClose={onClose} logLink={false} />
            </CardWindow>
         )}
      >
         {children}
      </SurfaceBoundary>
   )
}

function CardWindow({ onClose, standIn, children }: { onClose: () => void; standIn?: StandInWindow; children: ReactNode }) {
   const { t } = useLang()
   const bounds = usePopAWindowBounds()
   const [initialPosition] = useState(() => standIn?.anchorRect !== undefined
      ? computeAnchoredPosition(standIn.anchorRect, CARD_WINDOW_SIZE, bounds, { gap: ANCHOR_GAP, margin: VIEWPORT_MARGIN })
      : {
         top:  CARD_WINDOW_TOP,
         left: Math.max(VIEWPORT_MARGIN, Math.round((window.innerWidth - CARD_WINDOW_SIZE.width) / 2)),
      })
   return (
      <PopAWindow
         title={standIn?.title ?? t.crashWindowTitle}
         icon={<WindowTitleIcon icon={standIn?.icon} />}
         initialPosition={initialPosition}
         initialSize={CARD_WINDOW_SIZE}
         closeLabel={t.close}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={onClose}
      >
         {children}
      </PopAWindow>
   )
}
