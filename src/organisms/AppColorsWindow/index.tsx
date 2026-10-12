// -- React Imports --
import { useState } from 'react'

// -- Library Imports --
import { PopAWindow } from 'react-pop-a-window'

// -- Icon Imports --
import { Palette } from 'lucide-react'

// -- Lib Imports --
import { closeAppColors, type PaletteTheme } from '../../lib/palette'

// -- Hook Imports --
import { useAppPalette } from '../../hooks/useAppPalette'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { WindowTitleIcon } from '../../molecules/WindowTitleIcon'
import { WindowBoundary } from '../errors/WindowBoundary'
import { AppColorsBody } from './AppColorsBody'

// -- Style Imports --
import './appColors.css'

// #############
// # CONSTANTS #
// #############

const PREFERRED_SIZE = { width: 420, height: 790 }
const MIN_SIZE = { width: 360, height: 320 }
const MAX_SIZE = { width: 720, height: 1200 }
const WINDOW_MARGIN = 12
const TOP_OFFSET = 70
const RIGHT_OFFSET = 24

// #############
// # COMPONENT #
// #############

/** App colors: a floating window, not a modal, so the whole app behind it re-colors live and is the preview.
 *  Opened from Preferences. */
export function AppColorsWindow({ theme }: { theme: PaletteTheme }) {
   const { windowOpen } = useAppPalette()
   if (!windowOpen) return null
   return <AppColorsFrame theme={theme} />
}

function AppColorsFrame({ theme }: { theme: PaletteTheme }) {
   const { t } = useLang()
   // Opens at the top right, over the Block panel rather than the page; clamped by the shell.
   const [placement] = useState(() => {
      const height = Math.min(PREFERRED_SIZE.height, window.innerHeight - TOP_OFFSET - WINDOW_MARGIN)
      return {
         position: { top: TOP_OFFSET, left: Math.max(WINDOW_MARGIN, window.innerWidth - PREFERRED_SIZE.width - RIGHT_OFFSET) },
         size:     { width: PREFERRED_SIZE.width, height: Math.max(MIN_SIZE.height, height) },
      }
   })

   return (
      <PopAWindow
         title={t.appColorsTitle}
         icon={<WindowTitleIcon icon={<Palette size={15} />} />}
         initialPosition={placement.position}
         initialSize={placement.size}
         minSize={MIN_SIZE}
         maxSize={MAX_SIZE}
         margin={WINDOW_MARGIN}
         bodyClassName="panel-window-body"
         focusOnOpen={false}
         closeLabel={t.paletteDone}
         resizeLabel={t.blockWindowResize}
         stopContextMenuPropagation={true}
         onClose={closeAppColors}
      >
         <WindowBoundary onClose={closeAppColors} surface="panel-window">
            <AppColorsBody theme={theme} />
         </WindowBoundary>
      </PopAWindow>
   )
}
