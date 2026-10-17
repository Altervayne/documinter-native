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

/** About, reached from the foot of the rail: the logo, the name and version, what Documinter is, the notice that the
 *  name and logo are trademarks, and the license with its link. It has no strip line of its own. */
export function AboutSection() {
   const { t } = useLang()
   return (
      <>
         <SectionStrip />
         <SectionContent>
            <div data-about="" className="flex max-w-[560px] flex-col gap-3.5 text-[13px] leading-[1.55]">
               <div className="flex items-center gap-3.5">
                  <LogoMono className="h-11 w-auto shrink-0 text-text" />
                  <div>
                     <div className="font-mono text-[22px] leading-[1.1] font-bold text-text">Documinter</div>
                     <span className="text-muted">{t.aboutVersion.replace('{version}', APP_VERSION)}</span>
                  </div>
               </div>
               <p className="text-text">{t.aboutTagline}</p>
               <p className="text-muted">{t.aboutBrand}</p>
               <a
                  href={LICENSE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 self-start font-mono text-xs text-muted transition-colors hover:text-text"
               >
                  {t.aboutLicense}
                  <ExternalLink size={11} className="shrink-0" />
               </a>
            </div>
         </SectionContent>
      </>
   )
}
