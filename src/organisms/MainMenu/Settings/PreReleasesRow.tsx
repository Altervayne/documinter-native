// -- React Imports --
import { useState } from 'react'

// -- Atom Imports --
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { APP_VERSION } from '../../../lib/appVersion'
import { readPreReleaseMode, writePreReleaseMode, type PreReleaseMode } from '../../../lib/updater/preReleaseChoice'
import { isPreRelease } from '../../../lib/updater/releaseVersion'

// -- Component Imports --
import { PreReleaseWarning } from './PreReleaseWarning'
import { SettingsRow } from './SettingsParts'
import type { SettingsFilter } from './settingsFilter'

// -- Type Imports --
import type { T } from '../../../lib/i18n'

/** What the choice does, under the label. */
function hintOf(mode: PreReleaseMode, t: T): string {
   switch (mode) {
      case 'off':  return isPreRelease(APP_VERSION) ? t.preReleaseOffRunningHint : t.preReleaseOffHint
      case 'tell': return t.preReleaseTellHint
      case 'auto': return t.preReleaseAutoHint
   }
}

/** Pre-releases: never offered, offered, or installed at launch, the last one behind a warning. Desktop app only. */
export function PreReleasesRow({ filter }: { filter: SettingsFilter }) {
   const { t } = useLang()
   const [mode, setMode] = useState(readPreReleaseMode)
   const [isWarning, setIsWarning] = useState(false)

   function choose(next: PreReleaseMode): void {
      setMode(next)
      writePreReleaseMode(next)
   }

   return (
      <>
         <SettingsRow
            id="preReleases"
            label={t.preReleaseLabel}
            hint={mode === 'auto' ? <span className="text-yellow">{hintOf(mode, t)}</span> : hintOf(mode, t)}
            filter={filter}
         >
            <SegmentedIconToggle<PreReleaseMode>
               ariaLabel={t.preReleaseLabel}
               value={mode}
               onChange={next => { if (next === 'auto' && mode !== 'auto') setIsWarning(true); else choose(next) }}
               options={[
                  { value: 'off',  label: t.preReleaseOff },
                  { value: 'tell', label: t.preReleaseTell },
                  { value: 'auto', label: t.preReleaseAuto },
               ]}
            />
         </SettingsRow>
         {isWarning && <PreReleaseWarning onCancel={() => setIsWarning(false)} onConfirm={() => { setIsWarning(false); choose('auto') }} />}
      </>
   )
}
