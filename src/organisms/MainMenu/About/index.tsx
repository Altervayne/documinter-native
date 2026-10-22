// -- Library Imports --
import { ExternalLink } from 'lucide-react'

// -- Atom Imports --
import { LogoMono } from '../../../atoms/Logo'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { APP_VERSION } from '../../../lib/appVersion'

// -- Component Imports --
import { SectionContent, SectionStrip } from '../SectionParts'

// #############
// # CONSTANTS #
// #############

const LICENSE_URL = 'https://www.apache.org/licenses/LICENSE-2.0'

// #############
// # COMPONENT #
// #############

/** About, reached from the foot of the rail: one large centred card with the logo and name in the Documinter mint,
 *  the version, what Documinter is, the notice that the name and logo are trademarks, and the license with its link.
 *  The mint is the kind mark token (the logo's #47aeaa, darkened on the light theme to hold on white). It has no
 *  strip line of its own. */
export function AboutSection() {
   const { t } = useLang()
   const mint = { color: 'var(--color-kind-documint)' }
   return (
      <>
         <SectionStrip />
         <SectionContent>
            <div className="flex min-h-full items-center justify-center">
               <div
                  data-about=""
                  className="flex w-full max-w-[520px] flex-col items-center gap-4 rounded-2xl bg-raised px-10 pt-11 pb-9 text-center ring-1 ring-border"
               >
                  <LogoMono className="h-24 w-auto shrink-0" style={mint} />
                  <div data-about-name="" className="font-mono text-[34px] leading-[1.2] font-bold tracking-[-0.02em]" style={mint}>Documinter</div>
                  <span data-about-version="" className="rounded-full bg-control px-3 py-1 text-xs leading-[1.3] font-medium text-muted">
                     {t.aboutVersion.replace('{version}', APP_VERSION)}
                  </span>
                  <p className="text-[15px] leading-[1.5] text-text">{t.aboutTagline}</p>
                  <div className="h-px w-16 bg-border" />
                  <p className="max-w-[400px] text-[12.5px] leading-[1.55] text-muted">{t.aboutBrand}</p>
                  <a
                     href={LICENSE_URL}
                     target="_blank"
                     rel="noopener noreferrer"
                     className="inline-flex items-center gap-1 font-mono text-xs text-muted transition-colors hover:text-text"
                  >
                     {t.aboutLicense}
                     <ExternalLink size={11} className="shrink-0" />
                  </a>
               </div>
            </div>
         </SectionContent>
      </>
   )
}
