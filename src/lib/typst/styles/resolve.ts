/*
 * What a document's styles print: each field's value and where it comes from. The emitter
 * writes from it, so a control reading it shows what the page prints. A field no style sets follows the base look,
 * relative to Body's size: a heading keeps its space when only its own size is set.
 *
 * The base numbers are the page's own: stock Typst's heading and quote spacing (em of the heading's size, multiplied
 * out here), and for the Documint look the factors its heading rules (emitStyles.ts) multiply them by.
 */

// -- Utils Imports --
import { BODY_TEXT_SIZE_PT, resolveColors, type DocumintColors } from '../documintStyle'
import { captionTextOf } from '../captionEmit'
import { customStyleOf } from '../model/customStyles'
import { FONT_FACES, lineSpacingMultiple, nearestWeight, type StyleFont, type StyleWeight } from './fontFaces'

// -- Type Imports --
import type { HeadingLook, HeadingStyleId, LeafAlign, LeafBlock, LeafType, NamedStyleId, StyleColor, TextLook, TitleNode, TypstDocument, TypstStyles } from '../model/types'

// #########
// # TYPES #
// #########

/** 'set' = the style sets the field; 'body' = it follows Body; 'default' = the base look's own. */
export type StyleSource = 'set' | 'body' | 'default'

export interface ResolvedField<Value> {
   value:  Value
   source: StyleSource
}

export interface ResolvedBody {
   font:               ResolvedField<StyleFont>
   sizePt:             ResolvedField<number>
   color:              ResolvedField<StyleColor>
   lineSpacing:        ResolvedField<number>
   paragraphSpacingPt: ResolvedField<number>
   justify:            ResolvedField<boolean>
   hyphenate:          ResolvedField<boolean>
}

export interface ResolvedLook {
   font:         ResolvedField<StyleFont>
   sizePt:       ResolvedField<number>
   weight:       ResolvedField<StyleWeight>
   italic:       ResolvedField<boolean>
   color:        ResolvedField<StyleColor>
   spaceAbovePt: ResolvedField<number>
   spaceBelowPt: ResolvedField<number>
   lineBelow:    ResolvedField<boolean>
   sideBar:      ResolvedField<boolean>
   capitals:     ResolvedField<boolean>
}

/** A custom style among the styles, its id after the prefix. */
export type CustomCardId = `custom:${string}`

export type StyleCardId = 'body' | NamedStyleId | CustomCardId

/** What a text block or a title prints with where it sets nothing of its own, and where that comes from: a value
 *  whose source is 'default' beside a style is the style's. */
export interface ResolvedBlock {
   styleId:      StyleCardId
   color:        ResolvedField<StyleColor>
   align:        ResolvedField<LeafAlign>
   spaceAbovePt: ResolvedField<number>
   spaceBelowPt: ResolvedField<number>
   keepWithNext: ResolvedField<boolean>
   keepTogether: ResolvedField<boolean>
}

/** The fields of a leaf or a title its own look is read from. */
export type OwnLook = Pick<TitleNode, 'color' | 'align' | 'spaceAbovePt' | 'spaceBelowPt' | 'keepWithNext' | 'keepTogether'> & Pick<LeafBlock, 'styleId' | 'caption'>

/** A named style's look in one base: lengths in em of Body's size, an absent field following Body. */
interface BaseLook {
   size:       number
   weight?:    StyleWeight
   italic?:    boolean
   color?:     StyleColor
   /** Either absent = the space between paragraphs. */
   above?:     number
   below?:     number
   lineBelow?: boolean
   sideBar?:   boolean
   capitals?:  boolean
}

// #############
// # BASE LOOK #
// #############

const CUSTOM_PREFIX = 'custom:'

/** The gap Typst leaves between paragraphs when a document sets none, in em. */
const PARAGRAPH_SPACING_EM = 1.2

/** The heading style of each leaf type that is a heading. */
const HEADING_STYLE_OF: Readonly<Record<string, HeadingStyleId>> = { h2: 'h1', h3: 'h2', h4: 'h3' }

/** A custom style's: nothing of its own, all of it Body's. */
const PARAGRAPH_LOOK: BaseLook = { size: 1 }

const PLAIN_LOOKS: Record<Exclude<NamedStyleId, 'caption'>, BaseLook> = {
   title: { size: 1.6, weight: 'bold', below: 0.8 },
   h1:    { size: 1.4, weight: 'bold', above: 1.8, below: 0.75 },
   h2:    { size: 1.2, weight: 'bold', above: 1.44, below: 0.75 },
   h3:    { size: 1, weight: 'bold', above: 1.44, below: 0.75 },
   quote: { size: 1, italic: true, above: 2.4, below: 1.8 },
}

/** In both bases: the gap is stock Typst's. */
function captionLook(colors: DocumintColors): BaseLook {
   return { size: 0.85, color: colors.textMuted, above: 0.65 }
}

function documintLooks(colors: DocumintColors): Record<Exclude<NamedStyleId, 'caption'>, BaseLook> {
   return {
      title: { size: 1.9, weight: 'bold', color: colors.heading, below: 0.6 },
      h1:    { size: 1.68, weight: 'semibold', color: colors.heading, above: 2.24, below: 1.4, lineBelow: true, sideBar: true },
      h2:    { size: 1.14, weight: 'semibold', color: colors.heading, above: 2.1, below: 0.72 },
      h3:    { size: 0.72, weight: 'semibold', color: colors.textMuted, above: 1.25, below: 0.4, capitals: true },
      quote: PLAIN_LOOKS.quote,
   }
}

// ###########
// # HELPERS #
// ###########

function rounded(points: number): number {
   return Math.round(points * 1000) / 1000
}

/** A look over its base in a document. */
function resolvedLook(look: HeadingLook, base: BaseLook, body: ResolvedBody): ResolvedLook {
   const size = body.sizePt.value
   const font = field(look.font, body.font.value, 'body')
   const weight = field(look.weight, base.weight ?? 'regular', base.weight === undefined ? 'body' : 'default')
   const italic = field(look.italic, base.italic === true, base.italic === undefined ? 'body' : 'default')
   const space = (em: number | undefined): number => (em === undefined ? body.paragraphSpacingPt.value : rounded(em * size))
   return {
      font,
      sizePt:       field(look.sizePt, rounded(base.size * size), 'body'),
      weight:       { ...weight, value: nearestWeight(font.value, weight.value) },
      italic:       { ...italic, value: italic.value && FONT_FACES[font.value].hasItalic },
      color:        field(look.color, base.color ?? body.color.value, base.color === undefined ? 'body' : 'default'),
      spaceAbovePt: field(look.spaceAbovePt, space(base.above), 'body'),
      spaceBelowPt: field(look.spaceBelowPt, space(base.below), 'body'),
      lineBelow:    field(look.lineBelow, base.lineBelow === true, 'default'),
      sideBar:      field<boolean>(look.sideBar, base.sideBar === true, 'default'),
      capitals:     field<boolean>(look.capitals, base.capitals === true, 'default'),
   }
}

function field<Value>(own: Value | undefined, inherited: Value, source: StyleSource): ResolvedField<Value> {
   return own === undefined ? { value: inherited, source } : { value: own, source: 'set' }
}

// ##############
// # PUBLIC API #
// ##############

export function resolvedBody({ styles }: Pick<TypstDocument, 'styles'>, colors: DocumintColors = resolveColors('light')): ResolvedBody {
   const text = styles.text ?? {}
   const font = field<StyleFont>(text.font, 'sans', 'default')
   const sizePt = field(text.sizePt, BODY_TEXT_SIZE_PT, 'default')
   const justify = field(text.justify, false, 'default')
   return {
      font,
      sizePt,
      color:              field(text.color, colors.text, 'default'),
      lineSpacing:        field(text.lineSpacing, lineSpacingMultiple(font.value), 'default'),
      paragraphSpacingPt: field(text.paragraphSpacingPt, rounded(PARAGRAPH_SPACING_EM * sizePt.value), 'default'),
      justify,
      hyphenate:          field(text.hyphenate, justify.value, 'default'),
   }
}

/** A named style as it prints: a weight or an italic its face lacks is the nearest one it has. */
export function resolvedStyle({ styles }: Pick<TypstDocument, 'styles'>, styleId: NamedStyleId, colors: DocumintColors = resolveColors('light')): ResolvedLook {
   const body = resolvedBody({ styles }, colors)
   const base = styleId === 'caption' ? captionLook(colors) : (styles.base === 'documint' ? documintLooks(colors) : PLAIN_LOOKS)[styleId]
   return resolvedLook(styles.named?.[styleId] ?? {}, base, body)
}

/** A custom style's look as it prints, over Body. */
export function resolvedCustomLook({ styles }: Pick<TypstDocument, 'styles'>, look: TextLook, colors: DocumintColors = resolveColors('light')): ResolvedLook {
   return resolvedLook(look, PARAGRAPH_LOOK, resolvedBody({ styles }, colors))
}

export function isCustomCard(cardId: StyleCardId | 'accent'): cardId is CustomCardId {
   return cardId.startsWith(CUSTOM_PREFIX)
}

export function customStyleIdOf(cardId: CustomCardId): string {
   return cardId.slice(CUSTOM_PREFIX.length)
}

export function customCardId(styleId: string): CustomCardId {
   return `${CUSTOM_PREFIX}${styleId}`
}

/** The style a leaf or a title takes its look from. */
function styleIdOf(type: LeafType | 'title' | 'contents'): 'body' | NamedStyleId {
   if (type === 'title' || type === 'quote') return type
   return HEADING_STYLE_OF[type] ?? 'body'
}

/** The space a block written around a leaf to keep it on a page has to repeat, or the block's own default spacing
 *  replaces it: a heading's and a quote's resolved space, else what the paragraph's style (`custom`) sets, or the
 *  space between paragraphs where Body sets it. */
export function keptSpaceOf(styles: TypstStyles | undefined, type: LeafType | 'title', custom?: TextLook): Pick<HeadingLook, 'spaceAbovePt' | 'spaceBelowPt'> {
   const styleId = styleIdOf(type)
   if (styleId !== 'body') {
      const look = resolvedStyle({ styles: styles ?? { base: 'plain' } }, styleId)
      return { spaceAbovePt: look.spaceAbovePt.value, spaceBelowPt: look.spaceBelowPt.value }
   }
   const spacing = styles?.text?.paragraphSpacingPt
   return { spaceAbovePt: custom?.spaceAbovePt ?? spacing, spaceBelowPt: custom?.spaceBelowPt ?? spacing }
}

/** A text block or a title as it prints, its own fields over its style's. The containers' rules and the data are not
 *  read: they can still print another color. A heading, a title and a table of contents stay ragged under a
 *  justified Body. */
export function resolvedBlock(
   { styles }: Pick<TypstDocument, 'styles'>, type: LeafType | 'title' | 'contents', own: OwnLook, colors: DocumintColors = resolveColors('light'),
): ResolvedBlock {
   const named = styleIdOf(type)
   const custom = type === 'p' ? customStyleOf(styles, own.styleId) : undefined
   const styleId = custom === undefined ? named : customCardId(custom.id)
   const body = resolvedBody({ styles }, colors)
   const look = custom !== undefined ? resolvedCustomLook({ styles }, custom.look, colors) : named === 'body' ? null : resolvedStyle({ styles }, named, colors)
   const source: StyleSource = styleId === 'body' ? 'body' : 'default'
   const isHeading = HEADING_STYLE_OF[type] !== undefined
   const isJustified = body.justify.value && !isHeading && type !== 'title' && type !== 'contents'
   return {
      styleId,
      color:        field(own.color, look?.color.value ?? body.color.value, source),
      align:        field<LeafAlign>(own.align, isJustified ? 'justify' : 'left', isJustified ? 'body' : 'default'),
      spaceAbovePt: field(own.spaceAbovePt, look?.spaceAbovePt.value ?? body.paragraphSpacingPt.value, source),
      spaceBelowPt: field(own.spaceBelowPt, (captionTextOf(own) === null ? look : resolvedStyle({ styles }, 'caption', colors))?.spaceBelowPt.value ?? body.paragraphSpacingPt.value, source),
      keepWithNext: field<boolean>(own.keepWithNext, isHeading, 'default'),
      keepTogether: field<boolean>(own.keepTogether, false, 'default'),
   }
}

/** The space a leaf's style sets around it, which a block written around the leaf has to repeat: only the leaf's own
 *  block reads the style. A side the style leaves unset takes the space between paragraphs there. */
export function styleSpaceOf(styles: TypstStyles | undefined, leafType: string, custom?: TextLook): Pick<HeadingLook, 'spaceAbovePt' | 'spaceBelowPt'> {
   const styleId: NamedStyleId | undefined = leafType === 'quote' ? 'quote' : HEADING_STYLE_OF[leafType]
   const look = styleId === undefined ? custom : styles?.named?.[styleId]
   return { spaceAbovePt: look?.spaceAbovePt, spaceBelowPt: look?.spaceBelowPt }
}
