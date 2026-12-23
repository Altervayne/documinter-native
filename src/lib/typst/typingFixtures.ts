/*
 * The documents typing on the page is measured on, built by hand as models (no UI): a memoir of 20 or 100 pages
 * (chapters of justified, hyphenated French paragraphs, each opening on a new page under an epigraph, a running head
 * and a page number), the tree invoice with its 136-line sample (8 top lines of 4 sub-lines of 3), and a three-page
 * letter: a cover letter filled from data (two page items, two slots, chips, a signature image), then two pages of
 * annexe with a typed web address and a list. Those take justification and hyphenation from the preamble; the styled
 * chapter, a short document in the Documint look, takes them and every named look from its styles. The styled data
 * chapter reads its accent and its text colors from the data too, in blocks, in a Repeat and in table rows. The
 * captioned one holds an image and two tables under numbered captions, and the listed one opens on a table of contents,
 * its edit typed in a heading. Each fixture has one recorded text edit, replayed to rebase a position taken before it.
 */

// -- Utils Imports --
import { FIELD_CHIP_TEXT } from '../inline'
import { typstPageWords } from './pageWords'
import { buildTreeInvoiceDocument, generatedInvoiceLines, invoiceSampleJson, treeInvoiceEnvelope } from './pressGate/invoiceTreeDocument'

// -- Type Imports --
import type { InlineContent, InlineRun, ListItem } from '../../types'
import type { TypstEnvelope } from './emitDocument'
import type { TextEdit } from './model/textEdits'
import type { BlockNode, DataField, FlowNode, PlacedNode, TypstDocument } from './model/types'

// #############
// # CONSTANTS #
// #############

export type TypingFixtureName = 'letter' | 'tree' | 'memoir-20' | 'memoir-100' | 'styled' | 'styled-data' | 'styled-own' | 'styled-captions' | 'contents'

export interface TypingFixture {
   document: TypstDocument
   envelope: TypstEnvelope
   /** One text edit in a field the fixture prints, replayed to rebase a position taken before it. */
   edit:     TextEdit
}

/** The id of the 136-line sample on the tree invoice. */
export const TREE_136_SAMPLE = 'large-136'

/** How many chapters a memoir has per page count: each chapter fills four pages. */
const MEMOIR_CHAPTERS = { 20: 5, 100: 25 } as const

const PARAGRAPHS_PER_CHAPTER = 9

const SENTENCES_PER_PARAGRAPH = 5

// Justified text, hyphenated by the document language: the look the round trip and the latency are measured on.
const JUSTIFIED_PREAMBLE = '#set par(justify: true)\n'

const MEMOIR_SENTENCES = [
   'Je suis entré à l\'atelier de reliure de la rue des Tanneurs au printemps de mes quinze ans, avec un tablier trop grand et une curiosité que rien ne semblait pouvoir rassasier.',
   'Le maître relieur, un homme sec et méticuleux, m\'apprit d\'abord à plier le papier dans le sens des fibres, puis à reconnaître au toucher la qualité d\'un vélin.',
   'Chaque matin commençait par l\'inventaire des colles, des fils de lin et des cuirs, que l\'on rangeait selon leur grain, leur épaisseur et leur provenance.',
   'Les commandes arrivaient de partout : registres paroissiaux, thèses universitaires, livres de comptes, et parfois un manuscrit de famille qu\'il fallait sauver de l\'humidité.',
   'J\'ai longtemps cru que la reliure était un métier de patience ; j\'ai compris plus tard qu\'elle est d\'abord un métier d\'écoute, car chaque ouvrage raconte comment il veut être cousu.',
   'Les après-midi d\'hiver, la lumière tombait tôt sur l\'établi, et nous travaillions à la lampe en échangeant à voix basse des nouvelles du quartier.',
   'Il m\'arrivait de rester après la fermeture pour recommencer une couture ratée, jusqu\'à ce que les cahiers s\'ouvrent à plat sans la moindre résistance.',
   'La dorure à la feuille demandait une concentration extrême : un souffle trop fort, un geste trop vif, et l\'or s\'envolait vers les poutres du plafond.',
   'Ma mère conservait précieusement les premiers carnets que j\'avais reliés, malgré leurs coins émoussés et leurs dos légèrement de travers.',
   'Au fil des années, l\'atelier s\'est agrandi, les machines ont remplacé certains gestes, mais l\'essentiel est resté entre nos mains.',
   'Je garde le souvenir précis d\'une bible du dix-septième siècle, dont les nerfs avaient cédé et qu\'il fallut démonter feuillet par feuillet avant de la recoudre entièrement.',
   'Rien ne remplace l\'odeur du cuir fraîchement paré, mêlée à celle de la colle de pâte qui chauffe doucement au bain-marie.',
   'Les apprentis qui sont passés par l\'atelier sont aujourd\'hui installés à Lyon, à Bruxelles ou à Montréal, et plusieurs m\'écrivent encore à chaque nouvelle année.',
   'On me demande souvent si ce métier a un avenir ; je réponds que tant qu\'il y aura des livres que l\'on aime, il faudra des mains pour les réparer.',
]

const CHAPTER_TITLES = ['L\'apprentissage', 'Les premières commandes', 'La dorure', 'Les années d\'atelier', 'La transmission']

const EPIGRAPHS = [
   { passage: 'Un livre bien relié est une promesse faite à son lecteur.', source: 'Proverbe d\'atelier' },
   { passage: 'La main apprend ce que l\'œil ne voit pas encore.', source: 'Mon premier maître' },
   { passage: 'On ne coud pas un cahier, on l\'accompagne.', source: 'Carnet de 1974' },
]

const LETTER_FIELDS: DataField[] = [
   { key: 'company', type: 'string' },
   { key: 'contact', type: 'string' },
   { key: 'street', type: 'string' },
   { key: 'city', type: 'string' },
   { key: 'job_title', type: 'string' },
]

const LETTER_SAMPLE_JSON = `${JSON.stringify({
   company: 'Atelier Brune', contact: 'Mme Claire Brune', street: '8 quai Saint-Vincent', city: '69001 Lyon', job_title: 'designer produit',
}, null, 2)}\n`

// A handwritten-looking stroke, drawn as a vector so the letter carries no raster file.
const SIGNATURE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="176" height="60" viewBox="0 0 176 60">'
   + '<path d="M6 42 C 20 8, 34 8, 30 38 S 52 52, 62 26 S 84 14, 92 40 S 120 46, 132 22 S 158 18, 170 34" fill="none" stroke="#1b2a4a" stroke-width="2.4" stroke-linecap="round"/>'
   + '</svg>'

const SIGNATURE_KEY = '9f4c2e7a1b3d5f60718293a4b5c6d7e8'

/** A web address typed as plain text in the letter's annexe. */
export const LETTER_PORTFOLIO_URL = 'https://helene-martin.fr/projets'

// ###########
// # HELPERS #
// ###########

function chip(path: string, marks: Omit<InlineRun, 'text' | 'field'> = {}): InlineRun {
   return { ...marks, text: FIELD_CHIP_TEXT, field: path }
}

function paragraph(id: string, richText: InlineContent, fields: Partial<BlockNode> = {}): BlockNode {
   return { kind: 'block', id, type: 'p', richText, ...fields }
}

function millimeters(value: number): { unit: 'mm'; value: number } {
   return { unit: 'mm', value }
}

/** The runs of one memoir paragraph: five sentences from the rotation, the second in italics on every fourth
 *  paragraph so the field holds mark syntax between its words. */
function memoirParagraphRuns(index: number): InlineContent {
   const sentences = Array.from({ length: SENTENCES_PER_PARAGRAPH }, (_unused, position) => MEMOIR_SENTENCES[(index * SENTENCES_PER_PARAGRAPH + position) % MEMOIR_SENTENCES.length])
   if (index % 4 !== 1) return [{ text: sentences.join(' ') }]
   return [{ text: `${sentences[0]} ` }, { text: sentences[1], italic: true }, { text: ` ${sentences.slice(2).join(' ')}` }]
}

function memoirChapter(chapter: number): FlowNode[] {
   const epigraph = EPIGRAPHS[chapter % EPIGRAPHS.length]
   const nodes: FlowNode[] = [
      { kind: 'block', id: `chapter-${chapter + 1}`, type: 'h2', richText: [{ text: `Chapitre ${chapter + 1} : ${CHAPTER_TITLES[chapter % CHAPTER_TITLES.length]}` }] },
      { kind: 'block', id: `epigraph-${chapter + 1}`, type: 'quote', richText: [{ text: epigraph.passage }], richAttribution: [{ text: epigraph.source }] },
   ]
   for (let index = 0; index < PARAGRAPHS_PER_CHAPTER; index += 1) {
      nodes.push(paragraph(`chapter-${chapter + 1}-p${index + 1}`, memoirParagraphRuns(chapter * PARAGRAPHS_PER_CHAPTER + index)))
   }
   return chapter === 0 ? nodes : [{ kind: 'break', id: `chapter-${chapter + 1}-break`, break: 'page' }, ...nodes]
}

// ##########
// # MEMOIR #
// ##########

/** The memoir at 20 or 100 pages, on A5 with a running head and the page number under the text. */
export function buildMemoirDocument(pages: 20 | 100): TypstDocument {
   const flow = Array.from({ length: MEMOIR_CHAPTERS[pages] }, (_unused, chapter) => memoirChapter(chapter)).flat()
   return {
      styles:   { base: 'plain', text: { lang: 'fr', sizePt: 10.5 } },
      masters:  [{
         id: 'memoir-page', name: 'Page', paper: 'a5', margins: { top: 22, right: 18, bottom: 22, left: 18 }, items: [],
         header: [paragraph('running-head', [{ text: 'Mémoires d\'un relieur', italic: true }], { align: 'center' })],
         footer: [{ kind: 'pageNumber', id: 'page-number', style: 'plain' }],
      }],
      flow,
      assets:   {},
      preamble: JUSTIFIED_PREAMBLE,
   }
}

// ########
// # TREE #
// ########

/** The tree invoice showing its 136-line sample. */
export function buildTypingTreeDocument(): TypstDocument {
   const base = buildTreeInvoiceDocument()
   if (base.press === undefined) throw new Error('the tree invoice has a Press')
   const sample = { id: TREE_136_SAMPLE, name: 'Large invoice (136)', json: invoiceSampleJson(generatedInvoiceLines(8, 4, 3)) }
   return { ...base, press: { ...base.press, samples: [sample], activeSample: sample.id } }
}

// ##########
// # LETTER #
// ##########

function letterItems(): PlacedNode[] {
   const sender = paragraph('sender', [
      { text: 'Hélène Martin', bold: true },
      { text: '\n12 rue des Capucins\n69001 Lyon\nh.martin@exemple.fr\n06 12 34 56 78' },
   ], { slot: { label: 'Expéditeur', placeholder: 'Vos coordonnées' } })
   const recipient = paragraph('recipient', [
      chip('company'), { text: '\nÀ l\'attention de ' }, chip('contact'), { text: '\n' }, chip('street'), { text: '\n' }, chip('city'),
   ], { slot: { label: 'Destinataire', placeholder: 'Le destinataire' } })
   return [
      { kind: 'placed', id: 'sender-frame', align: 'top-left', dx: millimeters(25), dy: millimeters(20), width: millimeters(72), body: [sender] },
      { kind: 'placed', id: 'recipient-frame', align: 'top-left', dx: millimeters(112), dy: millimeters(48), width: millimeters(74), lock: 'position', body: [recipient] },
   ]
}

function annexeReferences(): ListItem[] {
   return [
      'Gamme de luminaires Ferrand, quarante boutiques, 2023',
      'Mobilier d\'accueil pour la médiathèque de Villeurbanne, 2022',
      'Coffrets en noyer pour une maison de thé, petites séries, 2021',
      'Outils de jardin pliants, prix de l\'innovation régionale, 2020',
   ].map((text, index) => ({ id: `reference-${index + 1}`, richText: [{ text }], children: [] }))
}

/** A cover letter on one page, then two pages of annexe: page items and slots on page one only. */
export function buildLetterDocument(): TypstDocument {
   const annexe: FlowNode[] = Array.from({ length: 9 }, (_unused, index) => paragraph(`annexe-p${index + 1}`, memoirParagraphRuns(index + 3)))
   const flow: FlowNode[] = [
      paragraph('date', [{ text: 'Lyon, le 22 octobre 2026' }], { align: 'right', slot: { label: 'Date', placeholder: 'La date' } }),
      paragraph('subject', [{ text: 'Objet : ', bold: true }, { text: 'candidature au poste de ' }, chip('job_title')], { slot: { label: 'Objet', placeholder: 'L\'objet' } }),
      paragraph('salutation', [{ text: 'Madame, Monsieur,' }]),
      paragraph('p1', [
         { text: 'Designer produit depuis six ans, j\'accompagne des ateliers et de petites marques dans la conception d\'objets du quotidien, du premier croquis à la mise en production. C\'est avec un vif intérêt que j\'ai découvert votre offre, et je souhaite aujourd\'hui rejoindre ' },
         chip('company'), { text: '.' },
      ]),
      paragraph('p2', [{ text: 'Chez Maison Ferrand, j\'ai dirigé la refonte d\'une gamme de luminaires vendue dans quarante boutiques, en travaillant au plus près des artisans pour tenir les coûts sans rien céder sur la qualité. J\'y ai appris à défendre un dessin devant un atelier comme devant un client.' }]),
      paragraph('p3', [{ text: 'Votre manière de travailler le bois et le métal en petites séries me parle tout particulièrement. Je serais heureuse d\'en discuter avec vous lors d\'un entretien, à la date qui vous conviendra.' }]),
      paragraph('closing', [{ text: 'Je vous prie d\'agréer, Madame, Monsieur, l\'expression de mes salutations distinguées.' }]),
      { kind: 'block', id: 'signature', type: 'image', asset: SIGNATURE_KEY, blockWidth: 28, align: 'left' },
      paragraph('name', [{ text: 'Hélène Martin' }]),
      paragraph('attachment', [{ text: 'Pièce jointe : curriculum vitae', italic: true }]),
      { kind: 'break', id: 'annexe-break', break: 'page' },
      { kind: 'block', id: 'annexe-heading', type: 'h2', richText: [{ text: 'Annexe : extraits du carnet d\'atelier' }] },
      ...annexe,
      paragraph('portfolio', [{ text: `Portfolio : ${LETTER_PORTFOLIO_URL}` }]),
      { kind: 'block', id: 'references-heading', type: 'h3', richText: [{ text: 'Références' }] },
      { kind: 'block', id: 'references', type: 'list', items: annexeReferences() },
   ]
   return {
      styles:   { base: 'plain', text: { lang: 'fr', sizePt: 10.5 } },
      masters:  [{
         id: 'letter-page', name: 'Lettre', paper: 'a4', margins: { top: 20, right: 25, bottom: 20, left: 25 }, items: [],
         first: { items: letterItems() }, firstContentTop: millimeters(90),
      }],
      flow,
      assets:   { [SIGNATURE_KEY]: { src: `data:image/svg+xml;base64,${btoa(SIGNATURE_SVG)}` } },
      preamble: JUSTIFIED_PREAMBLE,
      press:    { fields: LETTER_FIELDS, samples: [{ id: 'atelier-brune', name: 'Atelier Brune', json: LETTER_SAMPLE_JSON }], activeSample: 'atelier-brune' },
   }
}

// ##########
// # STYLED #
// ##########

/** One chapter whose Body and named looks are all set by its styles, its headings long enough to wrap. */
export function buildStyledDocument(): TypstDocument {
   const heading = (id: string, type: BlockNode['type'], text: string): BlockNode => ({ kind: 'block', id, type, richText: [{ text }] })
   return {
      styles:  {
         base: 'documint', accent: '#8a3b12',
         text:  { font: 'serif', sizePt: 11.5, lang: 'fr', lineSpacing: 1.15, paragraphSpacingPt: 9, justify: true },
         named: {
            title: { sizePt: 24, italic: true, color: 'accent' },
            h1:    { font: 'sans', sizePt: 17, spaceAbovePt: 22, spaceBelowPt: 9, sideBar: false },
            h2:    { sizePt: 14, italic: true, lineBelow: true },
            h3:    { weight: 'bold', color: '#1f2a44', capitals: false },
            quote: { sizePt: 10.5, spaceAbovePt: 14, spaceBelowPt: 14 },
         },
         headingNumbering: 'all',
      },
      masters: [{ id: 'styled-page', name: 'Page', paper: 'a5', margins: { top: 22, right: 18, bottom: 22, left: 18 }, items: [] }],
      flow:    [
         { kind: 'title', id: 'title', richText: [{ text: 'Mémoires d\'un relieur' }] },
         heading('part', 'h2', 'L\'apprentissage, de la rue des Tanneurs aux premières commandes'),
         paragraph('styled-p1', memoirParagraphRuns(0)),
         heading('chapter', 'h3', 'Les après-midi d\'hiver à la lampe, et les nouvelles du quartier'),
         { kind: 'block', id: 'epigraph', type: 'quote', richText: [{ text: EPIGRAPHS[1].passage }], richAttribution: [{ text: EPIGRAPHS[1].source }] },
         paragraph('styled-p2', memoirParagraphRuns(1)),
         { ...heading('section', 'h4', 'La dorure à la feuille'), spaceAbovePt: 12 },
         paragraph('styled-p3', memoirParagraphRuns(2), { align: 'left' }),
      ],
      assets:  {},
   }
}

/** The styled chapter with its paragraphs in two styles of its own, the first ragged beside its looks, and an empty one
 *  in the second. */
function buildOwnStylesDocument(): TypstDocument {
   const styled = buildStyledDocument()
   const styleIds: Record<string, string> = { 'styled-p1': 'memory', 'styled-p2': 'aside', 'styled-p3': 'memory' }
   return {
      ...styled,
      styles: { ...styled.styles, custom: [
         { id: 'memory', name: 'Souvenir', look: { font: 'sans', sizePt: 10, color: '#334155', spaceBelowPt: 14 } },
         { id: 'aside', name: 'Aparté', look: { italic: true, weight: 'bold' } },
      ] },
      flow:   [
         ...styled.flow.map((node): FlowNode => (node.kind === 'block' && styleIds[node.id] !== undefined ? { ...node, styleId: styleIds[node.id] } : node)),
         paragraph('styled-blank', [], { styleId: 'aside' }),
      ],
   }
}

/** The styled chapter with an image and two tables under a caption, one table sharing out the width and one fitting its
 *  content. */
function buildCaptionsDocument(): TypstDocument {
   const styled = buildStyledDocument()
   const works = {
      richHeaders: [[{ text: 'Ouvrage' }], [{ text: 'Heures' }]],
      richRows:    [[[{ text: 'Coffret en noyer' }], [{ text: '14' }]], [[{ text: 'Étui de toile' }], [{ text: '6' }]]],
   }
   return {
      ...styled,
      styles: { ...styled.styles, named: { ...styled.styles.named, caption: { italic: true, spaceBelowPt: 16 } } },
      flow:   [
         ...styled.flow.slice(0, 3),
         { kind: 'block', id: 'mark', type: 'image', asset: SIGNATURE_KEY, blockWidth: 40, caption: 'La marque de l\'atelier' },
         { kind: 'block', id: 'works', type: 'table', ...works, caption: 'Les ouvrages de l\'année' },
         ...styled.flow.slice(3),
         { kind: 'block', id: 'fitted', type: 'table', ...works, columnWidths: [{ kind: 'auto' }, { kind: 'auto' }], align: 'right', caption: 'Les mêmes, en étroit' },
      ],
      assets: { [SIGNATURE_KEY]: { src: `data:image/svg+xml;base64,${btoa(SIGNATURE_SVG)}` } },
   }
}

/** The styled chapter under a table of contents that lists its headings and those of a second page. */
function buildContentsDocument(): TypstDocument {
   const styled = buildStyledDocument()
   const [title, ...chapter] = styled.flow
   return {
      ...styled,
      flow: [
         title,
         { kind: 'contents', id: 'contents' },
         ...chapter,
         { kind: 'break', id: 'works-break', break: 'page' },
         { kind: 'block', id: 'works', type: 'h2', richText: [{ text: 'Les ' }, { text: 'commandes', italic: true }, { text: ' et l\'œil du relieur' }] },
         paragraph('works-p1', memoirParagraphRuns(3)),
      ],
   }
}

/** The styled chapter with its accent, its title, its first paragraph and an epigraph colored by the data, then its
 *  works, each a colored paragraph of a Repeat and a colored row of a table. */
export function buildStyledDataDocument(): TypstDocument {
   const styled = buildStyledDocument()
   const ink = { color: 'chapter.ink' }
   const fields: DataField[] = [
      { key: 'chapter', type: 'object', fields: [{ key: 'accent', type: 'color' }, { key: 'ink', type: 'color' }] },
      { key: 'works', type: 'array', itemType: 'object', fields: [{ key: 'name', type: 'string' }, { key: 'color', type: 'color' }] },
   ]
   const works = [{ name: 'Coffret en noyer', color: '#7f1d1d' }, { name: 'Étui de toile', color: 'rouge' }, { name: 'Reliure souple' }]
   const colored = new Set(['title', 'styled-p1', 'epigraph'])
   return {
      ...styled,
      styles: { ...styled.styles, from: { accent: 'chapter.accent' } },
      flow:   [
         ...styled.flow.map((node): FlowNode => (colored.has(node.id) && (node.kind === 'title' || node.kind === 'block') ? { ...node, from: ink } : node)),
         { kind: 'repeat', id: 'works', array: 'works', body: [
            paragraph('work', [{ text: 'Ouvrage : ' }, { text: FIELD_CHIP_TEXT, field: 'works[].name' }], { from: { color: 'works[].color' } }),
         ] },
         {
            kind: 'block', id: 'work-table', type: 'table', color: '#1f2a44',
            richHeaders: [[{ text: 'Ouvrage' }], [{ text: 'État' }]],
            richRows: [[[{ text: FIELD_CHIP_TEXT, field: 'works[].name' }], [{ text: 'à livrer' }]]],
            rowBindings: [{ row: 0, repeat: 'works', from: { color: 'works[].color' } }],
         },
      ],
      press:  { fields, samples: [{ id: 'works', name: 'Travaux', json: JSON.stringify({ chapter: { accent: '#1f5f4f', ink: '#1c71d8' }, works }) }], activeSample: 'works' },
   }
}

// #########
// # CELLS #
// #########

/** A title over a table of plain text (two header cells, two body rows, one cell holding a line break and accents) and
 *  a closing paragraph: the title and the cells as typed fields without data. */
export function buildCellsDocument(): TypstDocument {
   const cell = (text: string): InlineContent => [{ text }]
   return {
      styles:   { base: 'plain', text: { lang: 'fr', sizePt: 10.5 } },
      masters:  [{ id: 'cells-page', name: 'Page', paper: 'a4', margins: { top: 20, right: 25, bottom: 20, left: 25 }, items: [] }],
      flow:     [
         { kind: 'title', id: 'title', richText: [{ text: 'Devis de l\'atelier' }] },
         {
            kind: 'block', id: 'quote-lines', type: 'table',
            richHeaders: [cell('Désignation'), cell('Quantité')],
            richRows: [[cell('Coffret en noyer\nfinition huilée'), cell('2')], [cell('Boîte à thé'), cell('12')]],
         },
         paragraph('closing', [{ text: 'Règlement à trente jours.' }]),
      ],
      assets:   {},
      preamble: JUSTIFIED_PREAMBLE,
   }
}

/** Every kind of typable field left empty, each followed by printed text so a shift in layout shows: the title, a
 *  heading, a paragraph, a slot, a callout, a quote's passage under a source, a list and a checklist item between
 *  filled ones, and a table with an empty cell beside a filled one and a whole empty row. */
export function buildBlanksDocument(): TypstDocument {
   const cell = (text: string): InlineContent => [{ text }]
   const item = (id: string, text: string): ListItem => ({ id, richText: [{ text }], children: [] })
   return {
      styles:   { base: 'documint', text: { lang: 'fr', sizePt: 10.5 } },
      masters:  [{ id: 'blanks-page', name: 'Page', paper: 'a4', margins: { top: 20, right: 25, bottom: 20, left: 25 }, items: [] }],
      flow:     [
         { kind: 'title', id: 'title', richText: [] },
         { kind: 'block', id: 'heading', type: 'h3', richText: [] },
         paragraph('after-heading', [{ text: 'Après le titre vide.' }]),
         paragraph('empty', []),
         paragraph('after-empty', [{ text: 'Après le paragraphe vide.' }]),
         paragraph('slot', [], { slot: { label: 'Destinataire', placeholder: 'Nom' } }),
         paragraph('after-slot', [{ text: 'Après le champ vide.' }]),
         { kind: 'block', id: 'callout', type: 'callout', richText: [] },
         { kind: 'block', id: 'quote', type: 'quote', richText: [], richAttribution: [{ text: 'Anonyme' }] },
         { kind: 'block', id: 'list', type: 'list', items: [item('first', 'Premier'), item('blank-item', ''), item('third', 'Troisième')] },
         { kind: 'block', id: 'checks', type: 'checklist', items: [item('done', 'Fait'), item('blank-check', '')] },
         {
            kind: 'block', id: 'table', type: 'table',
            richHeaders: [cell('Désignation'), cell('')],
            richRows: [[cell('Coffret'), cell('')], [cell(''), cell('')], [cell('Boîte'), cell('12')]],
         },
         paragraph('closing', [{ text: 'Règlement à trente jours.' }]),
      ],
      assets:   {},
   }
}

// #########
// # BANDS #
// #########

/** Text in the places 5b opens last, over two pages: a running head and a footer grid on every page, an empty head
 *  line on the first page only, a page item with a line of text, a grid in the flow with a filled cell and an empty
 *  one, and a flow item holding a line of text and an empty one. */
export function buildBandsDocument(): TypstDocument {
   const cell = (id: string, body: FlowNode[]) => ({ id, body })
   const placedBox = (id: string, body: FlowNode[], fields: Partial<PlacedNode> = {}): PlacedNode => (
      { kind: 'placed', id, dx: millimeters(0), dy: millimeters(0), width: millimeters(60), body, ...fields }
   )
   return {
      styles:   { base: 'plain', text: { lang: 'fr', sizePt: 10.5 } },
      masters:  [{
         id: 'bands-page', name: 'Page', paper: 'a5', margins: { top: 25, right: 18, bottom: 25, left: 18 },
         header: [paragraph('running-head', [{ text: 'Atelier Brune, devis' }], { align: 'center' })],
         footer: [{
            kind: 'grid', id: 'footer-grid', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }],
            cells: [
               cell('footer-left', [paragraph('footer-text', [{ text: 'Règlement à trente jours' }])]),
               cell('footer-right', [paragraph('footer-blank', [])]),
            ],
         }],
         items: [placedBox('stamp', [paragraph('stamp-text', [{ text: 'Brouillon' }])], { align: 'top-right', dx: millimeters(-4), dy: millimeters(4) })],
         first: { header: [paragraph('first-head', [])] },
      }],
      flow:     [
         { kind: 'title', id: 'title', richText: [{ text: 'Devis de l\'atelier' }] },
         {
            kind: 'grid', id: 'columns', columns: [{ kind: 'fr', value: 1 }, { kind: 'fr', value: 1 }], columnGap: millimeters(6),
            cells: [
               cell('cell-filled', [paragraph('cell-text', [{ text: 'Coffret en noyer' }])]),
               cell('cell-empty', [paragraph('cell-blank', [])]),
            ],
         },
         placedBox('note', [paragraph('note-text', [{ text: 'Livraison en mai' }]), paragraph('note-blank', [])], { dy: millimeters(4) }),
         paragraph('closing', [{ text: 'Merci de votre confiance.' }]),
         { kind: 'break', id: 'second-break', break: 'page' },
         paragraph('second', [{ text: 'Deuxième page.' }]),
      ],
      assets:   {},
   }
}

/** The envelope the cells fixture is emitted with. */
export function cellsEnvelope(): TypstEnvelope {
   return frenchEnvelope('Devis')
}

// ##############
// # PUBLIC API #
// ##############

function frenchEnvelope(title: string): TypstEnvelope {
   return { title, docTheme: 'light', docAccent: '#2dcea8', pageWords: typstPageWords('fr', 'fr') }
}

const STYLED_DOCUMENTS = { 'styled': buildStyledDocument, 'styled-data': buildStyledDataDocument, 'styled-own': buildOwnStylesDocument, 'styled-captions': buildCaptionsDocument }

/** Every fixture, with its envelope and its recorded edit. */
export function typingFixture(name: TypingFixtureName): TypingFixture {
   switch (name) {
      case 'letter':
         return {
            document: buildLetterDocument(),
            envelope: frenchEnvelope('Lettre de motivation'),
            edit:     { nodeId: 'p2', field: { kind: 'richText' }, splice: { offset: 'Chez Maison Ferrand, j\'ai dirigé la refonte'.length, deleteLength: 0, insert: ' complète' } },
         }
      case 'tree':
         return {
            document: buildTypingTreeDocument(),
            envelope: treeInvoiceEnvelope('en'),
            edit:     { nodeId: 'dates', field: { kind: 'richText' }, splice: { offset: 'Issued'.length, deleteLength: 0, insert: ' on' } },
         }
      case 'styled':
      case 'styled-data':
      case 'styled-own':
      case 'styled-captions':
         return {
            document: STYLED_DOCUMENTS[name](),
            envelope: frenchEnvelope('Mémoires d\'un relieur'),
            edit:     { nodeId: 'styled-p1', field: { kind: 'richText' }, splice: { offset: 'Je suis '.length, deleteLength: 'entré'.length, insert: 'arrivé' } },
         }
      case 'contents':
         return {
            document: buildContentsDocument(),
            envelope: frenchEnvelope('Mémoires d\'un relieur'),
            edit:     { nodeId: 'works', field: { kind: 'richText' }, splice: { offset: 'Les commandes'.length, deleteLength: 0, insert: ' reçues' } },
         }
      case 'memoir-20':
      case 'memoir-100':
         return {
            document: buildMemoirDocument(name === 'memoir-20' ? 20 : 100),
            envelope: frenchEnvelope('Mémoires d\'un relieur'),
            edit:     { nodeId: 'chapter-1-p1', field: { kind: 'richText' }, splice: { offset: 'Je suis '.length, deleteLength: 'entré'.length, insert: 'arrivé' } },
         }
   }
}
