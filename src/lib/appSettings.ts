/*
 * The app-wide settings that are not about any one document: what opens at launch (the last Binder or the Binder
 * list) and with a Binder, the kind of the last document shown, the unit lengths show in, and whether the Typst page
 * shows its rulers and its guides, plus the three starting choices of the Settings page (the type and paper of a new
 * document, the Typst export files), each "last used" until one is picked, and the update version last dismissed.
 * Kept in localStorage like the panel choices (one key each, a missing or invalid value reads as the default), so
 * the native host and the boot can read them before App mounts. The band mode (Color or Mono) and the surface tone are stored with the app palette
 * (lib/palette); only their marks on the root live here.
 */

// -- Utils Imports --
import { readStoredChoice, writeStoredChoice, type StoredChoice } from './panelSettings'

// -- Type Imports --
import type { DocumentKind } from '../types'
import type { LengthUnit } from './lengthUnits'
import type { TypstExportFiles } from './typst/exportFilesChoice'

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

/** How the Binder lays out a folder's documents: cards with a preview, or one row each. */
export type BinderViewMode = 'cards' | 'list'

/** What a starting choice of the Settings page holds: whatever was picked last, or one fixed choice. */
export type OrLastUsed<Choice extends string> = 'last' | Choice

/** The papers a new Typst document can be told to start on (portrait). */
export type NewDocumentPaper = 'a4' | 'us-letter'

/** The band in the accent's deep shade, or Mono: the darkest neutral of the theme. */
export type BandMode = 'color' | 'mono'

/** The chrome's grays as they are (Neutral gray), or with fields, hover, hairlines and one surface step leaned to the
 *  accent (Accent tint). One choice for both themes; a palette input. */
export type SurfaceTone = 'neutral' | 'accent'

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

/** The Binder's cards or list, kept across launches (the sort and the filters are per session). */
export const BINDER_VIEW_CHOICE: StoredChoice<BinderViewMode> = {
   key:       'documinter-binder-view',
   fallback:  'cards',
   parse:     raw => raw === 'cards' || raw === 'list' ? raw : null,
   serialize: value => value,
}

/** The kind of the last document shown: the docks and the center keep its layout while no document is open. */
export const LAST_DOCUMENT_KIND_CHOICE: StoredChoice<DocumentKind> = {
   key:       'documinter-last-document-kind',
   fallback:  'documint',
   parse:     raw => raw === 'documint' || raw === 'typst' ? raw : null,
   serialize: value => value,
}

/** The unit every length shows in, in both kinds of document. Display only: no document changes with it. */
export const LENGTH_UNIT_CHOICE: StoredChoice<LengthUnit> = {
   key:       'documinter-length-unit',
   fallback:  'mm',
   parse:     raw => raw === 'mm' || raw === 'cm' || raw === 'in' || raw === 'pt' ? raw : null,
   serialize: value => value,
}

/** The rulers on the Typst page's edges: a view setting for the app, on by default. */
export const SHOW_RULERS_CHOICE: StoredChoice<boolean> = {
   key:       'documinter-show-rulers',
   fallback:  true,
   parse:     raw => raw === 'on' ? true : raw === 'off' ? false : null,
   serialize: value => (value ? 'on' : 'off'),
}

/** The guides of the Typst page's templates: a view setting for the app, on by default. */
export const SHOW_GUIDES_CHOICE: StoredChoice<boolean> = {
   key:       'documinter-show-guides',
   fallback:  true,
   parse:     raw => raw === 'on' ? true : raw === 'off' ? false : null,
   serialize: value => (value ? 'on' : 'off'),
}

/** The type the New document dialog opens on: the type made last, or Documint or Typst every time. The remembered
 *  type (lib/newDocumentDefaults) keeps being written either way. */
export const NEW_DOCUMENT_KIND_PREFERENCE_CHOICE: StoredChoice<OrLastUsed<DocumentKind>> = {
   key:       'documinter-new-document-kind-preference',
   fallback:  'last',
   parse:     raw => raw === 'last' || raw === 'documint' || raw === 'typst' ? raw : null,
   serialize: value => value,
}

/** The paper a Blank Typst document opens on: the paper of the last one made, or A4 or US Letter every time. */
export const NEW_DOCUMENT_PAPER_PREFERENCE_CHOICE: StoredChoice<OrLastUsed<NewDocumentPaper>> = {
   key:       'documinter-new-typst-paper-preference',
   fallback:  'last',
   parse:     raw => raw === 'last' || raw === 'a4' || raw === 'us-letter' ? raw : null,
   serialize: value => value,
}

/** What the Export dialog's Files choice starts on: the one picked last (a document filled from data starts on
 *  Folder the first time), or Single or Folder every time. */
export const TYPST_EXPORT_FILES_PREFERENCE_CHOICE: StoredChoice<OrLastUsed<TypstExportFiles>> = {
   key:       'documinter-typst-export-files-preference',
   fallback:  'last',
   parse:     raw => raw === 'last' || raw === 'single' || raw === 'folder' ? raw : null,
   serialize: value => value,
}

/** The update version the user chose Later on, or null. Its prompt stays quiet at startup; a newer version, or a
 *  manual check, prompts again. */
export const DISMISSED_UPDATE_CHOICE: StoredChoice<string | null> = {
   key:       'documinter-update-dismissed',
   fallback:  null,
   parse:     raw => typeof raw === 'string' && raw !== '' ? raw : null,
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

export function readDismissedUpdate(): string | null {
   return readStoredChoice(DISMISSED_UPDATE_CHOICE)
}

export function writeDismissedUpdate(version: string): void {
   writeStoredChoice(DISMISSED_UPDATE_CHOICE, version)
}

export function readLastDocumentKind(): DocumentKind {
   return readStoredChoice(LAST_DOCUMENT_KIND_CHOICE)
}

export function writeLastDocumentKind(value: DocumentKind): void {
   writeStoredChoice(LAST_DOCUMENT_KIND_CHOICE, value)
}

export function readLengthUnit(): LengthUnit {
   return readStoredChoice(LENGTH_UNIT_CHOICE)
}

export function writeLengthUnit(value: LengthUnit): void {
   writeStoredChoice(LENGTH_UNIT_CHOICE, value)
}

export function readShowRulers(): boolean {
   return readStoredChoice(SHOW_RULERS_CHOICE)
}

export function writeShowRulers(value: boolean): void {
   writeStoredChoice(SHOW_RULERS_CHOICE, value)
}

export function readShowGuides(): boolean {
   return readStoredChoice(SHOW_GUIDES_CHOICE)
}

export function writeShowGuides(value: boolean): void {
   writeStoredChoice(SHOW_GUIDES_CHOICE, value)
}

export function readNewDocumentKindPreference(): OrLastUsed<DocumentKind> {
   return readStoredChoice(NEW_DOCUMENT_KIND_PREFERENCE_CHOICE)
}

export function writeNewDocumentKindPreference(value: OrLastUsed<DocumentKind>): void {
   writeStoredChoice(NEW_DOCUMENT_KIND_PREFERENCE_CHOICE, value)
}

export function readNewDocumentPaperPreference(): OrLastUsed<NewDocumentPaper> {
   return readStoredChoice(NEW_DOCUMENT_PAPER_PREFERENCE_CHOICE)
}

export function writeNewDocumentPaperPreference(value: OrLastUsed<NewDocumentPaper>): void {
   writeStoredChoice(NEW_DOCUMENT_PAPER_PREFERENCE_CHOICE, value)
}

export function readTypstExportFilesPreference(): OrLastUsed<TypstExportFiles> {
   return readStoredChoice(TYPST_EXPORT_FILES_PREFERENCE_CHOICE)
}

export function writeTypstExportFilesPreference(value: OrLastUsed<TypstExportFiles>): void {
   writeStoredChoice(TYPST_EXPORT_FILES_PREFERENCE_CHOICE, value)
}

/** Puts the band mode on html[data-band], where the Mono roles in index.css read it. Color clears the attribute. */
export function applyBandMode(value: BandMode, root: HTMLElement = document.documentElement): void {
   if (value === 'mono') root.dataset.band = 'mono'
   else delete root.dataset.band
}

/** Puts the surface tone on html[data-tone], where the Accent tint rules in index.css read it. Neutral clears the
 *  attribute. */
export function applySurfaceTone(value: SurfaceTone, root: HTMLElement = document.documentElement): void {
   if (value === 'accent') root.dataset.tone = 'accent'
   else delete root.dataset.tone
}
