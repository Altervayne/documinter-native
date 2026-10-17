// -- React Imports --
import { useState } from 'react'

// -- Atom Imports --
import { SegmentedIconToggle } from '../../../atoms/SegmentedIconToggle'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useNativeBinderControls } from '../../../contexts/NativeBinderContext'

// -- Utils Imports --
import { readBinderLaunch, readLaunchTabs, writeBinderLaunch, writeLaunchTabs, type BinderLaunch, type LaunchTabs } from '../../../lib/appSettings'

// -- Component Imports --
import { SettingsGroup, SettingsRow } from './SettingsParts'
import { isShown, type SettingsFilter } from './settingsFilter'

/** Launch: what the app opens on (the desktop app only) and what a Binder opens with. A launched `.mint` still opens
 *  its own Binder. */
export function LaunchCategory({ filter }: { filter: SettingsFilter }) {
   const { t } = useLang()
   const isNative = useNativeBinderControls() !== null
   const [binderLaunch, setBinderLaunch] = useState(readBinderLaunch)
   const [launchTabs, setLaunchTabs] = useState(readLaunchTabs)
   const showBinder = isNative && isShown(filter, 'binderLaunch')
   const showTabs = isShown(filter, 'launchTabs')
   if (!showBinder && !showTabs) return null

   return (
      <SettingsGroup filter={filter}>
         {showBinder && (
            <SettingsRow id="binderLaunch" label={t.launchBinder} filter={filter}>
               <SegmentedIconToggle<BinderLaunch>
                  ariaLabel={t.launchBinder}
                  value={binderLaunch}
                  onChange={value => { setBinderLaunch(value); writeBinderLaunch(value) }}
                  options={[
                     { value: 'last', label: t.launchLastBinder },
                     { value: 'list', label: t.launchBinderList },
                  ]}
               />
            </SettingsRow>
         )}
         {showTabs && (
            <SettingsRow id="launchTabs" label={t.launchTabs} hint={t.launchTabsHint} filter={filter}>
               <SegmentedIconToggle<LaunchTabs>
                  ariaLabel={t.launchTabs}
                  value={launchTabs}
                  onChange={value => { setLaunchTabs(value); writeLaunchTabs(value) }}
                  options={[
                     { value: 'restore', label: t.launchRestore },
                     { value: 'none',    label: t.launchNone },
                     { value: 'new',     label: t.launchNew },
                  ]}
               />
            </SettingsRow>
         )}
      </SettingsGroup>
   )
}
