// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { PopAWindow } from 'react-pop-a-window'

// -- Icon Imports --
import { Library } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { WindowTitleIcon } from '../molecules/WindowTitleIcon'
import { WindowBoundary } from './errors/WindowBoundary'
import { BinderManager } from './BinderManager'

// -- Utils Imports --
import { pickFolder } from '../lib/native/pickFolder'

// -- Type Imports --
import type { BinderListControls } from '../contexts/NativeBinderContext'

// #############
// # CONSTANTS #
// #############

const PREFERRED_SIZE = { width: 620, height: 560 }
const MIN_SIZE = { width: 420, height: 300 }
const MAX_SIZE = { width: 1100, height: 1200 }
const WINDOW_MARGIN = 12
const TOP_OFFSET = 64

// #############
// # COMPONENT #
// #############

/** Manage Binders: the full Binder list in a floating window, so the open Binder stays mounted behind it. Opened
 *  from the header switcher; a switch from it remounts the app, which closes it. */
export function ManageBindersWindow({ controls, onClose }: { controls: BinderListControls; onClose: () => void }) {
   const { t } = useLang()
   // Opens centered under the menu bar; clamped by the shell.
   const [placement] = useState(() => {
      const height = Math.min(PREFERRED_SIZE.height, window.innerHeight - TOP_OFFSET - WINDOW_MARGIN)
      return {
         position: { top: TOP_OFFSET, left: Math.max(WINDOW_MARGIN, Math.round((window.innerWidth - PREFERRED_SIZE.width) / 2)) },
         size:     { width: PREFERRED_SIZE.width, height: Math.max(MIN_SIZE.height, height) },
      }
   })

   return (
      <PopAWindow
         title={t.welcomeBinders}
         icon={<WindowTitleIcon icon={<Library size={15} />} />}
         initialPosition={placement.position}
         initialSize={placement.size}
         minSize={MIN_SIZE}
         maxSize={MAX_SIZE}
         margin={WINDOW_MARGIN}
         bodyClassName="panel-window-body"
         closeLabel={t.close}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={onClose}
      >
         <WindowBoundary onClose={onClose} surface="panel-window">
            <div className="min-h-0 flex-1 overflow-y-auto p-4" data-manage-binders="">
               <BinderManager controls={controls} pickFolder={pickFolder} showHeading={false} />
            </div>
         </WindowBoundary>
      </PopAWindow>
   )
}
