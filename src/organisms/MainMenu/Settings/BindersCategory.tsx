// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'
import { useNativeBinderControls } from '../../../contexts/NativeBinderContext'

// -- Utils Imports --
import { pickFolder } from '../../../lib/native/pickFolder'

// -- Component Imports --
import { BinderManager } from '../../BinderManager'
import { SettingsGroup, SettingsRow } from './SettingsParts'
import { isShown, type SettingsFilter } from './settingsFilter'

/** Binders: the list that replaces the Manage Binders window, every known Binder with the open one marked, Rename and
 *  the row menu (Remove from list, Delete Binder...), and the two ways to add one. Desktop app only: the web has no
 *  Binder list. Every change goes through the host's controls, as it did from the window. */
export function BindersCategory({ filter }: { filter: SettingsFilter }) {
   const { t } = useLang()
   const controls = useNativeBinderControls()
   if (controls === null || !isShown(filter, 'binders')) return null

   return (
      <SettingsGroup filter={filter}>
         <SettingsRow id="binders" label={t.catBinders} hint={t.bindersHint} filter={filter} stacked>
            <div data-manage-binders="">
               <BinderManager controls={controls} pickFolder={pickFolder} showHeading={false} look="settings" />
            </div>
         </SettingsRow>
      </SettingsGroup>
   )
}
