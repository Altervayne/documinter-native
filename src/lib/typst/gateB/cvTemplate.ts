/*
 * The CV template of the typing test: one A4 page in one column, French first. A header band (two bodiless
 * rectangles) carries three Position locked slots, Nom, Titre and Coordonnées, that hold the sample's data chips.
 * The flow is five headings the template wrote, four fill-in slots and one empty list item under each of Poste 1,
 * Poste 2, Formation and Compétences. The footer is a hairline and fixed words, with the page number at its right edge. The model sets no
 * size per block, so the name, the title and the section headings take their look from heading levels the preamble
 * styles: level 1 the name, level 2 the title, level 3 the sections.
 */

// -- Utils Imports --
import { chip, frenchEnvelope, gateBTemplate, MIDDLE_DOT, millimeters, pageItem, paragraph, spaceAfter, stringFields } from './templateParts'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { BlockNode, FlowNode, PlacedNode, TypstDocument } from '../model/types'
import type { TypstTemplate } from '../templateLibrary/typstTemplate'

export const CV_TEMPLATE_ID = 'gate-b-cv'

/** The nodes a Tab walks in Focused, in order: the header slots by position, then the flow. */
export const CV_FILL_ORDER = [
   'cv-name', 'cv-title', 'cv-contact',
   'h-profile', 'summary', 'h-experience', 'job1', 'job1-items', 'job2', 'job2-items',
   'h-education', 'education-items', 'h-skills', 'skill-items', 'h-portfolio', 'portfolio',
] as const

export const CV_SAMPLE_JSON = `${JSON.stringify({
   full_name: 'Camille Martin', job_title: 'Designer graphique', email: 'camille.martin@exemple.fr', phone: '06 98 76 54 32', city: 'Nantes',
}, null, 2)}\n`

const NAVY = '#1f2a44'
const SLATE = '#44506b'
const GREY = '#6b7380'
const BAND_COLOR = '#e9eff7'

const TEXT_POINTS = 10

// Heading levels carry the three looks the model has no per-block size for.
const CV_PREAMBLE = [
   '#set par(justify: true)',
   `#show heading.where(level: 1): set text(size: 24pt, weight: "bold", fill: rgb("${NAVY}"))`,
   '#show heading.where(level: 1): set block(above: 0pt, below: 0pt)',
   `#show heading.where(level: 2): set text(size: 12.5pt, weight: "regular", fill: rgb("${SLATE}"))`,
   '#show heading.where(level: 2): set block(above: 0pt, below: 0pt)',
   '#show heading.where(level: 3): it => block(above: 1.1em, below: 0.7em, width: 100%, breakable: false)[',
   `  #set text(size: 13pt, weight: "bold", fill: rgb("${NAVY}"))`,
   '  #it.body',
   '  #v(0.15em)',
   `  #line(length: 100%, stroke: 0.5pt + rgb("${NAVY}"))`,
   ']',
   '',
].join('\n')

function rectangle(id: string, y: number, height: number, fill: string): PlacedNode {
   return {
      kind: 'placed', id, align: 'top-left', dx: millimeters(0), dy: millimeters(y), width: millimeters(210), height: millimeters(height),
      layer: 'background', lock: 'locked', frame: { fill }, shape: { kind: 'rectangle' }, body: [],
   }
}

function heading(id: string, text: string): BlockNode {
   return { kind: 'block', id, type: 'h4', richText: [{ text }] }
}

function slot(id: string, label: string, placeholder: string, fields: Partial<BlockNode> = {}): BlockNode {
   return paragraph(id, [], { spaceBelow: spaceAfter(1.5, TEXT_POINTS), slot: { label, placeholder }, ...fields })
}

/** A list holding one empty item: an unfilled extra item would print as a lone bullet. */
function oneItemList(id: string, itemId: string, spaceMillimeters: number): BlockNode {
   return { kind: 'block', id, type: 'list', items: [{ id: itemId, richText: [], children: [] }], spaceBelow: spaceAfter(spaceMillimeters, TEXT_POINTS) }
}

function contactLine(): InlineContent {
   const dot = { text: ` ${MIDDLE_DOT} `, color: SLATE }
   return [chip('email', { color: SLATE }), dot, chip('phone', { color: SLATE }), dot, chip('city', { color: SLATE })]
}

/** The page number at the footer's right edge, a page item so the fixed words can stay centered. */
function pageNumberItem(): PlacedNode {
   return {
      kind: 'placed', id: 'footer-page-frame', align: 'bottom-right', dx: millimeters(-25), dy: millimeters(-7.2), lock: 'locked',
      body: [{ kind: 'pageNumber', id: 'footer-page', style: 'pageOf' }],
   }
}

function headerItems(): PlacedNode[] {
   const name: BlockNode = { kind: 'block', id: 'cv-name', type: 'h2', richText: [chip('full_name')], slot: { label: 'Nom', placeholder: 'Prénom Nom' } }
   const title: BlockNode = { kind: 'block', id: 'cv-title', type: 'h3', richText: [chip('job_title')], slot: { label: 'Titre', placeholder: 'Intitulé du poste recherché' } }
   const contact = paragraph('cv-contact', contactLine(), { slot: { label: 'Coordonnées', placeholder: 'Courriel, téléphone, ville' } })
   return [
      rectangle('header-band', 0, 46, BAND_COLOR),
      rectangle('band-rule', 46, 1.4, NAVY),
      pageItem('cv-name-frame', 25, 12.5, 160, name, { lock: 'position' }),
      pageItem('cv-title-frame', 25, 26.5, 160, title, { lock: 'position' }),
      pageItem('cv-contact-frame', 25, 34.5, 160, contact, { lock: 'position' }),
   ]
}

function cvFlow(): FlowNode[] {
   const rolePlaceholder = 'Intitulé, employeur, ville, dates'
   return [
      heading('h-profile', 'Profil'),
      slot('summary', 'Présentation', 'Deux ou trois phrases : qui vous êtes, ce que vous cherchez', { spaceBelow: spaceAfter(7, TEXT_POINTS) }),
      heading('h-experience', 'Expérience'),
      slot('job1', 'Poste 1', rolePlaceholder),
      oneItemList('job1-items', 'job1-item', 5),
      slot('job2', 'Poste 2', rolePlaceholder),
      oneItemList('job2-items', 'job2-item', 7),
      heading('h-education', 'Formation'),
      oneItemList('education-items', 'education-item', 7),
      heading('h-skills', 'Compétences'),
      oneItemList('skill-items', 'skill-item', 7),
      heading('h-portfolio', 'Portfolio'),
      slot('portfolio', 'Portfolio', 'https://votre-site.fr', { spaceBelow: 0 }),
   ]
}

export function buildCvDocument(): TypstDocument {
   return {
      styles:   { base: 'plain', text: { lang: 'fr', sizePt: TEXT_POINTS } },
      masters:  [{
         id: 'cv-page', name: 'CV', paper: 'a4', margins: { top: 20, right: 25, bottom: 20, left: 25 }, items: [pageNumberItem()],
         first: { items: headerItems() },
         firstContentTop: millimeters(58),
         footer: [
            { kind: 'block', id: 'footer-rule', type: 'hr' },
            paragraph('footer-words', [{ text: 'Curriculum vitae', color: GREY }], { align: 'center', spaceBelow: 0 }),
         ],
      }],
      flow:     cvFlow(),
      assets:   {},
      preamble: CV_PREAMBLE,
      press:    {
         fields:       stringFields(['full_name', 'job_title', 'email', 'phone', 'city']),
         samples:      [{ id: 'camille-martin', name: 'Camille Martin', json: CV_SAMPLE_JSON }],
         activeSample: 'camille-martin',
      },
   }
}

export function buildCvTemplate(): TypstTemplate {
   return gateBTemplate(CV_TEMPLATE_ID, 'CV', buildCvDocument())
}

export function cvEnvelope(): TypstEnvelope {
   return frenchEnvelope('CV - Camille Martin')
}
