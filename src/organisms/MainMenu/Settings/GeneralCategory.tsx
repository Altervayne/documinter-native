// -- Atom Imports --
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useLengthUnit } from '../../../contexts/LengthUnitContext'
import { useNativeBinderControls } from '../../../contexts/NativeBinderContext'

// -- Utils Imports --
import { LENGTH_UNITS, lengthFormat, unitName, unitSymbol, type LengthUnit } from '../../../lib/lengthUnits'

// -- Component Imports --
import { SettingsGroup, SettingsRow } from './SettingsParts'
import { PreReleasesRow } from './PreReleasesRow'
import { UpdatesRow } from './UpdatesRow'
import { isShown, type SettingsFilter } from './settingsFilter'

// -- Type Imports --
import type { Lang } from '../../../lib/i18n'

/** General: the interface language and the unit lengths show in, then the updates and pre-releases rows (the desktop app only). The
 *  first two are the app-wide choices the Welcome screen and the page setup already use (`documinter-lang`,
 *  `documinter-length-unit`), so this is one more view of them. */
export function GeneralCategory({ filter }: { filter: SettingsFilter }) {
   const { t, lang, setLang } = useLang()
   const lengthUnit = useLengthUnit()
   const unitFormat = lengthFormat(lengthUnit.unit, t)
   const isNative = useNativeBinderControls() !== null
   const showUpdates = isNative && isShown(filter, 'updates')
   const showPreReleases = isNative && isShown(filter, 'preReleases')
   if (!isShown(filter, 'language') && !isShown(filter, 'units') && !showUpdates && !showPreReleases) return null

   return (
      <SettingsGroup filter={filter}>
         {isShown(filter, 'language') && (
            <SettingsRow id="language" label={t.language} filter={filter}>
               <SegmentedIconToggle<Lang>
                  ariaLabel={t.language}
                  value={lang}
                  onChange={setLang}
                  options={[
                     { value: 'en', label: 'English' },
                     { value: 'fr', label: 'Français' },
                  ]}
               />
            </SettingsRow>
         )}
         {/* Display only: every length keeps its stored value whatever the unit. */}
         {isShown(filter, 'units') && (
            <SettingsRow id="units" label={t.typstUnits} hint={t.typstUnitsHint} filter={filter}>
               <SegmentedIconToggle<LengthUnit>
                  ariaLabel={t.typstUnits}
                  value={lengthUnit.unit}
                  onChange={lengthUnit.setUnit}
                  options={LENGTH_UNITS.map(unit => ({ value: unit, label: unitSymbol(unit, unitFormat), title: unitName(unit, t) }))}
               />
            </SettingsRow>
         )}
         {showUpdates && <UpdatesRow filter={filter} />}
         {showPreReleases && <PreReleasesRow filter={filter} />}
      </SettingsGroup>
   )
}
