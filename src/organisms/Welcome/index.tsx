/*
 * The pre-Binder surface, outside App with its own title bar, since decorations are off and HeaderMenuBar (the
 * real title bar) only mounts once a Binder is open. Two states: the first launch explains what a Binder is and
 * offers to create or open one; once a Binder is known, Welcome opens on the Binder list.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Context Imports --
import { LangProvider } from '../../contexts/LangContext'

// -- Component Imports --
import { LogoColor } from '../../atoms/Logo'
import { WindowControls } from '../../molecules/WindowControls'
import { BinderManager } from '../BinderManager'
import { FirstLaunch } from './FirstLaunch'
import { LanguageSelector } from './LanguageSelector'
import { WelcomeNotices } from './WelcomeNotices'

// -- Utils Imports --
import { pickFolder as pickNativeFolder } from '../../lib/native/pickFolder'

// -- Type Imports --
import type { Lang } from '../../lib/i18n'
import type { NativeBinder } from '../../hooks/useNativeBinder'

interface WelcomeFrameProps {
   binder:      NativeBinder
   /** The folder picker; the native one unless a test hands its own. */
   pickFolder?: () => Promise<string | null>
}

/** Its own language state (mirrors App's `documinter-lang`) and a title bar that renders in the loading phase too,
 *  so the window stays draggable and closable even during a slow restore. */
export function WelcomeFrame({ binder, pickFolder = pickNativeFolder }: WelcomeFrameProps) {
   const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('documinter-lang') as Lang) ?? 'en')
   useEffect(() => { localStorage.setItem('documinter-lang', lang) }, [lang])

   return (
      <LangProvider lang={lang} setLang={setLang}>
         <div className="flex min-h-screen flex-col bg-canvas text-text">
            <WelcomeTitleBar />
            <div className="flex-1 overflow-y-auto">
               {binder.phase === 'welcome' && (
                  binder.known.length === 0
                     ? <FirstLaunch binder={binder} pickFolder={pickFolder} />
                     : <LaterVisit binder={binder} pickFolder={pickFolder} />
               )}
            </div>
         </div>
      </LangProvider>
   )
}

/** Drag region + window controls only, on the band like every title bar. The language switch lives in the
 *  Welcome body, where a lost non-English user actually looks. */
function WelcomeTitleBar() {
   return (
      // min-h matches the main HeaderMenuBar's height (its logo h-7 + p-1 padding); with nothing else in it the
      // bar would otherwise collapse thin.
      <div className="shrink-0 flex items-center gap-1 p-1 px-3 min-h-[2.25rem] bg-band">
         <div data-tauri-drag-region className="flex-1 self-stretch" />
         <WindowControls />
      </div>
   )
}

/** Welcome once a Binder is known: a compact head, then the Binder list first, the explanation behind a link. */
function LaterVisit({ binder, pickFolder }: { binder: NativeBinder; pickFolder: () => Promise<string | null> }) {
   return (
      <div className="mx-auto flex w-full max-w-[720px] flex-col gap-4 px-6 pb-10 pt-7" data-welcome="list">
         <div className="flex items-center gap-2.5">
            <LogoColor className="h-[26px] w-auto" />
            <b className="text-[17px] font-semibold">Documinter</b>
            <span className="flex-1" />
            <LanguageSelector />
         </div>
         <WelcomeNotices binder={binder} />
         <BinderManager controls={binder} pickFolder={pickFolder} />
      </div>
   )
}
