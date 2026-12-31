/*
 * Whether pre-releases are offered: never, as an offer, or installed at launch. Without a choice, a pre-release
 * offers the next ones (whoever runs it is testing) and a finished version offers none. The version an automatic
 * install was started for is kept until the next launch, which tells from it whether the install went through.
 */

// -- Utils Imports --
import { APP_VERSION } from '../appVersion'
import { readStoredChoice, writeStoredChoice, type StoredChoice } from '../panelSettings'
import { isPreRelease } from './releaseVersion'

// #############
// # CONSTANTS #
// #############

export const PRE_RELEASE_MODES = ['off', 'tell', 'auto'] as const

export type PreReleaseMode = typeof PRE_RELEASE_MODES[number]

const MODE_CHOICE: StoredChoice<PreReleaseMode | null> = {
   key:       'documinter-pre-releases',
   fallback:  null,
   parse:     raw => PRE_RELEASE_MODES.find(mode => mode === raw) ?? null,
   serialize: value => value,
}

const AUTOMATIC_INSTALL_CHOICE: StoredChoice<string | null> = {
   key:       'documinter-automatic-install',
   fallback:  null,
   parse:     raw => typeof raw === 'string' && raw !== '' ? raw : null,
   serialize: value => value,
}

// ##############
// # PUBLIC API #
// ##############

export function readPreReleaseMode(runningVersion: string = APP_VERSION): PreReleaseMode {
   return readStoredChoice(MODE_CHOICE) ?? (isPreRelease(runningVersion) ? 'tell' : 'off')
}

export function writePreReleaseMode(mode: PreReleaseMode): void {
   writeStoredChoice(MODE_CHOICE, mode)
}

/** The version the last automatic install was started for, null when there is none. */
export function readAutomaticInstall(): string | null {
   return readStoredChoice(AUTOMATIC_INSTALL_CHOICE)
}

export function writeAutomaticInstall(version: string | null): void {
   writeStoredChoice(AUTOMATIC_INSTALL_CHOICE, version)
}
