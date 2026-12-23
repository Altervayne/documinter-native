/*
 * A document's styles as Typst source: the preamble (Body, the heading looks and numbering, the quote look) and the
 * opening of a title. The `documint` base mirrors the HTML / PDF export, which is what makes a promoted document look
 * like the same document; the `plain` base keeps stock Typst headings. A document holding a quote gets the quote rule
 * in either base, and only then. A rule or an argument is written only for a field that is set, so a document that
 * sets none keeps its preamble byte for byte; the values come from the resolver (resolve.ts).
 *
 * The plain base sets stock headings with set rules. The Documint rules draw their own block and multiply the size,
 * so a set rule beside them prints the wrong look: values are written into them instead.
 */

// -- Utils Imports --
import { BODY_FONT, MONO_FONT, styleColorSource, typstRgb, type DocumintColors } from '../documintStyle'
import { typstStringLiteral } from '../inlineTypst'
import { CONTENTS_LIST } from '../templateModule'
import { FONT_FACES, lineGapEm, WEIGHT_VALUES } from './fontFaces'
import { keptSpaceOf, resolvedBody, resolvedStyle, styleSpaceOf, type ResolvedLook } from './resolve'

// -- Type Imports --
import type { HeadingStyleId, NamedStyleId, TitleNode, TypstStyles } from '../model/types'

// ########
// # BODY #
// ########

/** The body text rule: the bundled Inter face in the theme text color, with the styles' own on top. */
function textRule(styles: TypstStyles, colors: DocumintColors): string {
   const text = styles.text
   const settings = [
      `font: ${typstStringLiteral(text?.font === undefined ? BODY_FONT : FONT_FACES[text.font].family)}`,
      `fill: ${styleColorSource(text?.color ?? colors.text)}`,
   ]
   if (text?.sizePt !== undefined) settings.push(`size: ${text.sizePt}pt`)
   if (text?.lang !== undefined) settings.push(`lang: ${typstStringLiteral(text.lang)}`)
   if (text?.hyphenate !== undefined) settings.push(`hyphenate: ${text.hyphenate}`)
   return `#set text(${settings.join(', ')})`
}

/** Body's paragraph rule. Typst justifies the lines of a heading too, so a justified Body turns that off for them. */
function paragraphRules(styles: TypstStyles): string[] {
   const text = styles.text
   const settings: string[] = []
   if (text?.justify !== undefined) settings.push(`justify: ${text.justify}`)
   if (text?.lineSpacing !== undefined) settings.push(`leading: ${lineGapEm(resolvedBody({ styles }).font.value, text.lineSpacing)}em`)
   if (text?.paragraphSpacingPt !== undefined) settings.push(`spacing: ${text.paragraphSpacingPt}pt`)
   return [
      ...(settings.length === 0 ? [] : [`#set par(${settings.join(', ')})`]),
      ...(text?.justify === true ? ['#show heading: set par(justify: false)'] : []),
   ]
}

// ############
// # HEADINGS #
// ############

const HEADINGS = [['h1', 1], ['h2', 2], ['h3', 3]] as const satisfies readonly (readonly [HeadingStyleId, number])[]

/** The level-1-only numbering: the numbering returns none below level 1. */
const LEVEL_ONE_NUMBERING = '#set heading(numbering: (..nums) => if nums.pos().len() == 1 { numbering("1.", ..nums) })'
const EVERY_LEVEL_NUMBERING = '#set heading(numbering: "1.1")'

const LINE_WIDTH = '0.5pt'
const LINE_INSET = 'bottom: 0.45em'

/** The number a rule printing the body alone has to print itself. */
const COUNTER = '#if it.numbering != none [#counter(heading).display(it.numbering) ]'

/** The `text` arguments of the fields a look sets, but its size, weight and color where `fixed` already names them. */
export function setTextArguments(look: ResolvedLook, fixed: { size?: string; weight?: string; fill?: string } = {}): string[] {
   const size = look.sizePt.source === 'set' ? `${look.sizePt.value}pt` : fixed.size
   const weight = look.weight.source === 'set' ? String(WEIGHT_VALUES[look.weight.value]) : fixed.weight
   const fill = look.color.source === 'set' ? styleColorSource(look.color.value) : fixed.fill
   return [
      ...(look.font.source === 'set' ? [`font: ${typstStringLiteral(FONT_FACES[look.font.value].family)}`] : []),
      ...(size === undefined ? [] : [`size: ${size}`]),
      ...(weight === undefined ? [] : [`weight: ${weight}`]),
      ...(fill === undefined ? [] : [`fill: ${fill}`]),
      ...(look.italic.source === 'set' ? [`style: "${look.italic.value ? 'italic' : 'normal'}"`] : []),
   ]
}

/** What the Documint look writes for a level where its style sets nothing: em of the size stock Typst gives it. */
const DOCUMINT_HEADINGS: Record<HeadingStyleId, { above: string; below: string; size: string }> = {
   h1: { above: '1.6em', below: '1em', size: '1.2em' },
   h2: { above: '1.75em', below: '0.6em', size: '0.95em' },
   h3: { above: '1.25em', below: '0.4em', size: '0.72em' },
}

function documintHeadingText(look: ResolvedLook, styleId: HeadingStyleId, colors: DocumintColors): string[] {
   return [
      ...setTextArguments(look, { size: DOCUMINT_HEADINGS[styleId].size, weight: '600', fill: typstRgb(styleId === 'h3' ? colors.textMuted : colors.heading) }),
      ...(look.capitals.value ? ['tracking: 0.08em'] : []),
   ]
}

/** One level of the Documint heading identity, mirroring the HTML export's h2 / h3 / h4: a level-1 heading gets an
 *  accent left bar, a bottom rule and its number when numbering is on; a level-2 heading is a medium heading; a
 *  level-3 heading a small uppercase muted label. */
function documintHeadingRule(styles: TypstStyles, styleId: HeadingStyleId, level: number, colors: DocumintColors): string {
   const look = resolvedStyle({ styles }, styleId, colors)
   const base = DOCUMINT_HEADINGS[styleId]
   const text = documintHeadingText(look, styleId, colors)
   const bar = look.sideBar.value
   const line = look.lineBelow.value
   const block = [
      ...(styleId === 'h1' || line ? ['width: 100%'] : []),
      ...(bar || line ? [`inset: (${[...(bar ? ['left: 0.75em'] : []), ...(line ? [LINE_INSET] : [])].join(', ')})`] : []),
      ...(bar || line ? [`stroke: (${[...(bar ? ['left: 3pt + accent'] : []), ...(line ? [`bottom: ${LINE_WIDTH} + ${typstRgb(colors.border)}`] : [])].join(', ')})`] : []),
   ]
   const number = styleId === 'h1' || styles.headingNumbering === 'all' ? COUNTER : ''
   const body = look.capitals.value ? '#upper(it.body)' : '#it.body'
   const above = look.spaceAbovePt.source === 'set' ? `${look.spaceAbovePt.value}pt` : base.above
   const below = look.spaceBelowPt.source === 'set' ? `${look.spaceBelowPt.value}pt` : base.below
   // Weak `v()` spacing brackets each heading so the gap survives regardless of block-spacing defaults; a
   // heading is otherwise flush against the block that follows it. Values track the HTML export's margins.
   return `#show heading.where(level: ${level}): it => [#v(${above}, weak: true)#block${block.length === 0 ? '' : `(${block.join(', ')})`}[#text(${text.join(', ')})[${number}${body}]]#v(${below}, weak: true)]`
}

/** The `block` arguments of the space around a stock heading, a quote or a styled paragraph. Stock spacing is in em of the element's own
 *  size, so setting the size also writes both sides, which would otherwise move with it. */
export function stockSpace(look: ResolvedLook): string[] {
   const sized = look.sizePt.source === 'set'
   return [
      ...(sized || look.spaceAbovePt.source === 'set' ? [`above: ${look.spaceAbovePt.value}pt`] : []),
      ...(sized || look.spaceBelowPt.source === 'set' ? [`below: ${look.spaceBelowPt.value}pt`] : []),
   ]
}

/** The rules of one stock heading level, none for a level with no look. */
function plainHeadingRules(styles: TypstStyles, styleId: HeadingStyleId, level: number, colors: DocumintColors): string[] {
   const look = resolvedStyle({ styles }, styleId, colors)
   const selector = `#show heading.where(level: ${level})`
   const text = setTextArguments(look)
   const space = stockSpace(look)
   // A block around the heading rather than a set rule: a set rule would draw the line under any block inside it too.
   const line = `it => block(width: 100%, inset: (${LINE_INSET}), stroke: (bottom: ${LINE_WIDTH} + ${styleColorSource(look.color.value)}), it)`
   return [
      ...(text.length === 0 ? [] : [`${selector}: set text(${text.join(', ')})`]),
      ...(space.length === 0 ? [] : [`${selector}: set block(${space.join(', ')})`]),
      ...(look.lineBelow.value ? [`${selector}: ${line}`] : []),
   ]
}

function headingRulesOf(styles: TypstStyles, styleId: HeadingStyleId, level: number, colors: DocumintColors): string[] {
   return styles.base === 'documint'
      ? [documintHeadingRule(styles, styleId, level, colors)]
      : plainHeadingRules(styles, styleId, level, colors)
}

function headingRules(styles: TypstStyles, colors: DocumintColors): string[] {
   return HEADINGS.flatMap(([styleId, level]) => headingRulesOf(styles, styleId, level, colors))
}

function numberingRules(styles: TypstStyles): string[] {
   switch (styles.headingNumbering) {
      case 'documint-sections': return [LEVEL_ONE_NUMBERING]
      case 'all':               return [EVERY_LEVEL_NUMBERING]
      default:                  return []
   }
}

// #########
// # QUOTE #
// #########

/** The block quote look: the passage padded on both sides and set in italic through `emph`, so an italic run inside
 *  it prints upright; the source below it, end-aligned, upright, smaller and muted, after an em dash. The source
 *  line prints only when the source measures wider than nothing, so a data field that resolves to nothing leaves no
 *  lone dash; a cited source (a label, from raw Typst) is never measured, since a citation cannot be laid out alone.
 *  The source's block sits inside `align` because a block of auto width shrinks to its content and could not reach
 *  the end; its `above` sets the gap without changing the paragraph spacing inside the passage. The rule places the
 *  fields' own content, so each keeps the spans that map it to its text. What the style sets goes before it as set
 *  rules, which reach the source line too, but for its color and its slant. */
function quoteRules(styles: TypstStyles, colors: DocumintColors): string[] {
   const look = resolvedStyle({ styles }, 'quote', colors)
   const upright = styles.named?.quote?.italic === false
   // The slant is `emph`'s, so it is never an argument of the text.
   const text = setTextArguments({ ...look, italic: { ...look.italic, source: 'default' } })
   const space = stockSpace(look)
   const line = `align(end, block(above: 0.4em, text(size: 0.85em, fill: ${typstRgb(colors.quoteSource)})[---~#source]))`
   const source = 'let cited = type(it.attribution) == label; let source = if cited { cite(it.attribution, form: "prose") } else { it.attribution }'
   const selector = '#show quote.where(block: true)'
   return [
      ...(text.length === 0 ? [] : [`${selector}: set text(${text.join(', ')})`]),
      ...(space.length === 0 ? [] : [`${selector}: set block(${space.join(', ')})`]),
      `${selector}: it => pad(x: 1.5em, { ${upright ? 'it.body' : 'emph(it.body)'}; ${source}; if source != none { context if cited or measure(source).width > 0pt { ${line} } } })`,
   ]
}

// ###########
// # CAPTION #
// ###########

/** The caption look on the stock figure, which centers it. A table in a figure breaks across pages, which stock Typst
 *  does not let it. Typst's French shortens the word for an image and puts a period and a dash after the number, so
 *  both are written out. */
function captionRules(styles: TypstStyles, colors: DocumintColors): string[] {
   const look = resolvedStyle({ styles }, 'caption', colors)
   const isFrench = /^fr\b/i.test(styles.text?.lang ?? '')
   return [
      `#show figure.caption: set text(${setTextArguments(look, { size: '0.85em', fill: styleColorSource(look.color.value) }).join(', ')})`,
      ...(styles.text?.justify === true ? ['#show figure.caption: set par(justify: false)'] : []),
      ...(look.spaceAbovePt.source === 'set' ? [`#set figure(gap: ${look.spaceAbovePt.value}pt)`] : []),
      ...(isFrench ? ['#show figure.where(kind: image): set figure(supplement: "Figure")', '#set figure.caption(separator: "\\u{a0}: ")'] : []),
      '#show figure.where(kind: table): set block(breakable: true)',
   ]
}

// #########
// # TITLE #
// #########

/** What a title sets of its own layout, and whether the raw preamble or Body can justify it. */
export type TitleLayout = Pick<TitleNode, 'align' | 'blockWidth' | 'spaceAbovePt' | 'spaceBelowPt' | 'keepWithNext' | 'keepTogether'> & { justifiedAbove?: boolean }

/** What opens and closes a title in the look of its base: a block, its alignment and width, a background's opening
 *  (`frame`), then its text. Its own layout goes on that block, the outermost. */
export function titleWrapper(styles: TypstStyles, colors: DocumintColors, frame: string, layout: TitleLayout = {}): { open: string; close: string } {
   const look = resolvedStyle({ styles }, 'title', colors)
   const isDocumint = styles.base === 'documint'
   const text = setTextArguments(look, isDocumint ? { size: '1.9em', weight: '700', fill: typstRgb(colors.heading) } : { size: '1.6em', weight: '700' })
   if (isDocumint) text.push('tracking: -0.02em')
   const { align, blockWidth } = layout
   const isNarrow = blockWidth !== undefined && blockWidth < 100
   const styleAbove = look.spaceAbovePt.source === 'set' ? look.spaceAbovePt.value : undefined
   const styleBelow = look.spaceBelowPt.source === 'set' ? look.spaceBelowPt.value : undefined
   const above = layout.spaceAbovePt ?? styleAbove
   const below = layout.spaceBelowPt ?? styleBelow
   const block = [
      ...(layout.keepWithNext === true ? ['sticky: true'] : []),
      ...(layout.keepTogether === true ? ['breakable: false'] : []),
      // An auto-width block shrinks to its content, and the alignment inside it would do nothing.
      ...(align !== undefined || isNarrow ? ['width: 100%'] : []),
      ...(above === undefined ? [] : [`above: ${above}pt`]),
      `below: ${below === undefined ? (isDocumint ? '0.6em' : '0.8em') : `${below}pt`}`,
   ]
   const bodyJustifies = styles.text?.justify === true
   const justify = align === 'justify' ? true : bodyJustifies || (layout.justifiedAbove === true && align !== undefined) ? false : undefined
   // Justified lines still end on the left, whatever holds the title.
   const side = align === 'justify' ? 'left' : align
   const open = [
      `#block(${block.join(', ')})[`,
      justify === undefined ? '' : `#set par(justify: ${justify})\n`,
      side === undefined ? '' : `#align(${side})[`,
      isNarrow ? `#block(width: ${blockWidth}%)[` : '',
      frame,
      `#text(${text.join(', ')})[`,
   ].join('')
   const depth = 2 + [side !== undefined, isNarrow, frame !== ''].filter(Boolean).length
   return { open, close: ']'.repeat(depth) }
}

// ############
// # CONTENTS #
// ############

const CONTENTS_LEADER = '(paint: rgb("#9aa1a9"), thickness: 1pt, dash: (0pt, 3pt), cap: "round")'

/** The function a table of contents is written through: its title in the text look of a level-1 heading, without the
 *  bar, the line or the number, then an entry per heading. An entry carries its heading's own text and its links the
 *  accent, so its color is set again to Body's, inside the link and on the text itself. A numbering
 *  that gives a level no number leaves no gap for one. With no title and no entry one hidden line keeps the block in place. */
export function contentsBinding(styles: TypstStyles, colors: DocumintColors): string {
   const look = resolvedStyle({ styles }, 'h1', colors)
   const body = look.capitals.value ? '#upper(it.body)' : '#it.body'
   // Stock headings take their look from set rules, which reach this one too.
   const title = styles.base === 'documint' ? `text(${documintHeadingText(look, 'h1', colors).join(', ')})[${body}]` : 'it.body'
   return `#let ${CONTENTS_LIST}(title, depth) = {
  show heading: it => block(below: 6pt, sticky: true, ${title})
  set outline.entry(fill: line(length: 100%, stroke: ${CONTENTS_LEADER}))
  show outline.entry: it => {
    set align(left)
    let ink = ${styleColorSource(styles.text?.color ?? colors.text)}
    show text: set text(fill: ink)
    let prefix = it.prefix()
    link(it.element.location(), text(fill: ink, it.indented(if measure([#prefix]).width > 0pt { prefix }, it.inner())))
  }
  outline(title: title, depth: depth, indent: 1.2em)
  if title == none { context if query(heading.where(outlined: true)).all(it => it.level > depth) { hide[X] } }
}`
}

// ##############
// # PUBLIC API #
// ##############

export interface PreambleOptions {
   title:    string
   styles:   TypstStyles
   colors:   DocumintColors
   hasQuote: boolean
   hasCaption: boolean
}

/** The preamble lines before the page setup, after the template module that binds the accent: body text and
 *  paragraphs, document title, heading numbering and identity, the quote and the caption look when the document
 *  holds one, links in the accent, and code in the mono family. */
export function documentPreamble({ title, styles, colors, hasQuote, hasCaption }: PreambleOptions): string[] {
   return [
      textRule(styles, colors),
      ...paragraphRules(styles),
      `#set document(title: ${typstStringLiteral(title)})`,
      ...numberingRules(styles),
      ...headingRules(styles, colors),
      ...(hasQuote ? quoteRules(styles, colors) : []),
      ...(hasCaption ? captionRules(styles, colors) : []),
      '#show link: set text(fill: accent)',
      `#show raw: set text(font: ${typstStringLiteral(MONO_FONT)})`,
   ]
}

/** The source one style prints with, as the preamble writes it, to read; a title's opens its text. Empty for a style
 *  that leaves stock Typst alone. */
export function styleRuleSource(styles: TypstStyles, styleId: 'body' | NamedStyleId, colors: DocumintColors): string {
   switch (styleId) {
      case 'body':  return [textRule(styles, colors), ...paragraphRules(styles), ...numberingRules(styles)].join('\n')
      case 'title': {
         const { open, close } = titleWrapper(styles, colors, '')
         return `${open}...${close}`
      }
      case 'quote':   return quoteRules(styles, colors).join('\n')
      case 'caption': return captionRules(styles, colors).join('\n')
      default: {
         const level = HEADINGS.find(([headingId]) => headingId === styleId)?.[1] ?? 1
         return headingRulesOf(styles, styleId, level, colors).join('\n')
      }
   }
}

/** What the nodes of the flow read of the styles, for the emit cache: a change to anything else leaves every node's
 *  source as it was. A paragraph writes its style's function name, and the space it sets when a block goes around it.
 *  The colors' theme is the caller's to add. */
export function flowStyleKey(styles: TypstStyles, colors: DocumintColors, functions: ReadonlyMap<string, string>): string {
   const spaces = ['h2', 'h3', 'h4', 'quote', 'p'] as const
   return JSON.stringify([
      titleWrapper(styles, colors, '').open, styles.text?.justify === true, styles.captionNumbers, styles.named?.caption?.spaceBelowPt,
      ...spaces.map(type => [styleSpaceOf(styles, type), keptSpaceOf(styles, type)]),
      ...(styles.custom ?? []).map(({ id, look }) => [id, functions.get(id), look.spaceAbovePt, look.spaceBelowPt]),
   ])
}
