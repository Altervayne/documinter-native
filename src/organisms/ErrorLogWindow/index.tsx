// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { PopAWindow } from 'react-pop-a-window'

// -- Icon Imports --
import { ScrollText } from 'lucide-react'

// -- Util Imports --
import { closeErrorLog } from '../../lib/errors'

// -- Hook Imports --
import { useErrorAttention } from '../../hooks/useErrorAttention'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { WindowBoundary } from '../errors/WindowBoundary'
import { ErrorLogBody } from './ErrorLogBody'

// #############
// # CONSTANTS #
// #############

const PREFERRED_SIZE = { width: 532, height: 600 }
const MIN_SIZE = { width: 360, height: 260 }
const MAX_SIZE = { width: 960, height: 1200 }
const WINDOW_MARGIN = 12
const TOP_OFFSET = 70
const RIGHT_OFFSET = 24

// #############
// # COMPONENT #
// #############

/** The error log: a floating window, not a modal, so it stays open while the writer tries again. Opened
 *  from About, the menu-bar status item, and the Error log buttons of toasts and recovery cards. */
export function ErrorLogWindow() {
   const { logOpen } = useErrorAttention()
   if (!logOpen) return null
   return <ErrorLogFrame />
}

function ErrorLogFrame() {
   const { t } = useLang()
   // Opens near the top right, where it covers the least of the page; clamped by the shell.
   const [placement] = useState(() => {
      const height = Math.min(PREFERRED_SIZE.height, window.innerHeight - TOP_OFFSET - WINDOW_MARGIN)
      return {
         position: { top: TOP_OFFSET, left: Math.max(WINDOW_MARGIN, window.innerWidth - PREFERRED_SIZE.width - RIGHT_OFFSET) },
         size:     { width: PREFERRED_SIZE.width, height: Math.max(MIN_SIZE.height, height) },
      }
   })

   return (
      <PopAWindow
         title={t.logTitle}
         icon={<WindowTitleIcon icon={<ScrollText size={15} />} />}
         initialPosition={placement.position}
         initialSize={placement.size}
         minSize={MIN_SIZE}
         maxSize={MAX_SIZE}
         margin={WINDOW_MARGIN}
         bodyClassName="panel-window-body"
         focusOnOpen={false}
         closeLabel={t.close}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={closeErrorLog}
      >
         <WindowBoundary onClose={closeErrorLog} surface="panel-window">
            <ErrorLogBody />
         </WindowBoundary>
      </PopAWindow>
   )
}
