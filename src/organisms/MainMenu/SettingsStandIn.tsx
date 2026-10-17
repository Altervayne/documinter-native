// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Component Imports --
import { SectionContent, SectionStrip } from './SectionParts'

/** Settings until its page exists (the phase after the Main menu shell): the rail entry is disabled, and Ctrl+, lands
 *  here on a page that says so. The Preferences menu stays on the band meanwhile. */
export function SettingsStandIn() {
   const { t } = useLang()
   return (
      <>
         <SectionStrip />
         <SectionContent>
            <p data-settings-stand-in="" className="text-[13px] text-muted">{t.later}</p>
         </SectionContent>
      </>
   )
}
