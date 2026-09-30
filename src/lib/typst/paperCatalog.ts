/*
 * The papers a Typst page template can print on: every surface that names, draws, sizes or emits a paper reads it
 * here. Sizes are millimetres in the paper's usual orientation (sheets upright; slides, envelopes and cards on
 * their side). `typstName` is the Typst 0.15 paper name; a paper Typst does not know (DL) is emitted as a width
 * and a height, like a custom paper. `typstTurned` marks a paper Typst draws the other way round from its usual
 * orientation (C5 is upright in Typst), so the emitter knows when the page is flipped.
 */

// -- Type Imports --
import type { Lang, T } from '../i18n'
import type { NamedPaper, PaperSize } from './model/types'

// #########
// # TYPES #
// #########

export type PaperGroup = 'iso' | 'us' | 'presentation' | 'envelopes'

export type Orientation = 'portrait' | 'landscape'

/** A width and a height in millimetres. */
export interface PaperDimensions {
   width:  number
   height: number
}

export interface PaperEntry extends PaperDimensions {
   id:           NamedPaper
   group:        PaperGroup
   typstName:    string | null
   typstTurned?: true
   /** The format's name, the same in every language: the group already says US, Presentation or Envelopes. */
   name:         string
   /** A description rather than a format name, which reads in the interface language instead. */
   localizedName?: keyof T
}

/** What a card of the paper grid stands for: a catalog paper, or a size of one's own. */
export type PaperChoiceId = NamedPaper | 'custom'

/** A page's paper and shape, as a page template stores them. */
export interface PageShape {
   paper:     PaperSize
   landscape: boolean
}

// #############
// # CONSTANTS #
// #############

export const CUSTOM_PAPER_MIN_MM = 20
// The PDF page limit is 5080 mm.
export const CUSTOM_PAPER_MAX_MM = 5000

export const PAPER_CATALOG: Readonly<Record<NamedPaper, PaperEntry>> = {
   'a3':                { id: 'a3',                group: 'iso',          typstName: 'a3',                width: 297,    height: 420,      name: 'A3' },
   'a4':                { id: 'a4',                group: 'iso',          typstName: 'a4',                width: 210,    height: 297,      name: 'A4' },
   'a5':                { id: 'a5',                group: 'iso',          typstName: 'a5',                width: 148,    height: 210,      name: 'A5' },
   'a6':                { id: 'a6',                group: 'iso',          typstName: 'a6',                width: 105,    height: 148,      name: 'A6' },
   'iso-b5':            { id: 'iso-b5',            group: 'iso',          typstName: 'iso-b5',            width: 176,    height: 250,      name: 'B5' },
   'us-letter':         { id: 'us-letter',         group: 'us',           typstName: 'us-letter',         width: 215.9,  height: 279.4,    name: 'Letter' },
   'us-legal':          { id: 'us-legal',          group: 'us',           typstName: 'us-legal',          width: 215.9,  height: 355.6,    name: 'Legal' },
   'us-tabloid':        { id: 'us-tabloid',        group: 'us',           typstName: 'us-tabloid',        width: 279.4,  height: 431.8,    name: 'Tabloid' },
   'us-executive':      { id: 'us-executive',      group: 'us',           typstName: 'us-executive',      width: 184.15, height: 266.7,    name: 'Executive' },
   'presentation-16-9': { id: 'presentation-16-9', group: 'presentation', typstName: 'presentation-16-9', width: 297,    height: 167.0625, name: '16:9' },
   'presentation-4-3':  { id: 'presentation-4-3',  group: 'presentation', typstName: 'presentation-4-3',  width: 280,    height: 210,      name: '4:3' },
   'dl':                { id: 'dl',                group: 'envelopes',    typstName: null,                width: 220,    height: 110,      name: 'DL' },
   'iso-c5':            { id: 'iso-c5',            group: 'envelopes',    typstName: 'iso-c5',            width: 229,    height: 162,      name: 'C5', typstTurned: true },
   'eu-business-card':  { id: 'eu-business-card',  group: 'envelopes',    typstName: 'eu-business-card',  width: 85,     height: 55,       name: 'Business card', localizedName: 'typstPaperBusinessCard' },
}

export const NAMED_PAPERS: readonly NamedPaper[] = Object.keys(PAPER_CATALOG) as NamedPaper[]

export const PAPER_GROUP_LABELS: Readonly<Record<PaperGroup, keyof T>> = {
   iso:          'typstPaperGroupIso',
   us:           'typstPaperGroupUs',
   presentation: 'typstPaperGroupPresentation',
   envelopes:    'typstPaperGroupEnvelopes',
}

// ###########
// # HELPERS #
// ###########

export function isNamedPaper(value: unknown): value is NamedPaper {
   return typeof value === 'string' && Object.hasOwn(PAPER_CATALOG, value)
}

export function isCustomPaper(paper: PaperSize): paper is Exclude<PaperSize, NamedPaper> {
   return typeof paper !== 'string'
}

/** Whether a custom paper's side is inside the range the fields take. */
export function isCustomSide(millimetres: number): boolean {
   return Number.isFinite(millimetres) && millimetres >= CUSTOM_PAPER_MIN_MM && millimetres <= CUSTOM_PAPER_MAX_MM
}

export function shapeOf(size: PaperDimensions): Orientation {
   return size.width > size.height ? 'landscape' : 'portrait'
}

/** A catalog paper's size turned to `orientation`. */
export function orientedPaperSize(id: NamedPaper, orientation: Orientation): PaperDimensions {
   const { width, height } = PAPER_CATALOG[id]
   return shapeOf({ width, height }) === orientation ? { width, height } : { width: height, height: width }
}

/** The size a page prints at, in millimetres: a custom paper as it is, a catalog paper turned to the page's shape. */
export function pageSizeMm(page: PageShape): PaperDimensions {
   if (isCustomPaper(page.paper)) return { width: page.paper.width, height: page.paper.height }
   return orientedPaperSize(page.paper, page.landscape ? 'landscape' : 'portrait')
}

/** The shape a page has: a custom paper's own, else the stored orientation. */
export function pageOrientation(page: PageShape): Orientation {
   if (isCustomPaper(page.paper)) return shapeOf(page.paper)
   return page.landscape ? 'landscape' : 'portrait'
}

export function paperChoiceIdOf(paper: PaperSize): PaperChoiceId {
   return isCustomPaper(paper) ? 'custom' : paper
}

// ##########
// # WORDS  #
// ##########

/** Millimetres to the tenth, with the language's decimal separator ("215,9" in French). */
export function formatMillimetres(value: number, lang: Lang): string {
   const text = String(Math.round(value * 10) / 10)
   return lang === 'fr' ? text.replace('.', ',') : text
}

/** "210 x 297 mm". */
export function paperSizeText(size: PaperDimensions, lang: Lang): string {
   return `${formatMillimetres(size.width, lang)} x ${formatMillimetres(size.height, lang)} mm`
}

/** A choice's name: the catalog paper's, or Custom. */
export function paperChoiceName(id: PaperChoiceId, t: T): string {
   if (id === 'custom') return t.typstPaperCustom
   const entry = PAPER_CATALOG[id]
   return entry.localizedName === undefined ? entry.name : t[entry.localizedName]
}
