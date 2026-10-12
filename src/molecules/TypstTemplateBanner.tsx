// -- Icon Imports --
import { Check, LayoutTemplate } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Component Imports --
import { Button } from '../atoms/Button'

/** The strip above the pages while a page template is open: what is being edited, that a change reaches every
 *  page, how to leave, and a Done button that leaves. */
export function TypstTemplateBanner({ onDone }: { onDone: () => void }) {
   const { t } = useLang()
   return (
      <div className="flex shrink-0 items-center gap-2 border-b border-template/40 bg-[color-mix(in_srgb,var(--color-template)_12%,var(--color-frame))] py-1.5 pl-3 pr-2 text-xs leading-4 text-text">
         <LayoutTemplate size={14} className="shrink-0 text-template" />
         <span className="min-w-0">
            <b className="font-semibold text-template">{t.typstTemplateBannerTitle}</b>
            {' '}{t.typstTemplateBannerRest}{' '}
            <kbd className="rounded border border-border bg-control px-1 font-mono text-[11px] leading-4">{t.typstTemplateBannerKey}</kbd>
            {' '}{t.typstTemplateBannerLeave}
         </span>
         <span className="flex-1" />
         <Button variant="default" size="sm" onClick={onDone}>
            <Check size={13} />
            {t.typstTemplateDone}
         </Button>
      </div>
   )
}
