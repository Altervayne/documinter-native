// -- Icon Imports --
import { Check, LayoutTemplate } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'

// -- Type Imports --
import type { TypstPenMode } from '../contexts/TypstEditingContext'
import type { T } from '../lib/i18n'

const KEY_CLASS = 'rounded border bg-control px-1 font-mono text-[11px] leading-4'

/** What Escape does first while the pen is out: the levels it leaves, one per press, before the template. */
function escapeStack(pen: TypstPenMode, t: T): string | null {
   switch (pen) {
      case 'off':     return null
      case 'armed':   return t.typstPenBannerArmed
      case 'drawing': return t.typstPenBannerDrawing
      case 'editing': return t.typstPenBannerEditing
   }
}

/** The strip above the pages while a page template is open: what is being edited, that a change reaches every
 *  page, how to leave, and a Done button that leaves. While the pen is out, the way to leave is dimmed and the
 *  Escape stack takes the place of the note. */
export function TypstTemplateBanner({ pen = 'off', onDone }: { pen?: TypstPenMode; onDone: () => void }) {
   const { t } = useLang()
   const stack = escapeStack(pen, t)
   return (
      <div className="flex shrink-0 items-center gap-2 border-b border-template/40 bg-[color-mix(in_srgb,var(--color-template)_12%,var(--color-frame))] py-1.5 pl-3 pr-2 text-xs leading-4 text-text">
         <LayoutTemplate size={14} className="shrink-0 text-template" />
         <span className="min-w-0">
            <b className="font-semibold text-template">{t.typstTemplateBannerTitle}</b>
            {' '}
            {stack === null ? (
               <>
                  {t.typstTemplateBannerRest}{' '}
                  <kbd className={`${KEY_CLASS} border-border`}>{t.typstTemplateBannerKey}</kbd>
                  {' '}{t.typstTemplateBannerLeave}
               </>
            ) : (
               <>
                  <span data-banner-leave="" className="opacity-45">
                     <kbd className={`${KEY_CLASS} border-border`}>{t.typstTemplateBannerKey}</kbd>
                     {' '}{t.typstTemplateBannerLeave}
                  </span>
                  {' '}
                  <span data-banner-escape-stack="">
                     <kbd className={`${KEY_CLASS} border-template`}>{t.typstTemplateBannerKey}</kbd>
                     {' '}{stack}
                  </span>
               </>
            )}
         </span>
         <span className="flex-1" />
         <Button variant="default" size="sm" onClick={onDone}>
            <Check size={13} />
            {t.typstTemplateDone}
         </Button>
      </div>
   )
}
