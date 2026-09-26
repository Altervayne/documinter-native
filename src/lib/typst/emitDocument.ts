/*
 * The Typst document emitter: a TypstDocument to Typst source, its side files and its source map, all written
 * through one SourceWriter. A preamble (styles, the data layer of a document with a Press, then the first
 * master's page setup with its header, footer and placed items), then the main flow. Pure and deterministic.
 * The preview and the PDF compile the project
 * layout (equations and raw sources in side files, rasters named by asset path) and differ only by the
 * quarantine stand-ins the preview passes; the .typ export is the standalone layout of the same document.
 */

// -- Type Imports --
import type { BlockNode, FlowNode, NodeId, PageMaster, PlacedNode, PressLayer, TypstDocument } from './model/types'
import type { QuarantinedNode, TypstAssetMode, TypstSourceLayout } from './emitBlock'
import type { FlowEmitContext, PageNumberWords } from './emitNode'
import type { PressDataForm, PressEmitter, PressUses } from './pressEmit'
import type { RuleSite } from './model/ruleSites'

// -- Utils Imports --
import { collectTableSources } from '../graphTableData'
import { SourceWriter, type WrittenSource } from './sourceWriter'
import { ACCENT_BAR, DEFAULT_ACCENT, documentPreamble, pageGeometryArguments, resolveColors } from './documintStyle'
import { writeFlowSequence } from './emitNode'
import { typstExportHeader, typstExportSlug } from './exportHeader'
import { leafAsBlock } from './model/leafBlock'
import { walkDocument, walkNodes } from './model/nodeIndex'
import { activeSampleJson } from './model/pressData'
import { documentRuleSites, nodeRuleSites } from './model/ruleSites'
import { DATA_FILE, PRESS_FILE, PRESS_IMPORT, pressEmission, pressLocale, pressPreamble } from './pressEmit'

export type { QuarantinedNode, QuarantineErrorPanel, TypstAssetMode, TypstSourceLayout } from './emitBlock'
export type { PageNumberWords } from './emitNode'

// ###########
// # OPTIONS #
// ###########

/** What the document emitter reads from outside the payload: the envelope title, theme and accent, and the
 *  localized words the page carries (page numbers, the missing-image box). */
export interface TypstEnvelope {
   title:        string
   docTheme:     'light' | 'dark'
   docAccent:    string
   pageWords?:   PageNumberWords
   missingImage?: string
}

export interface TypstEmitOptions {
   /** 'standalone' (the default) writes one self-contained source; 'project' puts each Typst equation and
    *  each raw source in its own side file. */
   layout?:       TypstSourceLayout
   /** Nodes held out of the flow because they fail to compile, keyed by node id, each emitted as its
    *  stand-in. */
   quarantine?:   ReadonlyMap<NodeId, QuarantinedNode>
   /** How a plain raster carries its bytes: 'inline' (the default) embeds them; 'table' names the path
    *  `assetPathFor` gives it, for a compiler that holds the bytes. */
   assetMode?:    TypstAssetMode
   /** Read in 'table' mode: the path the compiler holds an image data URL under, or null to embed it inline. */
   assetPathFor?: (dataUrl: string) => string | null
   /** The file a rendered figure's SVG is written to, or null to embed it. Absent embeds every figure. */
   figurePathFor?: (svg: string) => string | null
   /** The standalone layout's default data for a document with a Press: 'embedded' (the default) writes the
    *  active sample into the source, 'file' reads data.json beside it. The project layout always puts the
    *  helpers in /press.typ and the active sample in /data.json. */
   pressData?:    PressDataForm
}

const DEFAULT_PAGE_WORDS: PageNumberWords = { page: 'Page', of: 'of' }
const DEFAULT_MISSING_IMAGE = 'Missing image'

/** The options of a compiled source (the preview and the PDF): the project layout and the asset table. Both
 *  compile paths build their options here, so their sources only differ by the stand-ins in `quarantine`. */
export function projectEmitOptions(
   assetPathFor: (dataUrl: string) => string | null,
   quarantine?:  ReadonlyMap<NodeId, QuarantinedNode>,
): TypstEmitOptions {
   return { layout: 'project', assetMode: 'table', assetPathFor, quarantine }
}

// ##############
// # PAGE SETUP #
// ##############

/** One region of a master as page content: its every-page nodes, then, when the master scopes any, the first
 *  page's on page one and the following pages' after it. */
function writeRegion(
   writer:    SourceWriter,
   name:      string,
   every:     readonly FlowNode[] | undefined,
   first:     readonly FlowNode[] | undefined,
   following: readonly FlowNode[] | undefined,
   context:   FlowEmitContext,
   extra:     string = '',
): void {
   const everyNodes = every ?? []
   const isScoped = first !== undefined || following !== undefined
   if (everyNodes.length === 0 && !isScoped && extra === '') return
   writer.syntax(`, ${name}: `)
   if (isScoped) {
      writer.syntax('context if counter(page).get().first() == 1 [')
      writer.syntax(extra)
      writeFlowSequence(writer, [...everyNodes, ...first ?? []], context)
      writer.syntax('] else [')
      writer.syntax(extra)
      writeFlowSequence(writer, [...everyNodes, ...following ?? []], context)
      writer.syntax(']')
      return
   }
   writer.syntax('[')
   writer.syntax(extra)
   writeFlowSequence(writer, everyNodes, context)
   writer.syntax(']')
}

function onLayer(items: readonly PlacedNode[] | undefined, background: boolean): PlacedNode[] | undefined {
   return items?.filter(item => (item.layer === 'background') === background)
}

/** A master's `#set page` rule: its geometry, then its header, footer and placed items as page content. The
 *  Documint look draws its accent bar behind every page. */
function writePageSetup(writer: SourceWriter, master: PageMaster, context: FlowEmitContext): void {
   const { first, following } = master
   writer.syntax(`#set page(${pageGeometryArguments(master, context.colors.pageFill)}`)
   writeRegion(writer, 'header', master.header, first?.header, following?.header, context)
   writeRegion(writer, 'footer', master.footer, first?.footer, following?.footer, context)
   writeRegion(writer, 'background', onLayer(master.items, true), onLayer(first?.items, true), onLayer(following?.items, true), context,
      context.styles.base === 'documint' ? `#${ACCENT_BAR}` : '')
   writeRegion(writer, 'foreground', onLayer(master.items, false), onLayer(first?.items, false), onLayer(following?.items, false), context)
   writer.syntax(')')
}

// ##############
// # PUBLIC API #
// ##############

/** The data layer of the preamble, for a document with a Press, written before the page setup since a header or
 *  a footer may hold chips and rules. The project layout puts the binding, the helpers and the named conditions
 *  in /press.typ, imported here, and the active sample in /data.json; the standalone layout writes them inline. */
function writePressPreamble(writer: SourceWriter, document: TypstDocument, press: PressLayer, uses: PressUses, layout: TypstSourceLayout, data: PressDataForm): void {
   const sampleJson = activeSampleJson(press)
   const helpers = pressPreamble({
      locale: pressLocale(document.styles),
      data:   layout === 'project' ? 'file' : data,
      sampleJson,
      uses,
   })
   if (layout === 'standalone') {
      writer.syntax(helpers)
      return
   }
   writer.sideFile(PRESS_FILE, file => file.owned('template', owned => owned.syntax(helpers)))
   writer.sideFile(DATA_FILE, file => file.syntax(sampleJson))
   writer.syntax(`${PRESS_IMPORT}\n`)
}

/** The rule sites of the document and of the last good versions written in place of quarantined nodes, whose
 *  rules need their conditions defined too. */
function emittedRuleSites(document: TypstDocument, quarantine: ReadonlyMap<NodeId, QuarantinedNode> | undefined): RuleSite[] {
   const sites = documentRuleSites(document)
   for (const quarantined of quarantine?.values() ?? []) {
      if (quarantined.kind === 'lastGood') walkNodes([quarantined.node], { kind: 'flow' }, [], 'flow', ({ node }) => { sites.push(...nodeRuleSites(node)) })
   }
   return sites
}

/** The document as Typst source plus its side files and source map. */
export function emitTypstDocument(document: TypstDocument, envelope: TypstEnvelope, options: TypstEmitOptions = {}): WrittenSource {
   const colors = resolveColors(envelope.docTheme)
   const leaves: BlockNode[] = []
   walkDocument(document, ({ node }) => { if (node.kind === 'block') leaves.push(node) })
   const layout = options.layout ?? 'standalone'
   const emission = document.press === undefined ? null : pressEmission(document, document.press, emittedRuleSites(document, options.quarantine))
   const press: PressEmitter | undefined = emission?.emitter
   const context: FlowEmitContext = {
      colors,
      docTheme:       envelope.docTheme,
      tables:         collectTableSources(leaves.map(leaf => leafAsBlock(leaf, document.assets))),
      layout,
      assetMode:      options.assetMode,
      assetPathFor:   options.assetPathFor,
      figurePathFor:  options.figurePathFor,
      quarantine:     options.quarantine,
      press,
      assets:         document.assets,
      styles:         document.styles,
      masters:        document.masters,
      pageWords:      envelope.pageWords ?? DEFAULT_PAGE_WORDS,
      missingImage:   envelope.missingImage ?? DEFAULT_MISSING_IMAGE,
      writePageSetup: (target, master) => writePageSetup(target, master, context),
   }
   const writer = new SourceWriter()

   writer.owned('template', preamble => {
      preamble.syntax(documentPreamble({
         title:  envelope.title,
         styles: document.styles,
         colors,
         accent: envelope.docAccent || DEFAULT_ACCENT,
      }).join('\n'))
      preamble.syntax('\n')
      if (document.press !== undefined && emission !== null) writePressPreamble(preamble, document, document.press, emission.uses, layout, options.pressData ?? 'embedded')
      if (document.preamble !== undefined && document.preamble.trim() !== '') {
         preamble.syntax(document.preamble)
         preamble.syntax('\n')
      }
   })
   // The first master's page setup holds nodes (header and footer content), so it is written outside the
   // template-owned range: its nodes stay selectable.
   writePageSetup(writer, document.masters[0], context)
   writer.syntax('\n')

   writeFlowSequence(writer, document.flow, context, '\n')
   writer.syntax('\n')
   return writer.finish()
}

/** The document as one self-contained Typst source, the Single .typ export: the standalone layout under a
 *  header naming the fonts it expects, which cannot travel with it. A document with a Press carries its active
 *  sample as the default data, so it compiles alone. `quarantine` holds the nodes the export leaves out. */
export function typstDocumentSource(
   document:    TypstDocument,
   envelope:    TypstEnvelope,
   quarantine?: ReadonlyMap<NodeId, QuarantinedNode>,
): string {
   const header = typstExportHeader(document, typstExportSlug(envelope.title), null)
   return header + emitTypstDocument(document, envelope, { layout: 'standalone', quarantine }).main
}
