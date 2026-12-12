/*
 * The letter template of the typing test: a one-page French cover letter. The sender is a Free page item and the
 * recipient a Position locked one that holds the data chips; the date and the subject are flow slots; the greeting,
 * the three justified paragraphs, the closing, the signature image, the name and the attachment line are plain
 * blocks; the footer is fixed words under a hairline. Every slot is saved empty but the recipient's chips.
 */

// -- Utils Imports --
import { computeAssetKey } from '../model/assetKeys'
import { chip, frenchEnvelope, gateBTemplate, MIDDLE_DOT, millimeters, pageItem, paragraph, spaceAfter, stringFields } from './templateParts'

// -- Type Imports --
import type { InlineContent } from '../../../types'
import type { TypstEnvelope } from '../emitDocument'
import type { FlowNode, TypstDocument } from '../model/types'
import type { TypstTemplate } from '../templateLibrary/typstTemplate'

export const LETTER_TEMPLATE_ID = 'gate-b-letter'

/** The nodes a Tab walks in Focused, in order: the page items by position, then the flow. */
export const LETTER_FILL_ORDER = [
   'sender', 'recipient', 'date', 'subject', 'salutation', 'p1', 'p2', 'p3', 'closing', 'name', 'attachment',
] as const

export const LETTER_SAMPLE_JSON = `${JSON.stringify({
   company: 'Atelier Brune', contact: 'Mme Claire Brune', street: '8 quai Saint-Vincent', city: '69001 Lyon', job_title: 'designer produit',
}, null, 2)}\n`

// A handwritten-looking stroke, drawn as a vector so the letter carries no raster file.
const SIGNATURE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="176" height="60" viewBox="0 0 176 60">'
   + '<path d="M6 42 C 20 8, 34 8, 30 38 S 52 52, 62 26 S 84 14, 92 40 S 120 46, 132 22 S 158 18, 170 34" fill="none" stroke="#1b2a4a" stroke-width="2.4" stroke-linecap="round"/>'
   + '</svg>'

const SIGNATURE_DATA_URL = `data:image/svg+xml;base64,${btoa(SIGNATURE_SVG)}`

const FOOTER_COLOR = '#6b7380'

const TEXT_POINTS = 10.5

function justifiedParagraph(id: string, richText: InlineContent, spaceMillimeters: number): FlowNode {
   return paragraph(id, richText, { spaceBelow: spaceAfter(spaceMillimeters, TEXT_POINTS) })
}

function footerWords(): InlineContent {
   const words = ['Hélène Martin', 'Designer produit', 'h.martin@exemple.fr']
   return words.flatMap((word, index) => [
      ...(index === 0 ? [] : [{ text: ` ${MIDDLE_DOT} `, color: FOOTER_COLOR }]),
      { text: word, color: FOOTER_COLOR },
   ])
}

export async function buildLetterDocument(): Promise<TypstDocument> {
   const signatureKey = await computeAssetKey(SIGNATURE_DATA_URL)
   const sender = paragraph('sender', [], { slot: { label: 'Expéditeur', placeholder: 'Vos coordonnées' } })
   const recipient = paragraph('recipient', [
      chip('company'), { text: '\nÀ l\'attention de ' }, chip('contact'), { text: '\n' }, chip('street'), { text: '\n' }, chip('city'),
   ], { slot: { label: 'Destinataire', placeholder: 'Le destinataire' } })
   const flow: FlowNode[] = [
      paragraph('date', [], { align: 'right', spaceBelow: spaceAfter(7, TEXT_POINTS), slot: { label: 'Date', placeholder: 'La date' } }),
      paragraph('subject', [], { spaceBelow: spaceAfter(6, TEXT_POINTS), slot: { label: 'Objet', placeholder: 'L\'objet' } }),
      justifiedParagraph('salutation', [{ text: 'Madame, Monsieur,' }], 3.5),
      justifiedParagraph('p1', [
         { text: 'Designer produit depuis six ans, j\'accompagne des ateliers et de petites marques dans la conception d\'objets du quotidien, du premier croquis à la mise en production. C\'est avec un vif intérêt que j\'ai découvert votre offre, et je souhaite aujourd\'hui rejoindre ' },
         chip('company'), { text: '.' },
      ], 3.5),
      justifiedParagraph('p2', [{ text: 'Chez Maison Ferrand, j\'ai dirigé la refonte d\'une gamme de luminaires vendue dans quarante boutiques, en travaillant au plus près des artisans pour tenir les coûts sans rien céder sur la qualité. J\'y ai appris à défendre un dessin devant un atelier comme devant un client.' }], 3.5),
      justifiedParagraph('p3', [{ text: 'Votre manière de travailler le bois et le métal en petites séries me parle tout particulièrement. Je serais heureuse d\'en discuter avec vous lors d\'un entretien, à la date qui vous conviendra.' }], 3.5),
      justifiedParagraph('closing', [{ text: 'Je vous prie d\'agréer, Madame, Monsieur, l\'expression de mes salutations distinguées.' }], 4),
      { kind: 'block', id: 'signature', type: 'image', asset: signatureKey, blockWidth: 28, align: 'left', spaceBelow: spaceAfter(1, TEXT_POINTS) },
      justifiedParagraph('name', [{ text: 'Hélène Martin' }], 7),
      paragraph('attachment', [{ text: 'Pièce jointe : curriculum vitae', italic: true }], { spaceBelow: 0 }),
   ]
   return {
      styles:   { base: 'plain', text: { lang: 'fr', sizePt: TEXT_POINTS } },
      masters:  [{
         id: 'letter-page', name: 'Lettre', paper: 'a4', margins: { top: 20, right: 25, bottom: 20, left: 25 }, items: [],
         first: {
            items: [
               pageItem('sender-frame', 25, 20, 72, sender),
               pageItem('recipient-frame', 112, 48, 74, recipient, { lock: 'position' }),
            ],
         },
         firstContentTop: millimeters(90),
         footer: [
            { kind: 'block', id: 'footer-rule', type: 'hr' },
            paragraph('footer-words', footerWords(), { align: 'center' }),
         ],
      }],
      flow,
      assets:   { [signatureKey]: { src: SIGNATURE_DATA_URL } },
      preamble: '#set par(justify: true)\n',
      press:    {
         fields:       stringFields(['company', 'contact', 'street', 'city', 'job_title']),
         samples:      [{ id: 'atelier-brune', name: 'Atelier Brune', json: LETTER_SAMPLE_JSON }],
         activeSample: 'atelier-brune',
      },
   }
}

export async function buildLetterTemplate(): Promise<TypstTemplate> {
   return gateBTemplate(LETTER_TEMPLATE_ID, 'Lettre', await buildLetterDocument())
}

export function letterEnvelope(): TypstEnvelope {
   return frenchEnvelope('Lettre de motivation - Atelier Brune')
}
