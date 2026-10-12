// -- Icon Imports --
import { FileText, LayoutTemplate } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

/** The canvas toolbar's reading of what the page edits: the content, or the page template in the template hue. */
export function TypstModeIndicator({ isTemplate }: { isTemplate: boolean }) {
   const { t } = useLang()
   return (
      <span
         className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-[3px] text-xs font-medium leading-4 ${
            isTemplate ? 'border-template/50 bg-template/12 text-template' : 'border-border bg-control text-muted'
         }`}
      >
         {isTemplate ? <LayoutTemplate size={12} /> : <FileText size={12} />}
         {isTemplate ? t.typstModeTemplate : t.typstModeContent}
      </span>
   )
}
