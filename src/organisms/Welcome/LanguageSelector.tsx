// -- Icon Imports --
import { Languages } from 'lucide-react'

// -- Util Imports --
import { clsx } from '../../lib/clsx'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Type Imports --
import type { Lang } from '../../lib/i18n'

const LANGUAGES: readonly Lang[] = ['en', 'fr']

/** The language choice in row two of the band, on Welcome: a globe and two short codes, the chosen one on the
 *  band's hover fill. Each code is named in full on hover and to a screen reader, in its own language, so its
 *  purpose reads even to someone who cannot read the current UI language. */
export function LanguageSelector() {
   const { t, lang, setLang } = useLang()
   const names: Record<Lang, string> = { en: t.languageEnglish, fr: t.languageFrench }
   return (
      <div role="group" aria-label={t.language} className="shrink-0 self-center mr-2.5 inline-flex items-center gap-1.5 text-band-muted">
         <Languages size={15} />
         <div className="inline-flex gap-0.5 p-0.5 rounded-[7px]">
            {LANGUAGES.map(code => (
               <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  title={names[code]}
                  aria-label={names[code]}
                  aria-pressed={code === lang}
                  className={clsx(
                     'h-6 px-[9px] rounded-[5px] font-mono text-xs leading-none font-semibold transition-colors cursor-pointer',
                     code === lang ? 'bg-band-hover text-band-text' : 'text-band-muted hover:text-band-text hover:bg-band-hover',
                  )}
               >
                  {code.toUpperCase()}
               </button>
            ))}
         </div>
      </div>
   )
}
