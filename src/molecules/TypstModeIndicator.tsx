// -- Icon Imports --
import { FileText, LayoutTemplate } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

interface TypstModeIndicatorProps {
   isTemplate: boolean
   /** The icon alone, the words kept for the tooltip and screen readers: a toolbar short of room. */
   isCompact?: boolean
}

/** The canvas toolbar's reading of what the page edits: the content, or the page template in the template hue. */
export function TypstModeIndicator({ isTemplate, isCompact = false }: TypstModeIndicatorProps) {
   const { t } = useLang()
   const label = isTemplate ? t.typstModeTemplate : t.typstModeContent
   return (
      <span
         title={isCompact ? label : undefined}
         aria-label={isCompact ? label : undefined}
         role={isCompact ? 'img' : undefined}
         className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border py-[3px] text-xs font-medium leading-4 ${isCompact ? 'px-1.5' : 'px-2'} ${
            isTemplate ? 'border-template/50 bg-template/12 text-template' : 'border-border bg-control text-muted'
         }`}
      >
         {isTemplate ? <LayoutTemplate size={12} /> : <FileText size={12} />}
         {!isCompact && label}
      </span>
   )
}
