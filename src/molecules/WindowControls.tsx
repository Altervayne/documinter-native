/*
 * Native window caption buttons (Windows layout: minimize / maximize-restore / close). Rendered
 * only inside the Tauri shell, where the OS title bar is off and the band stands in. The
 * maximize glyph tracks the real window state, flipping to a restore glyph while maximized. They
 * sit on the band, as every title bar that holds them does. AppBand mounts them.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Library Imports --
import { getCurrentWindow } from '@tauri-apps/api/window'

// -- Icon Imports --
import { Minus, Square, Copy, X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

export function WindowControls() {
   const { t } = useLang()
   const [maximized, setMaximized] = useState(false)

   // onResized fires on maximize, restore and manual resize alike, so re-reading isMaximized there
   // keeps the glyph in sync across every transition.
   useEffect(() => {
      const appWindow = getCurrentWindow()
      let unlisten: (() => void) | undefined
      let active = true

      appWindow.isMaximized().then((value) => { if (active) setMaximized(value) })
      appWindow.onResized(() => {
         appWindow.isMaximized().then((value) => { if (active) setMaximized(value) })
      }).then((stop) => {
         if (active) unlisten = stop
         else stop()
      })

      return () => {
         active = false
         unlisten?.()
      }
   }, [])

   function handleMinimize() {
      getCurrentWindow().minimize()
   }

   function handleToggleMaximize() {
      getCurrentWindow().toggleMaximize()
   }

   function handleClose() {
      getCurrentWindow().close()
   }

   // Stretches to the band's first row (40 px) and sits flush on the window edge like real caption buttons.
   // Not a drag region, these are interactive controls.
   return (
      <div className="shrink-0 flex items-stretch self-stretch ml-2">
         <button
            type="button"
            onClick={handleMinimize}
            title={t.windowMinimize}
            aria-label={t.windowMinimize}
            className="flex w-[46px] items-center justify-center text-band-muted transition-colors hover:bg-band-hover hover:text-band-text cursor-pointer"
         >
            <Minus size={16} />
         </button>
         <button
            type="button"
            onClick={handleToggleMaximize}
            title={maximized ? t.windowRestore : t.windowMaximize}
            aria-label={maximized ? t.windowRestore : t.windowMaximize}
            className="flex w-[46px] items-center justify-center text-band-muted transition-colors hover:bg-band-hover hover:text-band-text cursor-pointer"
         >
            {maximized ? <Copy size={14} /> : <Square size={14} />}
         </button>
         <button
            type="button"
            onClick={handleClose}
            title={t.windowClose}
            aria-label={t.windowClose}
            className="flex w-[46px] items-center justify-center text-band-muted transition-colors hover:bg-[var(--callout-danger-accent)] hover:text-white cursor-pointer"
         >
            <X size={16} />
         </button>
      </div>
   )
}
