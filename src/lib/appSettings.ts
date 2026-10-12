/*
 * The app-wide settings that are not about any one document: what opens with a Binder, and the kind of the last
 * document shown. Kept in localStorage like the panel choices (one key each, a missing or invalid value reads as
 * the default), so the native host can read them before App mounts.
 */

// -- Utils Imports --
import { readStoredChoice, writeStoredChoice, type StoredChoice } from './panelSettings'

// -- Type Imports --
import type { DocumentKind } from '../types'

// #########
// # TYPES #
// #########

/** What a Binder opens with, at launch and on a switch: its own tabs, nothing, or one new document. */
export type LaunchTabs = 'restore' | 'none' | 'new'

export const LAUNCH_TABS_OPTIONS: readonly LaunchTabs[] = ['restore', 'none', 'new']

// ###########
// # CHOICES #
// ###########

export const LAUNCH_TABS_CHOICE: StoredChoice<LaunchTabs> = {
   key:       'documinter-launch-tabs',
   fallback:  'restore',
   parse:     raw => (LAUNCH_TABS_OPTIONS as readonly unknown[]).includes(raw) ? raw as LaunchTabs : null,
   serialize: value => value,
}

/** The kind of the last document shown: the docks and the center keep its layout while no document is open. */
export const LAST_DOCUMENT_KIND_CHOICE: StoredChoice<DocumentKind> = {
   key:       'documinter-last-document-kind',
   fallback:  'documint',
   parse:     raw => raw === 'documint' || raw === 'typst' ? raw : null,
   serialize: value => value,
}

// ###########
// # STORAGE #
// ###########

export function readLaunchTabs(): LaunchTabs {
   return readStoredChoice(LAUNCH_TABS_CHOICE)
}

export function writeLaunchTabs(value: LaunchTabs): void {
   writeStoredChoice(LAUNCH_TABS_CHOICE, value)
}

export function readLastDocumentKind(): DocumentKind {
   return readStoredChoice(LAST_DOCUMENT_KIND_CHOICE)
}

export function writeLastDocumentKind(value: DocumentKind): void {
   writeStoredChoice(LAST_DOCUMENT_KIND_CHOICE, value)
}
