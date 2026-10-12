/*
 * What Save as template says a template keeps and leaves out, built from the document being saved: its page
 * templates and their parts, the paper, the styles, the images the kept content shows, the text, the data. The
 * facts come first, pure; the lines are those facts in the interface language.
 */

// -- Utils Imports --
import { lengthToPt, ptToMm } from '../pageContentArea'
import { formatLength } from '../../lengthUnits'
import { paperTag } from '../templateWords'
import { documentLanguageOf } from '../model/documentLanguage'
import { referencedAssetKeys } from '../model/serialize'
import { MASTER_SCOPES, masterList, walkDocument } from '../model/nodeIndex'
import { isSlot } from '../model/slotSetting'
import { dataFieldCount, templateContent } from './typstTemplate'

// -- Type Imports --
import type { T } from '../../i18n'
import type { LengthFormat } from '../../lengthUnits'
import type { PageMargins } from '../../format'
import type { PageMaster, PaperSize, TypstDocument } from '../model/types'
import type { TypstTemplateStart } from './typstTemplate'

// #########
// # TYPES #
// #########

export interface KeptPageTemplate {
   name:              string
   itemCount:         number
   hasHeader:         boolean
   hasFooter:         boolean
   /** It adds content to page one or to the pages after it. */
   hasPageParts:      boolean
   /** Where page one's text starts, when set apart from the top margin. */
   firstContentTopMm: number | null
}

export interface TypstTemplateSummary {
   startsWith:        TypstTemplateStart
   pageTemplates:     KeptPageTemplate[]
   paper:             PaperSize
   landscape:         boolean
   margins:           PageMargins
   language:          string | null
   hasPreamble:       boolean
   imageCount:        number
   /** The top-level blocks of the text, page breaks aside. */
   textBlockCount:    number
   keptFieldCount:    number
   leftOutFieldCount: number
   keptSampleCount:   number
   slotCount:         number
}

export type SummaryLineKind = 'pageTemplate' | 'paper' | 'styles' | 'preamble' | 'images' | 'text' | 'data'

export interface SummaryLine {
   kind: SummaryLineKind
   text: string
}

export interface SummaryLines {
   kept:    SummaryLine[]
   leftOut: string[]
}

// #########
// # FACTS #
// #########

function keptPageTemplate(master: PageMaster): KeptPageTemplate {
   let itemCount = 0
   for (const pages of MASTER_SCOPES) itemCount += masterList(master, 'items', pages)?.length ?? 0
   const hasRegion = (region: 'header' | 'footer') => MASTER_SCOPES.some(pages => (masterList(master, region, pages)?.length ?? 0) > 0)
   return {
      name:              master.name,
      itemCount,
      hasHeader:         hasRegion('header'),
      hasFooter:         hasRegion('footer'),
      hasPageParts:      master.first !== undefined || master.following !== undefined,
      firstContentTopMm: master.firstContentTop === undefined ? null : Math.round(ptToMm(lengthToPt(master.firstContentTop)) * 10) / 10,
   }
}

function slotCount(document: TypstDocument): number {
   let count = 0
   walkDocument(document, ({ node }) => { if (isSlot(node)) count += 1 })
   return count
}

/** The facts behind the Kept and Left out lists, for `document` saved to start with `startsWith`. */
export function summarizeTypstTemplate(document: TypstDocument, startsWith: TypstTemplateStart): TypstTemplateSummary {
   const kept = templateContent(document, startsWith, () => 'summary')
   const firstMaster = kept.masters[0]
   const keptFieldCount = dataFieldCount(kept)
   return {
      startsWith,
      pageTemplates:     kept.masters.map(keptPageTemplate),
      paper:             firstMaster.paper,
      landscape:         firstMaster.landscape === true,
      margins:           firstMaster.margins,
      language:          documentLanguageOf(document),
      hasPreamble:       document.preamble !== undefined && document.preamble.trim() !== '',
      imageCount:        referencedAssetKeys(kept).size,
      textBlockCount:    document.flow.filter(node => node.kind !== 'break').length,
      keptFieldCount,
      leftOutFieldCount: dataFieldCount(document) - keptFieldCount,
      keptSampleCount:   kept.press?.samples.length ?? 0,
      slotCount:         slotCount(document),
   }
}

// #########
// # WORDS #
// #########

function counted(count: number, one: string, many: string): string {
   return count === 1 ? one : many.replace('{count}', String(count))
}

function pageTemplateLine(pageTemplate: KeptPageTemplate, t: T, format: LengthFormat): string {
   const parts: string[] = []
   if (pageTemplate.itemCount > 0) parts.push(counted(pageTemplate.itemCount, t.typstSaveTemplateItemsOne, t.typstSaveTemplateItemsMany))
   if (pageTemplate.hasHeader) parts.push(t.typstSaveTemplateHeader)
   if (pageTemplate.hasFooter) parts.push(t.typstSaveTemplateFooter)
   if (pageTemplate.hasPageParts) parts.push(t.typstSaveTemplatePageParts)
   let line = t.typstSaveTemplateKeptPageTemplate.replace('{name}', pageTemplate.name)
   if (parts.length > 0) line += t.typstSaveTemplatePartsLead + parts.join(', ')
   const firstTopMm = pageTemplate.firstContentTopMm
   if (firstTopMm !== null) {
      line += t.typstSaveTemplateFirstTopLead + t.typstSaveTemplateFirstTop.replace('{length}', () => formatLength(firstTopMm, format))
   }
   return line
}

function languageName(language: string, t: T): string {
   const primary = language.toLowerCase().split('-')[0]
   if (primary === 'en') return t.languageEnglish
   if (primary === 'fr') return t.languageFrench
   return language
}

/** The Kept and Left out lists in the interface language. */
export function templateSummaryLines(summary: TypstTemplateSummary, t: T, format: LengthFormat): SummaryLines {
   const withText = summary.startsWith === 'pageTemplateAndText'
   const length = (millimetres: number) => formatLength(millimetres, format)
   const kept: SummaryLine[] = summary.pageTemplates.map(pageTemplate => ({ kind: 'pageTemplate', text: pageTemplateLine(pageTemplate, t, format) }))
   kept.push({
      kind: 'paper',
      text: t.typstSaveTemplateKeptPaper
         .replace('{paper}', () => paperTag(summary.paper, summary.landscape, t, format))
         .replace('{top}', () => length(summary.margins.top))
         .replace('{bottom}', () => length(summary.margins.bottom))
         .replace('{left}', () => length(summary.margins.left))
         .replace('{right}', () => length(summary.margins.right)),
   })
   kept.push({
      kind: 'styles',
      text: summary.language === null
         ? t.typstSaveTemplateKeptStylesOnly
         : t.typstSaveTemplateKeptStyles.replace('{language}', languageName(summary.language, t)),
   })
   if (summary.hasPreamble) kept.push({ kind: 'preamble', text: t.typstSaveTemplateKeptPreamble })
   if (summary.imageCount > 0) {
      kept.push({ kind: 'images', text: counted(summary.imageCount, t.typstSaveTemplateImagesOne, t.typstSaveTemplateImagesMany) })
   }
   if (withText) kept.push({ kind: 'text', text: counted(summary.textBlockCount, t.typstSaveTemplateKeptTextOne, t.typstSaveTemplateKeptTextMany) })
   if (summary.keptFieldCount > 0) {
      const fields = counted(summary.keptFieldCount, t.typstSaveTemplateFieldsOne, t.typstSaveTemplateFieldsMany)
      const samples = counted(summary.keptSampleCount, t.typstSaveTemplateSamplesOne, t.typstSaveTemplateSamplesMany)
      const line = withText ? t.typstSaveTemplateKeptData : t.typstSaveTemplateKeptPageData
      kept.push({ kind: 'data', text: line.replace('{fields}', fields).replace('{samples}', samples) })
   }

   const leftOut: string[] = [t.typstSaveTemplateLeftTitle]
   if (summary.slotCount > 0) leftOut.push(t.typstSaveTemplateLeftSlots)
   if (!withText) {
      leftOut.unshift(counted(summary.textBlockCount, t.typstSaveTemplateLeftTextOne, t.typstSaveTemplateLeftTextMany))
      if (summary.leftOutFieldCount > 0) {
         leftOut.push(counted(summary.leftOutFieldCount, t.typstSaveTemplateLeftFieldsOne, t.typstSaveTemplateLeftFieldsMany))
      }
   }
   return { kept, leftOut }
}
