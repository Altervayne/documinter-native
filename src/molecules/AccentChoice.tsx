/* The document's accent as a choice at the top of a color popover. */

// -- Icon Imports --
import { Check } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'

// -- Style Imports --
import './accentChoice.css'

export function AccentChoice({ accent, isOn, onPick }: { accent: string; isOn: boolean; onPick: () => void }) {
   const { t } = useLang()
   return (
      <button type="button" data-style-accent-choice="" aria-pressed={isOn} className="style-accent-choice" onClick={onPick}>
         <span className="style-accent-square h-4 w-4 rounded" style={{ background: accent }} />
         {t.accent}
         {isOn ? <Check size={13} className="ml-auto" /> : <span className="ml-auto font-mono text-[11px] text-muted">{accent}</span>}
      </button>
   )
}
