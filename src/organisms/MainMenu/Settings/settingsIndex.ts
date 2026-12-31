/*
 * What the Settings search knows about: one entry for every row the page draws, with the words it is found by. The
 * search is a pure function over this index, in both languages at once (a French word finds the row while the
 * interface is English) and blind to accents and letter case. A test holds the index and the page to each other, so
 * a row added to a category cannot be left out of the search.
 */

// -- Utils Imports --
import { foldForSearch } from '../../../lib/foldForSearch'
import { translations, type T } from '../../../lib/i18n'
import { SHORTCUTS, type ShortcutId } from '../../../lib/shortcuts/shortcutRegistry'
import { shortcutSearchText } from '../../../lib/shortcuts/shortcutText'

export { foldForSearch }

// #########
// # TYPES #
// #########

export type SettingsCategoryId = 'general' | 'appearance' | 'editing' | 'shortcuts' | 'newExport' | 'launch' | 'binders'

export type SettingsRowId =
   | 'language' | 'units' | 'updates' | 'preReleases'
   | 'appTheme' | 'colorsPresets' | 'colorsAccent' | 'colorsBandMode' | 'colorsTint' | 'colorsStrength' | 'colorsAccentTint' | 'colorsContrast'
   | 'colorsPreview' | 'colorsShare' | 'colorsReset'
   | 'rulers' | 'guides' | 'highlightDataFields'
   | `shortcut:${ShortcutId}`
   | 'newDocumentKind' | 'newDocumentPaper' | 'typstExportFiles'
   | 'binderLaunch' | 'launchTabs'
   | 'binders'

export interface SettingsCategory {
   id:        SettingsCategoryId
   labelKey:  keyof T
   /** Only in the desktop app, where there are Binders to manage and a launch to set. */
   nativeOnly?: true
}

export interface SettingsIndexEntry {
   id:        SettingsRowId
   category:  SettingsCategoryId
   /** The row's label: what the page shows and what a match marks. */
   labelKey:  keyof T
   /** More words the row is found by, in English and French. */
   keywords:  readonly string[]
   nativeOnly?: true
}

export interface SettingsMatch {
   entry: SettingsIndexEntry
   score: number
}

// #############
// # CONSTANTS #
// #############

export const SETTINGS_CATEGORIES: readonly SettingsCategory[] = [
   { id: 'general',    labelKey: 'catGeneral' },
   { id: 'appearance', labelKey: 'catAppearance' },
   { id: 'editing',    labelKey: 'catEditing' },
   { id: 'shortcuts',  labelKey: 'catShortcuts' },
   { id: 'newExport',  labelKey: 'catNewExport' },
   { id: 'launch',     labelKey: 'catLaunch' },
   { id: 'binders',    labelKey: 'catBinders', nativeOnly: true },
]

// One entry per registered shortcut, found by its action, where it applies and its keys in both languages.
const SHORTCUT_ENTRIES: readonly SettingsIndexEntry[] = SHORTCUTS.map(definition => ({
   id:         `shortcut:${definition.id}` as const,
   category:   'shortcuts',
   labelKey:   definition.actionKey,
   keywords:   [shortcutSearchText(definition)],
   nativeOnly: definition.nativeOnly,
}))

export const SETTINGS_INDEX: readonly SettingsIndexEntry[] = [
   { id: 'language', category: 'general', labelKey: 'language', keywords: ['English', 'Français', 'French', 'anglais', 'langue', 'idioma'] },
   { id: 'units',    category: 'general', labelKey: 'typstUnits', keywords: ['mm', 'cm', 'in', 'pt', 'millimetres', 'millimètres', 'centimetres', 'inches', 'pouces', 'points', 'length', 'longueur', 'measure', 'mesure'] },
   { id: 'updates', category: 'general', labelKey: 'updateSettingsLabel', keywords: ['update', 'upgrade', 'version', 'check', 'new version', 'release', 'mise à jour', 'mettre à jour', 'rechercher', 'nouvelle version', 'Documinter'], nativeOnly: true },
   { id: 'preReleases', category: 'general', labelKey: 'preReleaseLabel', keywords: ['prerelease', 'release candidate', 'rc', 'beta', 'bêta', 'test', 'tester', 'update', 'mise à jour', 'version', 'automatic', 'automatique', 'install', 'installer'], nativeOnly: true },

   { id: 'appTheme',       category: 'appearance', labelKey: 'appLabel', keywords: ['light', 'dark', 'theme', 'mode', 'clair', 'sombre', 'thème', 'night', 'nuit'] },
   { id: 'colorsPresets',  category: 'appearance', labelKey: 'palettePresets', keywords: ['App colors', 'Couleurs de l\'application', 'palette', 'Mint', 'Sage', 'Graphite', 'Rose', 'Forest', 'High contrast', 'menthe', 'forêt', 'contraste élevé'] },
   { id: 'colorsAccent',   category: 'appearance', labelKey: 'paletteCustom', keywords: ['App colors', 'accent', 'color', 'couleur', 'hex', 'dark accent', 'accent sombre', 'swatch', 'nuancier'] },
   { id: 'colorsBandMode', category: 'appearance', labelKey: 'paletteBandMode', keywords: ['App colors', 'Mono', 'Color', 'Couleur', 'band', 'bandeau', 'title bar', 'window'] },
   { id: 'colorsTint',     category: 'appearance', labelKey: 'paletteTint', keywords: ['App colors', 'hue', 'teinte', 'gray', 'gris', 'neutral', 'neutre'] },
   { id: 'colorsStrength', category: 'appearance', labelKey: 'paletteStrength', keywords: ['App colors', 'force', 'intensity', 'intensité', 'tint', 'teinte'] },
   { id: 'colorsAccentTint', category: 'appearance', labelKey: 'paletteAccentTint', keywords: ['App colors', 'Couleurs de l\'application', 'tone', 'tonalité', 'interface', 'tint', 'teinte', 'accent', 'neutral', 'neutre', 'gray', 'gris', 'fields', 'champs', 'borders', 'bordures', 'panels', 'panneaux', 'bars', 'barres', 'surface', 'light', 'dark', 'clair', 'sombre'] },
   { id: 'colorsContrast', category: 'appearance', labelKey: 'paletteContrast', keywords: ['App colors', 'soft', 'high', 'doux', 'élevé', 'legibility', 'lisibilité', 'accessibility', 'accessibilité'] },
   { id: 'colorsPreview',  category: 'appearance', labelKey: 'palettePreview', keywords: ['App colors', 'both themes', 'AA', 'legible', 'lisible', 'solver', 'aperçu', 'preview'] },
   { id: 'colorsShare',    category: 'appearance', labelKey: 'paletteShare', keywords: ['App colors', 'copy', 'paste', 'code', 'copier', 'coller', 'dmp1', 'palette string'] },
   { id: 'colorsReset',    category: 'appearance', labelKey: 'paletteReset', keywords: ['App colors', 'default', 'reset', 'défaut', 'réinitialiser', 'restore', 'Mint'] },

   { id: 'rulers',              category: 'editing', labelKey: 'typstViewRulers', keywords: ['page', 'ruler', 'règle', 'Typst', 'Ctrl+R', 'view', 'vue', 'affichage'] },
   { id: 'guides',              category: 'editing', labelKey: 'typstViewGuides', keywords: ['page', 'guide', 'repère', 'Typst', 'view', 'vue', 'affichage'] },
   { id: 'highlightDataFields', category: 'editing', labelKey: 'viewHighlightDataFields', keywords: ['data', 'données', 'underline', 'souligner', 'Typst', 'field', 'champ', 'view', 'vue', 'affichage'] },

   ...SHORTCUT_ENTRIES,

   { id: 'newDocumentKind',  category: 'newExport', labelKey: 'newDocType', keywords: ['Documint', 'Typst', 'last used', 'dernier utilisé', 'default', 'défaut', 'New document', 'Nouveau document', 'Ctrl+N'] },
   { id: 'newDocumentPaper', category: 'newExport', labelKey: 'newDocPaper', keywords: ['A4', 'Letter', 'US Letter', 'page', 'format', 'size', 'taille', 'last used', 'dernier utilisé', 'default', 'défaut'] },
   { id: 'typstExportFiles', category: 'newExport', labelKey: 'settingsExportTypstFiles', keywords: ['Single', 'Folder', 'zip', '.typ', 'dossier', 'fichier', 'file', 'Export', 'Exporter', 'last used', 'dernier utilisé', 'default', 'défaut'] },

   { id: 'binderLaunch', category: 'launch', labelKey: 'launchBinder', keywords: ['start', 'startup', 'open', 'démarrage', 'ouverture', 'last Binder', 'dernier Classeur', 'Binder list', 'liste'], nativeOnly: true },
   { id: 'launchTabs',   category: 'launch', labelKey: 'launchTabs', keywords: ['start', 'startup', 'restore', 'restaurer', 'démarrage', 'documents', 'None', 'Aucun', 'New document', 'Nouveau document'] },

   { id: 'binders', category: 'binders', labelKey: 'catBinders', keywords: ['Binder', 'Classeur', 'Rename', 'Renommer', 'Remove', 'Retirer', 'Delete', 'Supprimer', 'folder', 'dossier', 'switch', 'changer', 'open', 'ouvrir', 'new', 'nouveau'], nativeOnly: true },
]

// ###########
// # HELPERS #
// ###########


/** Where `query` sits in `text`, accents and letter case ignored, or null. */
export function settingsMatchRange(text: string, query: string): { start: number; end: number } | null {
   const needle = foldForSearch(query.trim())
   if (needle === '') return null
   const folded = foldForSearch(text)
   if (folded.length !== text.length) return null
   const start = folded.indexOf(needle)
   return start === -1 ? null : { start, end: start + needle.length }
}

const SCORE_LABEL_WORD = 4
const SCORE_LABEL = 3
const SCORE_KEYWORD = 2
const SCORE_CATEGORY = 1

function startsWord(folded: string, token: string): boolean {
   return folded.startsWith(token) || folded.includes(` ${token}`)
}

/** What a row is found by, folded for the search. */
interface FoldedEntry {
   labels:         readonly string[]
   keywords:       readonly string[]
   categoryLabels: readonly string[]
}

const foldedEntries = new Map<SettingsIndexEntry, FoldedEntry>()

/** The folded texts of a row, worked out once: folding every row again at each letter typed is most of a search. */
function foldedEntry(entry: SettingsIndexEntry): FoldedEntry {
   const known = foldedEntries.get(entry)
   if (known !== undefined) return known
   const inBoth = (key: SettingsIndexEntry['labelKey']): string[] => [translations.en[key], translations.fr[key]].map(foldForSearch)
   const category = SETTINGS_CATEGORIES.find(candidate => candidate.id === entry.category)
   const folded: FoldedEntry = {
      labels:         inBoth(entry.labelKey),
      keywords:       entry.keywords.map(foldForSearch),
      categoryLabels: category === undefined ? [] : inBoth(category.labelKey),
   }
   foldedEntries.set(entry, folded)
   return folded
}

function tokenScore(entry: SettingsIndexEntry, token: string): number {
   const { labels, keywords, categoryLabels } = foldedEntry(entry)
   if (labels.some(label => startsWord(label, token))) return SCORE_LABEL_WORD
   if (labels.some(label => label.includes(token))) return SCORE_LABEL
   if (keywords.some(keyword => keyword.includes(token))) return SCORE_KEYWORD
   if (categoryLabels.some(label => label.includes(token))) return SCORE_CATEGORY
   return 0
}

// ##########
// # SEARCH #
// ##########

/**
 * The rows that match `query`, best first (a ranking tie keeps the page's order). Every word of the query has to
 * be found: in the label (a word start ranks above the middle of a word), then in the extra keywords, then in the
 * category's name. A row's score is the weakest of its words. A blank query matches nothing. Rows only the desktop
 * app has are left out elsewhere.
 */
export function searchSettings(query: string, options: { native: boolean }): SettingsMatch[] {
   const tokens = foldForSearch(query.trim()).split(/\s+/).filter(token => token !== '')
   if (tokens.length === 0) return []
   const matches: SettingsMatch[] = []
   for (const entry of SETTINGS_INDEX) {
      if (entry.nativeOnly === true && !options.native) continue
      const score = Math.min(...tokens.map(token => tokenScore(entry, token)))
      if (score > 0) matches.push({ entry, score })
   }
   return matches
      .map((match, position) => ({ match, position }))
      .sort((first, second) => second.match.score - first.match.score || first.position - second.position)
      .map(({ match }) => match)
}

/** How many matches each category holds. */
export function hitsByCategory(matches: readonly SettingsMatch[]): Record<SettingsCategoryId, number> {
   const hits: Record<SettingsCategoryId, number> = { general: 0, appearance: 0, editing: 0, shortcuts: 0, newExport: 0, launch: 0, binders: 0 }
   for (const match of matches) hits[match.entry.category] += 1
   return hits
}
