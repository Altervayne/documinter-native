/*
 * The Typst document emitter: a TypstDocument to Typst source, its side files and its source map, all written
 * through one SourceWriter. A preamble (the template module, styles, the data layer of a document with a Press,
 * then the first master's page setup with its header, footer and placed items), then the main flow, opened by
 * the first page's own content start. Pure and deterministic. The preview and the PDF compile the project layout
 * (the template module, the master lists, equations and raw sources in side files, rasters named by asset path)
 * and differ only by the quarantine stand-ins, the tables' line probes and the copy labels the preview passes; the .typ export is the standalone layout of the
 * same document, every side file written in place.
 */

// -- Type Imports --
import type { BlockNode, FlowNode, NodeId, PageMaster, PressLayer, TypstDocument } from './model/types'
import type { QuarantinedNode, TypstAssetMode, TypstSourceLayout } from './emitBlock'
import type { FlowEmitContext, PageNumberWords } from './emitNode'
import type { PressDataForm, PressEmitter, PressUses } from './pressEmit'
import type { RuleSite } from './model/ruleSites'

// -- Utils Imports --
import { collectTableSources } from '../graphTableData'
import { SourceWriter, type WrittenSource } from './sourceWriter'
import { DEFAULT_DOC_ACCENT } from '../documentTemplate'
import { resolveColors, typstLength, typstRgb, type DocumintColors } from './documintStyle'
import { writeCachedFlowSequence, type EmitCacheKey } from './emitCache'
import { holdsFlowItem, usesShrinkFit, writeFlowSequence } from './emitNode'
import { writePageSetup } from './emitPageSetup'
import { typstExportHeader, typstExportSlug } from './exportHeader'
import { customStyleIdsIn } from './model/customStyles'
import { leafAsBlock } from './model/leafBlock'
import { walkDocument, walkNodes } from './model/nodeIndex'
import { printsCaption } from './captionEmit'
import { activeSampleJson } from './model/pressData'
import { documentRuleSites, nodeRuleSites } from './model/ruleSites'
import { DATA_FILE, PRESS_FILE, PRESS_IMPORT, pressEmission, pressLocale, pressPreamble } from './pressEmit'
import { rawScopeBinding } from './rawPressScope'
import { imageFilesBinding } from './sampleImageEmit'
import { documentAccent } from './styles/accent'
import { contentsBinding, documentPreamble, flowStyleKey } from './styles/emitStyles'
import { paragraphStyleBinding, paragraphStyleNames } from './styles/paragraphStyles'
import { TEMPLATE_FILE, TEMPLATE_IMPORT, templateModuleLines, type TemplateUses } from './templateModule'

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
   /** Read in 'table' mode: the path the compiler holds an image data URL under, or null to embed it inline. The
    *  project layout also reads it for the sample images its `image-files` holds (sampleImageEmit.ts). */
   assetPathFor?: (dataUrl: string) => string | null
   /** The file a rendered figure's SVG is written to, or null to embed it. Absent embeds every figure. */
   figurePathFor?: (svg: string) => string | null
   /** The standalone layout's default data for a document with a Press: 'embedded' (the default) writes the
    *  active sample into the source, 'file' reads data.json beside it, 'input' has none. The project layout
    *  always puts the helpers in /press.typ and the active sample in /data.json. */
   pressData?:    PressDataForm
   /** The preview only: tables add transparent strokes where their lines print none, so the click map sees every
    *  column and row edge. Never set for a source that leaves the app. */
   lineProbes?:   boolean
   /** The preview only: each copy of a Repeat or a repeated grid row carries its copy label, so the click map
    *  tells the copies apart. Never set for a source that leaves the app. */
   copyLabels?:   boolean
   /** False writes every node of the main flow afresh, without reading or filling the emit cache (emitCache.ts).
    *  The source is the same either way. */
   cache?:        boolean
}

/** How a Typst document prints, whatever theme and accent its tab carries: light, on paper, in the default accent.
 *  A Documint document's Typst form keeps its own theme and accent. */
export const TYPST_DOCUMENT_LOOK: Pick<TypstEnvelope, 'docTheme' | 'docAccent'> = { docTheme: 'light', docAccent: DEFAULT_DOC_ACCENT }

const DEFAULT_PAGE_WORDS: PageNumberWords = { page: 'Page', of: 'of' }
const DEFAULT_MISSING_IMAGE = 'Missing image'

/** The options of a compiled source (the preview and the PDF): the project layout and the asset table. Both
 *  compile paths build their options here, so their sources only differ by the stand-ins in `quarantine` and the
 *  preview's line probes. */
export function projectEmitOptions(
   assetPathFor: (dataUrl: string) => string | null,
   quarantine?:  ReadonlyMap<NodeId, QuarantinedNode>,
): TypstEmitOptions {
   return { layout: 'project', assetMode: 'table', assetPathFor, quarantine }
}

/** The options of the live preview: the PDF's, with the tables' line probes and the copy labels. */
export function previewEmitOptions(
   assetPathFor: (dataUrl: string) => string | null,
   quarantine?:  ReadonlyMap<NodeId, QuarantinedNode>,
): TypstEmitOptions {
   return { ...projectEmitOptions(assetPathFor, quarantine), lineProbes: true, copyLabels: true }
}

// ############
// # TEMPLATE #
// ############

/** Every list of a master: its every-page lists, then its first-page and following-pages ones. */
function masterLists(master: PageMaster): (readonly FlowNode[])[] {
   return [master, master.first ?? {}, master.following ?? {}].flatMap(regions => [regions.header ?? [], regions.footer ?? [], regions.items ?? []])
}

/** The template helpers a document calls: the accent bar in the Documint look, the shrink helper when a placed
 *  item fits its text to its frame, the flow item helpers when `flowItems`, and the table line colors when the
 *  document holds a table. */
function templateUses(
   document: TypstDocument, leaves: readonly BlockNode[], colors: DocumintColors, flowItems: boolean, paragraphStyles: readonly string[],
): TemplateUses {
   const hasTable = leaves.some(leaf => leaf.type === 'table')
   return {
      accentBar:  document.styles.base === 'documint',
      shrinkFit:  [...document.masters.flatMap(masterLists), document.flow].some(usesShrinkFit),
      flowItems,
      tableLines: hasTable ? { text: document.styles.text?.color ?? colors.text, pageFill: colors.pageFill } : null,
      paragraphStyles,
      contentsList: holdsContents(document) ? contentsBinding(document.styles, colors) : null,
   }
}

function holdsContents(document: TypstDocument): boolean {
   return document.flow.some(node => node.kind === 'contents')
}

/** Whether the main flow holds a flow item that leaves a marker, in the document or in a last good version
 *  written in place of a quarantined node. */
function drawsFlowItems(document: TypstDocument, quarantine: ReadonlyMap<NodeId, QuarantinedNode> | undefined): boolean {
   if (holdsFlowItem(document.flow, document.press !== undefined)) return true
   return [...quarantine?.values() ?? []].some(quarantined => quarantined.kind === 'lastGood' && holdsFlowItem([quarantined.node]))
}

/** The template module: its own file imported by the main source in the project layout, its lines at the head of
 *  the preamble in the standalone layout. With `readsPress` the file imports the Press helpers its lines call. */
function writeTemplateModule(writer: SourceWriter, lines: readonly string[], layout: TypstSourceLayout, readsPress: boolean): void {
   if (layout === 'standalone') {
      writer.syntax(`${lines.join('\n')}\n`)
      return
   }
   writer.sideFile(TEMPLATE_FILE, file => file.owned('template', owned => owned.syntax(`${readsPress ? `${PRESS_IMPORT}\n` : ''}${lines.join('\n')}\n`)))
   writer.syntax(`${TEMPLATE_IMPORT}\n`)
}

/** The spacing opening the flow that moves page one's first line from the top margin to where the master starts
 *  page one's text. Page margins are fixed per page rule, so page one's own start is flow content. */
function firstContentStart(master: PageMaster): string | null {
   if (master.firstContentTop === undefined) return null
   return `#v(${typstLength(master.firstContentTop)} - ${master.margins.top}mm)`
}

// ##############
// # PUBLIC API #
// ##############

/** The data layer of the preamble, for a document with a Press, written before the page setup since a header or
 *  a footer may hold chips and rules. The project layout puts the binding, the helpers and the named conditions
 *  in /press.typ, imported here, and the active sample in /data.json; the standalone layout writes them inline,
 *  followed, when `holdsRaw`, by the binding of every name they define that the raw blocks' `eval` takes. */
function writePressPreamble(
   writer:        SourceWriter,
   document:      TypstDocument,
   press:         PressLayer,
   uses:          PressUses,
   layout:        TypstSourceLayout,
   data:          PressDataForm,
   holdsRaw:      boolean,
   assetPathFor?: (dataUrl: string) => string | null,
): void {
   const sampleJson = activeSampleJson(press)
   const imageForm = layout === 'project' ? 'preview' : data === 'embedded' ? 'embedded' : 'folder'
   const helpers = pressPreamble({
      locale: pressLocale(document.styles),
      data:   layout === 'project' ? 'file' : data,
      sampleJson,
      uses,
      images: uses.images ? { files: imageFilesBinding(press, document.assets, imageForm, assetPathFor), reading: imageForm === 'preview' ? 'preview' : data === 'embedded' ? 'embedded' : 'folder' } : undefined,
   })
   if (layout === 'standalone') {
      writer.syntax(holdsRaw ? `${helpers}\n${rawScopeBinding(helpers)}` : helpers)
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

/** Whether something can justify a leaf from above: Body, or a raw preamble naming justification. */
function mayJustify(document: TypstDocument): boolean {
   return document.styles.text?.justify === true || document.preamble?.includes('justify') === true
}

/** Everything a node of the main flow reads outside itself, for the emit cache: the envelope's theme and words, the
 *  options a node reads, what it reads of the document's styles, its masters, assets and data layer, the condition names its tests
 *  write and whether the pages draw flow items. The asset and figure resolvers are checked by their answers; the
 *  table catalog and the quarantine are left out, since a node reading them is never cached. */
function emitCacheKey(
   document:  TypstDocument,
   envelope:  TypstEnvelope,
   options:   TypstEmitOptions,
   names:     string | null,
   flowItems: boolean,
   functions: ReadonlyMap<string, string>,
): EmitCacheKey {
   const pageWords = envelope.pageWords ?? DEFAULT_PAGE_WORDS
   return [
      envelope.docTheme, pageWords.page, pageWords.of, envelope.missingImage ?? DEFAULT_MISSING_IMAGE,
      options.layout ?? 'standalone', options.assetMode, options.lineProbes, options.copyLabels, mayJustify(document),
      flowStyleKey(document.styles, resolveColors(envelope.docTheme), functions), document.masters, document.assets, document.press, names, flowItems,
   ]
}

/** The last good versions written in place of quarantined nodes. */
function lastGoodNodes(quarantine: ReadonlyMap<NodeId, QuarantinedNode> | undefined): FlowNode[] {
   return [...quarantine?.values() ?? []].flatMap(quarantined => (quarantined.kind === 'lastGood' ? [quarantined.node] : []))
}

/** What the main flow was written with, so one of its nodes can be written again alone (bundlePatch.ts): the flow's
 *  context, the emit cache key parts, and whether the document holds a graph, which reads the text of other nodes
 *  (every table). */
export interface FlowEmission {
   context:  FlowEmitContext
   parts:    EmitCacheKey
   hasGraph: boolean
}

/** The document as Typst source plus its side files and source map. */
export function emitTypstDocument(document: TypstDocument, envelope: TypstEnvelope, options: TypstEmitOptions = {}): WrittenSource {
   return emitTypstDocumentWithFlow(document, envelope, options).written
}

/** emitTypstDocument, with what its main flow was written with; `flow` is null when the flow was written without
 *  the emit cache. */
export function emitTypstDocumentWithFlow(
   document: TypstDocument, envelope: TypstEnvelope, options: TypstEmitOptions = {},
): { written: WrittenSource; flow: FlowEmission | null } {
   const colors = resolveColors(envelope.docTheme)
   const leaves: BlockNode[] = []
   let holdsRaw = false
   walkDocument(document, ({ node }) => {
      if (node.kind === 'block') leaves.push(node)
      if (node.kind === 'raw') holdsRaw = true
   })
   const layout = options.layout ?? 'standalone'
   const emission = document.press === undefined ? null : pressEmission(document, document.press, emittedRuleSites(document, options.quarantine), lastGoodNodes(options.quarantine))
   const press: PressEmitter | undefined = emission?.emitter
   const flowItems = drawsFlowItems(document, options.quarantine)
   // A condition of the same name is imported after the template module, and would hide the style.
   const paragraphStyles = paragraphStyleNames(document.styles, emission?.uses.conditions.map(condition => condition.name))
   const stylesInUse = customStyleIdsIn([...leaves, ...lastGoodNodes(options.quarantine)])
   const styleBindings = (document.styles.custom ?? []).flatMap(style => {
      const name = paragraphStyles.get(style.id)
      return name === undefined || !stylesInUse.has(style.id) ? [] : [paragraphStyleBinding(document.styles, style, name, colors)]
   })
   const context: FlowEmitContext = {
      colors,
      docTheme:       envelope.docTheme,
      justifiedAbove: mayJustify(document),
      tables:         collectTableSources(leaves.filter(leaf => leaf.type === 'table').map(leaf => leafAsBlock(leaf, document.assets))),
      layout,
      assetMode:      options.assetMode,
      assetPathFor:   options.assetPathFor,
      figurePathFor:  options.figurePathFor,
      quarantine:     options.quarantine,
      lineProbes:     options.lineProbes,
      copyLabels:     options.copyLabels,
      press,
      assets:         document.assets,
      styles:         document.styles,
      paragraphStyles,
      masters:        document.masters,
      pageWords:      envelope.pageWords ?? DEFAULT_PAGE_WORDS,
      missingImage:   envelope.missingImage ?? DEFAULT_MISSING_IMAGE,
      writePageSetup: (target, master) => writePageSetup(target, master, context),
      pageFlowItems:  flowItems,
      listsHeadings:  holdsContents(document),
   }
   let hasCaption = leaves.some(printsCaption)
   walkNodes(lastGoodNodes(options.quarantine), { kind: 'flow' }, [], 'flow', ({ node }) => { hasCaption ||= printsCaption(node) })
   const writer = new SourceWriter()

   const ownAccent = typstRgb(documentAccent(document.styles, envelope.docAccent))
   const accentPath = document.styles.from?.accent
   const boundAccent = accentPath === undefined ? null : press?.color(accentPath, null, ownAccent, 'accent') ?? null
   const templateLines = templateModuleLines(boundAccent ?? ownAccent, templateUses(document, leaves, colors, flowItems, styleBindings))
   writer.owned('template', preamble => {
      const writePress = (): void => {
         if (document.press !== undefined && emission !== null) writePressPreamble(preamble, document, document.press, emission.uses, layout, options.pressData ?? 'embedded', holdsRaw, options.assetPathFor)
      }
      // An accent read from the data calls the Press helpers, which the standalone layout writes in the same file.
      const pressFirst = boundAccent !== null && layout === 'standalone'
      if (pressFirst) writePress()
      writeTemplateModule(preamble, templateLines, layout, boundAccent !== null)
      preamble.syntax(documentPreamble({ title: envelope.title, styles: document.styles, colors, hasQuote: leaves.some(leaf => leaf.type === 'quote'), hasCaption }).join('\n'))
      preamble.syntax('\n')
      if (!pressFirst) writePress()
      if (document.preamble !== undefined && document.preamble.trim() !== '') {
         preamble.syntax(document.preamble)
         preamble.syntax('\n')
      }
   })
   // The first master's page setup holds nodes (header and footer content), so it is written outside the
   // template-owned range: its nodes stay selectable.
   writePageSetup(writer, document.masters[0], context)
   writer.syntax('\n')
   const contentStart = firstContentStart(document.masters[0])
   if (contentStart !== null) writer.owned('template', start => start.syntax(`${contentStart}\n`))

   const mainFlow: FlowEmitContext = { ...context, flowItemMarkers: true }
   let flow: FlowEmission | null = null
   if (options.cache === false) writeFlowSequence(writer, document.flow, mainFlow, '\n')
   else {
      const parts = emitCacheKey(document, envelope, options, emission?.names ?? null, flowItems, paragraphStyles)
      writeCachedFlowSequence(writer, document.flow, mainFlow, parts, '\n')
      flow = { context: mainFlow, parts, hasGraph: leaves.some(leaf => leaf.type === 'graph') }
   }
   writer.syntax('\n')
   return { written: writer.finish(), flow }
}

/** The document as one self-contained Typst source, the Single .typ export: the standalone layout under a
 *  header naming the fonts it expects, which cannot travel with it. A document with a Press carries its active
 *  sample as the default data, so it compiles alone, unless `includeSample` is false: it then reads only the file
 *  `--input data=` names. `quarantine` holds the nodes the export leaves out. */
export function typstDocumentSource(
   document:      TypstDocument,
   envelope:      TypstEnvelope,
   quarantine?:   ReadonlyMap<NodeId, QuarantinedNode>,
   includeSample: boolean = true,
): string {
   const pressData = includeSample ? 'embedded' : 'input'
   const header = typstExportHeader(document, typstExportSlug(envelope.title), null, pressData)
   return header + emitTypstDocument(document, envelope, { layout: 'standalone', quarantine, pressData }).main
}
