// -- Icon Imports --
import { FolderOpen, FolderPlus, Library } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { LogoColor } from '../../atoms/Logo'
import { CreateBinderForm } from '../../molecules/CreateBinderForm'
import { LanguageSelector } from './LanguageSelector'
import { WelcomeNotices } from './WelcomeNotices'

// -- Utils Imports --
import { binderErrorText } from '../../lib/native/binderFlowError'

// -- Type Imports --
import type { NativeBinder } from '../../hooks/useNativeBinder'

interface FirstLaunchProps {
   binder:     NativeBinder
   pickFolder: () => Promise<string | null>
}

/** Welcome with no Binder known yet: what Documinter does, what a Binder is, then create one (nothing prefilled)
 *  or open one made before. */
export function FirstLaunch({ binder, pickFolder }: FirstLaunchProps) {
   const { t } = useLang()
   return (
      <div className="mx-auto flex w-full max-w-[680px] flex-col gap-5 px-6 pb-10 pt-7" data-welcome="first">
         <div className="flex justify-end">
            <LanguageSelector />
         </div>

         <div className="flex flex-col items-center gap-2.5 text-center">
            <LogoColor className="h-14 w-auto" />
            <h1 className="text-[26px] font-semibold leading-8 tracking-tight">Documinter</h1>
            <p className="max-w-[520px] text-[13.5px] leading-relaxed text-muted">{t.welcomeFirstLead}</p>
         </div>

         <section className="flex flex-col gap-2.5 rounded-lg border border-border bg-panel p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-text">
               <Library size={16} className="text-muted" />
               {t.welcomeFirstTitle}
            </h2>
            <p className="text-[12.5px] leading-relaxed text-muted">{t.welcomeFirstBody}</p>
         </section>

         <WelcomeNotices binder={binder} />

         <div className="grid gap-3 sm:grid-cols-2">
            <section className="flex flex-col gap-2.5 rounded-lg border border-border bg-panel p-4">
               <h2 className="flex items-center gap-2 text-sm font-semibold text-text">
                  <FolderPlus size={16} className="text-muted" />
                  {t.welcomeCreateTitle}
               </h2>
               <p className="text-[12.5px] leading-relaxed text-muted">{t.welcomeCreateBody}</p>
               <CreateBinderForm busy={binder.busy} pickFolder={pickFolder} onCreate={(name, parent) => void binder.createBinder(name, parent)} />
            </section>

            <section className="flex flex-col gap-2.5 rounded-lg border border-border bg-panel p-4">
               <h2 className="flex items-center gap-2 text-sm font-semibold text-text">
                  <FolderOpen size={16} className="text-muted" />
                  {t.welcomeOpenFolder}
               </h2>
               <p className="text-[12.5px] leading-relaxed text-muted">{t.welcomeOpenBody}</p>
               <div className="mt-auto">
                  <Button onClick={() => void binder.openBinder()} disabled={binder.busy}>
                     <FolderOpen size={14} />
                     {binder.busy ? t.welcomeBusyOpening : t.welcomeOpenAction}
                  </Button>
               </div>
            </section>
         </div>

         {binder.error !== null && (
            <p role="alert" className="text-center text-sm text-red">{binderErrorText(binder.error, t)}</p>
         )}
      </div>
   )
}
