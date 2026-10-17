// -- Icon Imports --
import { Moon, Sun } from 'lucide-react'

// -- Atom Imports --
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { AppColorsBody } from '../../AppColorsWindow/AppColorsBody'
import { SettingsGroup, SettingsRow } from './SettingsParts'
import { isShown, type SettingsFilter } from './settingsFilter'

type AppTheme = 'light' | 'dark'

interface AppearanceCategoryProps {
   filter:        SettingsFilter
   /** The app/chrome theme (html[data-theme]), distinct from the per-document theme. */
   theme:         AppTheme
   onThemeChange: (theme: AppTheme) => void
}

/** Appearance: the app's light or dark theme, then App colors with everything the floating window held. */
export function AppearanceCategory({ filter, theme, onThemeChange }: AppearanceCategoryProps) {
   const { t } = useLang()
   return (
      <>
         {isShown(filter, 'appTheme') && (
            <SettingsGroup filter={filter}>
               <SettingsRow id="appTheme" label={t.appLabel} filter={filter}>
                  <SegmentedIconToggle<AppTheme>
                     ariaLabel={t.appLabel}
                     value={theme}
                     onChange={onThemeChange}
                     options={[
                        { value: 'light', label: t.light, icon: <Sun size={13} /> },
                        { value: 'dark',  label: t.dark,  icon: <Moon size={13} /> },
                     ]}
                  />
               </SettingsRow>
            </SettingsGroup>
         )}
         <AppColorsBody theme={theme} filter={filter} />
      </>
   )
}
