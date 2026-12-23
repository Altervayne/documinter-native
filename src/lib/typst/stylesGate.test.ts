import { describe, expect, it } from 'vitest'

import { resolveColors, typstRgb } from './documintStyle'
import { typstDocumentSource } from './emitDocument'
import { flowDocument, leaf, TEST_ENVELOPE, testMaster } from './emitTestDocuments'
import { namedStyleFields, NAMED_STYLE_IDS } from './model/styleFields'
import { expectGolden, GATE_FOLDER } from './pressGate/goldenFolder'
import { documentAccent } from './styles/accent'
import { FONT_FACES, WEIGHT_VALUES, type StyleFont } from './styles/fontFaces'
import { resolvedBody, resolvedStyle, type ResolvedLook } from './styles/resolve'
import type { FlowNode, HeadingLook, HeadingStyleId, LeafBlock, LeafType, NamedLooks, NamedStyleId, TypstStyles } from './model/types'

// The styles pass test, first half: one document per case holding every styled kind, its export written beside what the
// resolver says of it. The native suite (typst_styles_tests.rs) compiles each export and reads the page back, so the
// resolver and the page cannot disagree. Run with UPDATE_PRESS_GATE=1 to write the folder again after a deliberate
// change.

const STYLES_FOLDER = new URL('styles/', GATE_FOLDER)

// #########
// # CASES #
// #########

interface StylesCase {
   name:   string
   styles: TypstStyles
   theme?: 'dark'
}

const BASES = ['plain', 'documint'] as const

/** The styles this folder prints: a caption prints with an image or a table (captionsGate.test.ts). */
type ShownStyleId = Exclude<NamedStyleId, 'caption'>
const SHOWN_STYLE_IDS = NAMED_STYLE_IDS.filter((styleId): styleId is ShownStyleId => styleId !== 'caption')

/** One value per field, set alone on every style that takes it. */
const FIELD_CASES: [string, HeadingLook, TypstStyles['text']?][] = [
   ['font-serif', { font: 'serif' }],
   ['font-mono', { font: 'mono' }],
   ['size', { sizePt: 17 }],
   ['weight', { weight: 'medium' }],
   ['weight-lacking', { weight: 'medium' }, { font: 'serif' }],
   ['italic', { italic: true }],
   ['italic-lacking', { italic: true }, { font: 'mono' }],
   ['upright', { italic: false }],
   ['color', { color: '#1f5f4f' }],
   ['color-accent', { color: 'accent' }],
   ['above', { spaceAbovePt: 31.5 }],
   ['below', { spaceBelowPt: 4.25 }],
   ['line', { lineBelow: true }],
   ['no-line', { lineBelow: false }],
   ['no-side-bar', { sideBar: false }],
   ['no-capitals', { capitals: false }],
]

/** `look` on every named style, less the fields a style does not take in `base`. */
function onEveryStyle(base: TypstStyles['base'], look: HeadingLook): NamedLooks {
   const named: NamedLooks = {}
   for (const styleId of SHOWN_STYLE_IDS) {
      const taken = Object.entries(look).filter(([field]) => (namedStyleFields(styleId, base) as readonly string[]).includes(field))
      if (taken.length > 0) named[styleId] = Object.fromEntries(taken) as HeadingLook
   }
   return named
}

const FULL_BODY: TypstStyles['text'] = {
   font: 'serif', sizePt: 10, color: '#22303c', lang: 'en', lineSpacing: 1.5, paragraphSpacingPt: 8, justify: true, hyphenate: false,
}

function fullNamed(base: TypstStyles['base']): NamedLooks {
   const isDocumint = base === 'documint'
   return {
      title: { font: 'sans', sizePt: 22, weight: 'medium', italic: true, color: 'accent', spaceAbovePt: 25, spaceBelowPt: 12 },
      h1:    { font: 'mono', sizePt: 19, weight: 'bold', italic: false, color: '#7f1d1d', spaceAbovePt: 26, spaceBelowPt: 11, lineBelow: !isDocumint, ...(isDocumint ? { sideBar: false } : {}) },
      h2:    { font: 'sans', sizePt: 14, weight: 'regular', italic: true, color: 'accent', spaceAbovePt: 18, spaceBelowPt: 5, lineBelow: true },
      h3:    { font: 'serif', sizePt: 12, weight: 'semibold', italic: true, color: '#1f2a44', spaceAbovePt: 14, spaceBelowPt: 3, lineBelow: true, ...(isDocumint ? { capitals: false } : {}) },
      quote: { font: 'sans', sizePt: 9, weight: 'medium', italic: false, color: '#44506b', spaceAbovePt: 16, spaceBelowPt: 6 },
   }
}

function casesOf(base: TypstStyles['base']): StylesCase[] {
   const faces: StyleFont[] = ['serif', 'sans', 'mono']
   const cases: StylesCase[] = [
      { name: 'unset', styles: { base } },
      { name: 'body', styles: { base, text: FULL_BODY } },
      { name: 'body-color-accent', styles: { base, accent: '#b3261e', text: { color: 'accent' } } },
      { name: 'body-ragged', styles: { base, text: { justify: false, hyphenate: true } } },
      { name: 'body-justified', styles: { base, text: { justify: true } } },
      { name: 'named', styles: { base, named: fullNamed(base) } },
      { name: 'all', styles: { base, accent: '#1f5f4f', text: FULL_BODY, named: fullNamed(base), headingNumbering: 'all' } },
      { name: 'numbered-first', styles: { base, headingNumbering: 'documint-sections' } },
      { name: 'numbered-all', styles: { base, headingNumbering: 'all' } },
      ...faces.flatMap(font => [1, 1.15, 1.5].map(lineSpacing => ({ name: `spacing-${font}-${lineSpacing}`, styles: { base, text: { font, lineSpacing } } }))),
      ...FIELD_CASES.flatMap(([name, look, text]) => {
         const named = onEveryStyle(base, look)
         return Object.keys(named).length === 0 ? [] : [{ name, styles: { base, ...(text === undefined ? {} : { text }), named } }]
      }),
      ...(base === 'documint' ? [{ name: 'dark', theme: 'dark' as const, styles: { base } }] : []),
   ]
   return cases.map(entry => ({ ...entry, name: `${base}-${entry.name}` }))
}

// ############
// # DOCUMENT #
// ############

const LONG_TEXT = 'with enough plain words after it to run past the end of one line of the page and on to the next whatever its size and then a few more words to be sure of it, since a line only shows its justified end when another full line comes after it'
const LONG_WORDS = 'internationalization misunderstanding characteristically responsibilities'

function words(id: string, type: LeafType, text: string, fields: Partial<LeafBlock> = {}): FlowNode {
   return leaf(id, type, { richText: [{ text }], ...fields })
}

/** The styled kinds, each between two paragraphs; then each inside a block of its own (one side of its space set, or a
 *  narrower width); then lines long enough to be justified or not. */
const STYLED: [ShownStyleId, string, Partial<LeafBlock>][] = [
   ['title', 'Title mark', {}],
   ['h1', 'First head', {}],
   ['h2', 'Second head', {}],
   ['h3', 'Third head', {}],
   ['quote', 'Quote mark', {}],
   ['h1', 'Lifted head', { spaceAbovePt: 7 }],
   ['h2', 'Dropped head', { spaceBelowPt: 9 }],
   ['h3', 'Narrow head', { blockWidth: 60 }],
   ['quote', 'Lifted quote', { spaceAbovePt: 5 }],
   ['quote', 'Dropped quote', { spaceBelowPt: 6 }],
]

const LEAF_TYPE_OF: Record<Exclude<ShownStyleId, 'title'>, LeafType> = { h1: 'h2', h2: 'h3', h3: 'h4', quote: 'quote' }

function stylesFlow(): FlowNode[] {
   const styled = STYLED.flatMap(([styleId, text, fields], index): FlowNode[] => [
      styleId === 'title' ? { kind: 'title', id: 'title', richText: [{ text }] } : words(`styled-${index}`, LEAF_TYPE_OF[styleId], text, fields),
      words(`after-${index}`, 'p', `After ${index}`),
   ])
   return [
      words('pitch', 'p', 'Pitch one\nPitch two'),
      ...styled,
      words('lifted', 'p', 'Lifted text', { spaceAbovePt: 3 }),
      words('last', 'p', 'Last text'),
      words('sourced', 'quote', 'Sourced quote', { richAttribution: [{ text: 'Source mark' }] }),
      words('long', 'p', `Long text ${LONG_TEXT}`),
      { kind: 'title', id: 'long-title', richText: [{ text: `Long title or so ${LONG_TEXT}` }] },
      words('long-heading', 'h3', `Long head ${LONG_TEXT}`),
      words('own-justified', 'p', `Set text ${LONG_TEXT}`, { align: 'justify' }),
      words('own-justified-heading', 'h3', `Set head ${LONG_TEXT}`, { align: 'justify' }),
      words('own-left', 'p', `Left text ${LONG_TEXT}`, { align: 'left' }),
      words('hyphens', 'p', `Tight ${LONG_WORDS}`, { blockWidth: 18 }),
   ]
}

// ############
// # EXPECTED #
// ############

/** What the page must show of one case. A line is named by its whole text, the first words for a long one. */
interface ExpectedPage {
   name:   string
   lines:  { text: string; family: string; sizePt: number; weight: number; italic: boolean; color: string }[]
   /** The space from one line's baseline to the top of the capitals of the next. */
   gaps:   { from: string; to: string; spacePt: number }[]
   pitch:  { from: string; to: string; multiple: number; singleLine: number }
   /** The lines drawn under headings, and the bars beside them, top to bottom; no other is drawn. */
   rules:  { text: string; color: string }[]
   bars:   { text: string; color: string }[]
   edges:  { text: string; justified: boolean }[]
   hyphens: boolean
}

const HEADING_LEVELS: Record<HeadingStyleId, number> = { h1: 1, h2: 2, h3: 3 }

function isHeading(styleId: NamedStyleId): styleId is HeadingStyleId {
   return styleId in HEADING_LEVELS
}

/** The room a line under a heading takes: 0.45 em of the size its block is in, which the Documint look keeps at the one
 *  stock Typst gives the level. */
function lineRoom(styles: TypstStyles, styleId: HeadingStyleId, look: ResolvedLook, bodySizePt: number): number {
   if (!look.lineBelow.value) return 0
   const em = styles.base === 'documint' ? { h1: 1.4, h2: 1.2, h3: 1 }[styleId] * bodySizePt : look.sizePt.value
   return 0.45 * em
}

function expectedPage({ name, styles, theme }: StylesCase): ExpectedPage {
   const colors = resolveColors(theme)
   const accent = documentAccent(styles, TEST_ENVELOPE.docAccent)
   const hex = (color: string): string => (color === 'accent' ? accent : color)
   const body = resolvedBody({ styles }, colors)
   const bodyLine = (text: string) => ({ text, family: FONT_FACES[body.font.value].family, sizePt: body.sizePt.value, weight: 400, italic: false, color: hex(body.color.value) })
   const counters = [0, 0, 0]
   const page: ExpectedPage = {
      name,
      lines:   [bodyLine('Pitch one')],
      gaps:    [],
      pitch:   { from: 'Pitch one', to: 'Pitch two', multiple: body.lineSpacing.value, singleLine: FONT_FACES[body.font.value].singleLine },
      rules:   [],
      bars:    [],
      edges:   [
         { text: 'Long text', justified: body.justify.value },
         { text: 'Long title', justified: false },
         { text: 'Long head', justified: false },
         { text: 'Set text', justified: true },
         { text: 'Set head', justified: true },
         { text: 'Left text', justified: false },
      ],
      hyphens: body.hyphenate.value,
   }
   STYLED.forEach(([styleId, words, own], index) => {
      const look = resolvedStyle({ styles }, styleId, colors)
      let text = look.capitals.value ? words.toUpperCase() : words
      if (isHeading(styleId)) {
         const level = HEADING_LEVELS[styleId]
         counters[level - 1] += 1
         counters.fill(0, level)
         if (styles.headingNumbering === 'all') text = `${counters.slice(0, level).join('.')} ${text}`
         if (styles.headingNumbering === 'documint-sections' && level === 1) text = `${counters[0]}. ${text}`
         if (look.lineBelow.value) page.rules.push({ text, color: styles.base === 'documint' ? colors.border : hex(look.color.value) })
         if (look.sideBar.value) page.bars.push({ text, color: accent })
      }
      page.lines.push({
         text, family: FONT_FACES[look.font.value].family, sizePt: look.sizePt.value, weight: WEIGHT_VALUES[look.weight.value], italic: look.italic.value, color: hex(look.color.value),
      }, bodyLine(`After ${index}`))
      // A block written around the text takes the sides its style sets, and the space between paragraphs for the others.
      const isWrapped = Object.keys(own).length > 0
      const side = (field: 'spaceAbovePt' | 'spaceBelowPt'): number => own[field] ?? (isWrapped && look[field].source !== 'set' ? body.paragraphSpacingPt.value : look[field].value)
      const room = isHeading(styleId) ? lineRoom(styles, styleId, look, body.sizePt.value) : 0
      page.gaps.push(
         { from: index === 0 ? 'Pitch two' : `After ${index - 1}`, to: text, spacePt: side('spaceAbovePt') },
         { from: text, to: `After ${index}`, spacePt: side('spaceBelowPt') + room },
      )
   })
   page.gaps.push(
      { from: `After ${STYLED.length - 1}`, to: 'Lifted text', spacePt: 3 },
      { from: 'Lifted text', to: 'Last text', spacePt: body.paragraphSpacingPt.value },
   )
   const quote = resolvedStyle({ styles }, 'quote', colors)
   page.lines.push({
      text: 'Source mark', family: FONT_FACES[quote.font.value].family, sizePt: quote.sizePt.value * 0.85, weight: WEIGHT_VALUES[quote.weight.value], italic: false, color: colors.quoteSource,
   })
   // The two long level-2 headings draw what their style draws, too.
   const second = resolvedStyle({ styles }, 'h2', colors)
   if (second.lineBelow.value) {
      const color = styles.base === 'documint' ? colors.border : hex(second.color.value)
      page.rules.push({ text: 'Long head', color }, { text: 'Set head', color })
   }
   return page
}

// #################
// # A BLOCK'S OWN #
// #################

const OWN_STYLES: TypstStyles = { base: 'plain', accent: '#1f5f4f', text: { color: '#22303c' }, named: { h1: { color: '#44506b' }, title: { color: '#44506b' } } }

const OWN_FLOW: FlowNode[] = [
   { kind: 'title', id: 'title', richText: [{ text: 'Titlemark' }], color: '#1e3a8a' },
   words('own', 'p', 'Ownmark', { color: '#7f1d1d' }),
   words('own-accent', 'p', 'Accentmark', { color: 'accent' }),
   words('own-head', 'h2', 'Headmark', { color: '#14532d' }),
   words('own-quote', 'quote', 'Quotemark', { color: '#831843' }),
   leaf('runs', 'p', { color: '#6d28d9', richText: [{ text: 'Basemark ' }, { text: 'Pinnedmark', color: '#b45309' }, { text: ' ' }, { text: 'Wordaccent', color: 'accent' }] }),
   words('after', 'p', 'Aftermark'),
]

/** What each word of the flow above prints in: its own color over its block's, over its style's, over Body's. */
const OWN_COLORS = {
   Titlemark: '#1e3a8a', Ownmark: '#7f1d1d', Accentmark: '#1f5f4f', Headmark: '#14532d', Quotemark: '#831843',
   Basemark: '#6d28d9', Pinnedmark: '#b45309', Wordaccent: '#1f5f4f', Aftermark: '#22303c',
}

// #########
// # KEEPS #
// #########

const KEEP_STYLES: Record<string, TypstStyles> = {
   plain:    { base: 'plain' },
   documint: { base: 'documint' },
   spaced:   { base: 'plain', text: { paragraphSpacingPt: 8, justify: true }, named: { h1: { spaceAbovePt: 20 }, h2: { sizePt: 15 }, quote: { spaceBelowPt: 14 } } },
}

const LONG_PARAGRAPH = Array.from({ length: 24 }, () => 'plain words').join(' ')

/** Every kind a keep can be set on, on one tall page: a keep must not move anything where nothing breaks. */
function neutralFlow(kept: boolean): FlowNode[] {
   const keeps: Partial<LeafBlock> = kept ? { keepWithNext: true, keepTogether: true } : {}
   const between = (index: number): FlowNode => words(`between-${index}`, 'p', `Between ${index}`)
   const subjects: FlowNode[] = [
      { kind: 'title', id: 'title', richText: [{ text: 'Title' }], ...keeps },
      words('h2', 'h2', 'Head one', keeps),
      words('h3', 'h3', 'Head two', keeps),
      words('h4', 'h4', 'Head three', keeps),
      words('p', 'p', 'Paragraph', keeps),
      words('spaced', 'p', 'Own space', { spaceAbovePt: 5, ...keeps }),
      words('narrow', 'p', `Narrow ${LONG_PARAGRAPH}`, { blockWidth: 60, align: 'right', ...keeps }),
      words('quote', 'quote', 'Quoted', keeps),
      words('callout', 'callout', 'Called out', keeps),
      leaf('list', 'list', { items: [{ id: 'item', richText: [{ text: 'Listed' }], children: [] }], ...keeps }),
      leaf('table', 'table', { richHeaders: [[{ text: 'Column' }]], richRows: [[[{ text: 'Cell' }]]], ...keeps }),
   ]
   return subjects.flatMap((subject, index) => [subject, between(index)])
}

type KeepKind = 'next' | 'next-narrow' | 'next-title' | 'together' | 'together-narrow' | 'together-table'

const KEEP_KINDS: readonly KeepKind[] = ['next', 'next-narrow', 'next-title', 'together', 'together-narrow', 'together-table']

/** A subject between `First` and `Last` marks: the two lines a keep has to leave on one page. */
function keepSubject(kind: KeepKind, tag: string, kept: boolean): FlowNode[] {
   const next: Partial<LeafBlock> = kept ? { keepWithNext: true } : {}
   const together: Partial<LeafBlock> = kept ? { keepTogether: true } : {}
   const follower = words(`follower-${tag}`, 'p', `Last${tag}`)
   const long = `First${tag} ${LONG_PARAGRAPH} Last${tag}`
   switch (kind) {
      case 'next':            return [words(`subject-${tag}`, 'p', `First${tag}`, next), follower]
      case 'next-narrow':     return [words(`subject-${tag}`, 'p', `First${tag}`, { spaceAbovePt: 4, blockWidth: 70, ...next }), follower]
      case 'next-title':      return [{ kind: 'title', id: `subject-${tag}`, richText: [{ text: `First${tag}` }], ...next }, follower]
      case 'together':        return [words(`subject-${tag}`, 'p', long, together)]
      case 'together-narrow': return [words(`subject-${tag}`, 'p', long, { blockWidth: 80, ...together })]
      case 'together-table':  return [leaf(`subject-${tag}`, 'table', { richRows: [`First${tag}`, 'two', 'three', `Last${tag}`].map(text => [[{ text }]]), ...together })]
   }
}

const FILLERS = 12

/** Each kind after 0 to `FILLERS` lines on a page of its own, so some count puts it across the end of a page. */
function breakingFlow(kept: boolean): FlowNode[] {
   return KEEP_KINDS.flatMap(kind => Array.from({ length: FILLERS + 1 }, (_, count): FlowNode[] => {
      const tag = `${kind.replace('-', '')}x${count}x`
      return [
         { kind: 'break', id: `break-${tag}`, break: 'page' },
         ...Array.from({ length: count }, (_unused, index) => words(`filler-${tag}-${index}`, 'p', 'Filler')),
         ...keepSubject(kind, tag, kept),
      ]
   }).flat())
}

function ownAndKeepFiles(encoder: TextEncoder): Map<string, Uint8Array> {
   const files = new Map<string, Uint8Array>()
   const write = (name: string, flow: FlowNode[], styles: TypstStyles, paper: { width: number; height: number }): void => {
      const document = flowDocument(flow, { styles, masters: [testMaster({ paper, margins: { top: 10, right: 10, bottom: 10, left: 10 } })] })
      files.set(name, encoder.encode(typstDocumentSource(document, { ...TEST_ENVELOPE, docTheme: 'light' })))
   }
   write('own-colors.typ', OWN_FLOW, OWN_STYLES, { width: 210, height: 300 })
   files.set('own.json', encoder.encode(`${JSON.stringify(OWN_COLORS, null, 1)}\n`))
   for (const [name, styles] of Object.entries(KEEP_STYLES)) {
      for (const kept of [false, true]) write(`keeps-${name}-${kept ? 'kept' : 'free'}.typ`, neutralFlow(kept), styles, { width: 210, height: 600 })
   }
   for (const kept of [false, true]) write(`breaks-${kept ? 'kept' : 'free'}.typ`, breakingFlow(kept), { base: 'plain' }, { width: 100, height: 80 })
   return files
}

// #########
// # TESTS #
// #########

const CASES = BASES.flatMap(casesOf)

describe('the styles pass test', () => {
   it('writes each export and what the resolver says of it to the checked-in golden folder', () => {
      const encoder = new TextEncoder()
      const files = new Map<string, Uint8Array>()
      for (const entry of CASES) {
         const document = flowDocument(stylesFlow(), { styles: entry.styles, masters: [testMaster({ paper: { width: 210, height: 900 } })] })
         files.set(`${entry.name}.typ`, encoder.encode(typstDocumentSource(document, { ...TEST_ENVELOPE, docTheme: entry.theme ?? 'light' })))
      }
      files.set('expected.json', encoder.encode(`${JSON.stringify(CASES.map(expectedPage), null, 1)}\n`))
      for (const [name, bytes] of ownAndKeepFiles(encoder)) files.set(name, bytes)
      expectGolden(STYLES_FOLDER, files)
   }, 30_000)

   it('sets every field of every named style in some case of its base', () => {
      for (const base of BASES) {
         for (const styleId of SHOWN_STYLE_IDS) {
            for (const field of namedStyleFields(styleId, base)) {
               const isSet = CASES.some(({ styles }) => styles.base === base && (styles.named?.[styleId] as HeadingLook | undefined)?.[field] !== undefined)
               expect(isSet, `${base} ${styleId} ${field}`).toBe(true)
            }
         }
      }
   })

   it('writes no rule of a style for a case that sets none', () => {
      const source = typstDocumentSource(flowDocument([], { styles: { base: 'plain' } }), TEST_ENVELOPE)
      expect(source).toContain(`#set text(font: "Inter", fill: ${typstRgb('#374151')})\n#set document(title: "Doc")\n#show link:`)
   })
})
