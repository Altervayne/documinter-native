// -- Icon Imports --
import { Moon, Sun } from 'lucide-react'

// -- Atom Imports --
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Lib Imports --
import { setSurfaceTone } from '../../../lib/palette'
import type { SurfaceTone } from '../../../lib/appSettings'

// -- Hook Imports --
import { useAppPalette } from '../../../hooks/useAppPalette'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Component Imports --
import { AppColorsBody } from './AppColors/AppColorsBody'
import { SettingsGroup, SettingsRow } from './SettingsParts'
import { isShown, type SettingsFilter } from './settingsFilter'

type AppTheme = 'light' | 'dark'

interface AppearanceCategoryProps {
   filter:        SettingsFilter
   /** The app/chrome theme (html[data-theme]), distinct from the per-document theme. */
   theme:         AppTheme
   onThemeChange: (theme: AppTheme) => void
}

/** Appearance: the app's light or dark theme and its surface tone, then App colors with everything the floating
 *  window held. The tone is for both themes and never dims. */
export function AppearanceCategory({ filter, theme, onThemeChange }: AppearanceCategoryProps) {
   const { t } = useLang()
   const { tone } = useAppPalette()
   return (
      <>
         {(isShown(filter, 'appTheme') || isShown(filter, 'appTone')) && (
            <SettingsGroup filter={filter}>
               {isShown(filter, 'appTheme') && (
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
               )}
               {isShown(filter, 'appTone') && (
                  <SettingsRow id="appTone" label={t.appToneLabel} hint={t.appToneHint} filter={filter}>
                     <SegmentedIconToggle<SurfaceTone>
                        ariaLabel={t.appToneLabel}
                        value={tone}
                        onChange={setSurfaceTone}
                        options={[
                           { value: 'neutral', label: t.appToneNeutral },
                           { value: 'accent',  label: t.appToneAccent },
                        ]}
                     />
                  </SettingsRow>
               )}
            </SettingsGroup>
         )}
         <AppColorsBody theme={theme} filter={filter} />
      </>
   )
}
