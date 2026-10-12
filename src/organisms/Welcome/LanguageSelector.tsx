// -- Icon Imports --
import { Languages } from 'lucide-react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Type Imports --
import type { Lang } from '../../lib/i18n'

const LANGUAGE_NAMES: Record<Lang, string> = { en: 'English', fr: 'Français' }

/** A globe-marked language switch showing full language names, so its purpose reads even to someone who
 *  cannot read the current UI language. */
export function LanguageSelector() {
   const { lang, setLang } = useLang()
   const languages: Lang[] = ['en', 'fr']
   return (
      <div className="flex items-center gap-1 rounded-full border border-border bg-control py-1 pl-2.5 pr-1">
         <Languages size={15} className="text-muted" />
         {languages.map(code => (
            <button
               key={code}
               type="button"
               onClick={() => setLang(code)}
               className={
                  'rounded-full px-3 py-0.5 text-xs transition-colors cursor-pointer ' +
                  (code === lang ? 'bg-raised text-text font-semibold ring-1 ring-accent-fill' : 'text-muted hover:bg-hover hover:text-text')
               }
            >
               {LANGUAGE_NAMES[code]}
            </button>
         ))}
      </div>
   )
}
