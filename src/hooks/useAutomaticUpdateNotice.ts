// -- React Imports --
import { useEffect, useEffectEvent } from 'react'

// -- Context Imports --
import { useLang } from '../contexts/LangContext'
import { useToast } from '../contexts/ToastContext'

// -- Utils Imports --
import { APP_VERSION } from '../lib/appVersion'
import { openExternalUrl } from '../lib/externalLinks'
import { readAutomaticInstall, writeAutomaticInstall } from '../lib/updater/preReleaseChoice'
import { releasePageUrl } from '../lib/updater/publishedReleases'

const NOTICE_MS = 15_000

/** Says once, after an automatic install went through, which version now runs, with a way to its notes. An install
 *  that did not leaves its version kept: it is not tried again, only offered. */
export function useAutomaticUpdateNotice(): void {
   const { t } = useLang()
   const { showToast } = useToast()
   const announce = useEffectEvent(() => {
      if (readAutomaticInstall() !== APP_VERSION) return
      writeAutomaticInstall(null)
      showToast(t.preReleaseUpdated.replace('{version}', APP_VERSION), {
         type:     'success',
         duration: NOTICE_MS,
         action:   { label: t.preReleaseWhatsNew, onClick: () => void openExternalUrl(releasePageUrl(APP_VERSION)) },
      })
   })
   useEffect(() => announce(), [])
}
