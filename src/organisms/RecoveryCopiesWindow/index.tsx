// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { PopAWindow } from 'react-pop-a-window'

// -- Icon Imports --
import { History } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useRecovery } from '../../contexts/RecoveryContext'

// -- Component Imports --
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { WindowBoundary } from '../errors/WindowBoundary'
import { RecoveryCopiesBody } from './RecoveryCopiesBody'

// -- Type Imports --
import type { RecoveryControls } from '../../contexts/RecoveryContext'

// #############
// # CONSTANTS #
// #############

const PREFERRED_SIZE = { width: 500, height: 420 }
const MIN_SIZE = { width: 360, height: 220 }
const MAX_SIZE = { width: 960, height: 1200 }
const WINDOW_MARGIN = 12
const TOP_OFFSET = 112
const RIGHT_OFFSET = 16

// #############
// # COMPONENT #
// #############

/** The Recovery copies window: every copy kept, this Binder first, each with Open and a bin. A floating window
 *  like the error log, opened from the recovery status item. */
export function RecoveryCopiesWindow() {
   const recovery = useRecovery()
   if (recovery === null || !recovery.windowOpen) return null
   return <RecoveryCopiesFrame recovery={recovery} />
}

function RecoveryCopiesFrame({ recovery }: { recovery: RecoveryControls }) {
   const { t } = useLang()
   // Opens near the top right, below where the error log opens; clamped by the shell.
   const [placement] = useState(() => {
      const height = Math.min(PREFERRED_SIZE.height, window.innerHeight - TOP_OFFSET - WINDOW_MARGIN)
      return {
         position: { top: TOP_OFFSET, left: Math.max(WINDOW_MARGIN, window.innerWidth - PREFERRED_SIZE.width - RIGHT_OFFSET) },
         size:     { width: PREFERRED_SIZE.width, height: Math.max(MIN_SIZE.height, height) },
      }
   })

   return (
      <PopAWindow
         title={t.recoveryWindowTitle}
         icon={<WindowTitleIcon icon={<History size={15} />} />}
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
         onClose={recovery.closeWindow}
      >
         <WindowBoundary onClose={recovery.closeWindow} surface="panel-window">
            <RecoveryCopiesBody recovery={recovery} />
         </WindowBoundary>
      </PopAWindow>
   )
}
