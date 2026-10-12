/*
 * The app-wide settings that are not about any one document: what opens at launch (the last Binder or the Binder
 * list) and with a Binder, the kind of the last document shown, and whether the band (the title bar, the tab
 * strip, every window header) takes its color or stays neutral. Kept in localStorage like the panel choices (one key each, a missing or invalid value reads as
 * the default), so the native host and the boot can read them before App mounts.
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

/** What the app opens on at launch: the last Binder, or the Binder list. A launched `.mint` opens its own Binder
 *  either way. */
export type BinderLaunch = 'last' | 'list'

export const BINDER_LAUNCH_OPTIONS: readonly BinderLaunch[] = ['last', 'list']

/** The band in the accent's deep shade, or Mono: the darkest neutral of the theme. */
export type BandMode = 'color' | 'mono'

export const BAND_MODE_OPTIONS: readonly BandMode[] = ['color', 'mono']

// ###########
// # CHOICES #
// ###########

export const LAUNCH_TABS_CHOICE: StoredChoice<LaunchTabs> = {
   key:       'documinter-launch-tabs',
   fallback:  'restore',
   parse:     raw => (LAUNCH_TABS_OPTIONS as readonly unknown[]).includes(raw) ? raw as LaunchTabs : null,
   serialize: value => value,
}

export const BINDER_LAUNCH_CHOICE: StoredChoice<BinderLaunch> = {
   key:       'documinter-binder-launch',
   fallback:  'last',
   parse:     raw => (BINDER_LAUNCH_OPTIONS as readonly unknown[]).includes(raw) ? raw as BinderLaunch : null,
   serialize: value => value,
}

export const BAND_MODE_CHOICE: StoredChoice<BandMode> = {
   key:       'documinter-band-mode',
   fallback:  'color',
   parse:     raw => (BAND_MODE_OPTIONS as readonly unknown[]).includes(raw) ? raw as BandMode : null,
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

export function readBinderLaunch(): BinderLaunch {
   return readStoredChoice(BINDER_LAUNCH_CHOICE)
}

export function writeBinderLaunch(value: BinderLaunch): void {
   writeStoredChoice(BINDER_LAUNCH_CHOICE, value)
}

export function readLastDocumentKind(): DocumentKind {
   return readStoredChoice(LAST_DOCUMENT_KIND_CHOICE)
}

export function writeLastDocumentKind(value: DocumentKind): void {
   writeStoredChoice(LAST_DOCUMENT_KIND_CHOICE, value)
}

export function readBandMode(): BandMode {
   return readStoredChoice(BAND_MODE_CHOICE)
}

export function writeBandMode(value: BandMode): void {
   writeStoredChoice(BAND_MODE_CHOICE, value)
}

/** Puts the band mode on html[data-band], where the Mono roles in index.css read it. Color clears the attribute. */
export function applyBandMode(value: BandMode, root: HTMLElement = document.documentElement): void {
   if (value === 'mono') root.dataset.band = 'mono'
   else delete root.dataset.band
}
