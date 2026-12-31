// -- Atom Imports --
import { Button } from '../../../atoms/Button'

// -- Context Imports --
import { useLang } from '../../../contexts/LangContext'

// -- Utils Imports --
import { APP_VERSION } from '../../../lib/appVersion'
import { checkForUpdates, useUpdater } from '../../../lib/updater/updaterStore'
import type { UpdaterState } from '../../../lib/updater/updaterMachine'

// -- Component Imports --
import { SettingsRow } from './SettingsParts'
import type { SettingsFilter } from './settingsFilter'

// -- Type Imports --
import type { T } from '../../../lib/i18n'

/** The one line under the version: the last check's result, or nothing before the first check. A failed check or
 *  install states its reason and is never worded as up to date. */
function resultLine(state: UpdaterState, t: T): string | null {
   switch (state.kind) {
      case 'checking':    return t.updateChecking
      case 'upToDate':    return t.updateUpToDate
      case 'available':
      case 'downloading':
      case 'counting':
      case 'held':
      case 'ready':       return t.updateAvailableLine.replace('{version}', state.update.version)
      case 'error':
         return (state.update ? t.updateInstallFailed : t.updateCheckFailed).replace('{reason}', () => state.message)
      case 'idle':        return null
   }
}

/** Updates: the running version, Check for updates, and the result of the last check. Desktop app only. */
export function UpdatesRow({ filter }: { filter: SettingsFilter }) {
   const { t } = useLang()
   const { state } = useUpdater()
   const busy = state.kind === 'checking' || state.kind === 'downloading' || state.kind === 'ready' || state.kind === 'counting'
   const line = resultLine(state, t)

   return (
      <SettingsRow
         id="updates"
         label={t.updateSettingsLabel}
         hint={[t.updateSettingsVersion.replace('{version}', APP_VERSION), line].filter(part => part !== null).join('. ')}
         filter={filter}
      >
         <Button size="sm" disabled={busy} className="disabled:opacity-45 disabled:cursor-not-allowed" onClick={() => void checkForUpdates('manual')}>{t.updateCheck}</Button>
      </SettingsRow>
   )
}
