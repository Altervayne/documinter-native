// -- Icon Imports --
import { PackageOpen, X } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Type Imports --
import type { NativeBinder } from '../../hooks/useNativeBinder'

/** What Welcome says above both of its states: the last Binder did not reopen (with a retry), or a launched Tin or
 *  template waits for a Binder to import into. */
export function WelcomeNotices({ binder }: { binder: NativeBinder }) {
   const { t } = useLang()
   return (
      <>
         {binder.notice !== null && (
            <div className="flex w-full flex-col gap-2 rounded-lg border border-border bg-sheet px-4 py-3 text-sm" data-restore-failed="">
               <p className="text-text">{t.binderRestoreFailed}</p>
               <p className="truncate font-mono text-[11px] text-muted" title={binder.notice.message}>{binder.notice.message}</p>
               <button
                  type="button"
                  onClick={() => { if (binder.notice !== null) void binder.switchBinder(binder.notice.path) }}
                  disabled={binder.busy}
                  className="self-start rounded border border-border px-3 py-1 text-xs font-medium transition-colors hover:bg-hover disabled:opacity-50 cursor-pointer"
               >
                  {t.errorTryAgain}
               </button>
            </div>
         )}

         {binder.pendingImportKind !== null && (
            <div className="flex w-full items-start gap-3 rounded-lg border border-border bg-sheet px-4 py-3 text-sm text-text">
               <PackageOpen size={18} className="mt-0.5 shrink-0 text-muted" />
               <p className="flex-1 leading-relaxed">
                  {binder.pendingImportKind === 'tin' ? t.welcomeTinPending : t.welcomeTemplatePending}
               </p>
               <button
                  type="button"
                  onClick={binder.dismissPendingImport}
                  title={t.welcomeImportDismiss}
                  aria-label={t.welcomeImportDismiss}
                  className="shrink-0 rounded p-0.5 text-muted transition-colors hover:text-text cursor-pointer"
               >
                  <X size={15} />
               </button>
            </div>
         )}
      </>
   )
}
