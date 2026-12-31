/*
 * A master's page setup: its `#set page` rule, the geometry literal, then its header, footer, background and
 * foreground as page content. Each region joins the master's every-page list with its first-page list on document
 * page one and its following-pages list on every page after it. The project layout writes each list to its own
 * side file, `/master/<master>/<scope>/<region>.typ`, and each region argument is a `context` closure including
 * them: the rule's arguments stay byte-identical across any edit inside a region, so such an edit lays out only
 * that region again, not every page of the flow. The standalone layout writes the lists in place, in one source.
 * A side file sees none of the main source's bindings, so it imports the modules its content calls. In a document
 * holding a flow item of the main flow, every page rule ends its background with the flow items behind the text
 * and its foreground with those in front of it, above the master's own items: a switch to another master draws
 * them too.
 */

// -- Type Imports --
import type { FlowNode, PageMaster, PlacedNode, TypstStyles } from './model/types'
import type { SourceWriter } from './sourceWriter'
import type { FlowEmitContext } from './emitNode'

// -- Utils Imports --
import { bandFitOf } from './bandFit'
import { BODY_TEXT_SIZE_PT, pageGeometryArguments } from './documintStyle'
import { typstStringLiteral } from './inlineTypst'
import { customStyleIdsIn } from './model/customStyles'
import { walkNodes } from './model/nodeIndex'
import { isHeading } from './model/placedAnchors'
import { pathSegmentOf, usesShrinkFit, writeFlowSequence } from './emitNode'
import { PRESS_IMPORT } from './pressEmit'
import { namesLineColor } from './tableLinesEmit'
import { ACCENT_BAR, FLOW_ITEMS_BEHIND, FLOW_ITEMS_FRONT, TEMPLATE_IMPORT } from './templateModule'

// #############
// # CONSTANTS #
// #############

// Document page one, whatever the page numbering reads there.
const FIRST_PAGE_TEST = 'here().page() == 1'
const FOLLOWING_PAGE_TEST = 'here().page() > 1'

// #########
// # TYPES #
// #########

/** Which pages a list of a master prints on. */
type MasterScope = 'every' | 'first' | 'following'

/** A region of the page a master fills. */
type PageRegion = 'header' | 'footer' | 'background' | 'foreground'

/** One region's three lists; an absent or empty list prints nothing. */
interface RegionLists {
   every:      readonly FlowNode[] | undefined
   first:      readonly FlowNode[] | undefined
   following:  readonly FlowNode[] | undefined
}

/** One statement of a region's code. It needs a `context` closure when it reads the page it prints on, or
 *  includes a side file, which the closure then reads once per page instead of once for the rule. */
interface RegionStatement {
   write:        (writer: SourceWriter) => void
   needsContext: boolean
}

// ###########
// # HELPERS #
// ###########

/** The side-file path of one list of a master. */
export function masterFilePath(masterId: string, scope: MasterScope, region: PageRegion): string {
   return `/master/${pathSegmentOf(masterId)}/${scope}/${region}.typ`
}

function isWritten(list: readonly FlowNode[] | undefined): list is readonly FlowNode[] {
   return list !== undefined && list.length > 0
}

function onLayer(items: readonly PlacedNode[] | undefined, background: boolean): PlacedNode[] | undefined {
   return items?.filter(item => (item.layer === 'background') === background)
}

/** Whether a color set anywhere in `value` is the accent: a block's, a word's, a row's, a divider's or a rule's. */
function holdsAccent(value: unknown): boolean {
   if (typeof value !== 'object' || value === null) return false
   return Object.entries(value).some(([key, held]) => (key === 'color' && held === 'accent') || holdsAccent(held))
}

/** Whether a list prints in a color only the template module binds. A title writes the color of the Title style in
 *  its own place; every other named style prints through a rule of the main source. */
function namesTemplateColor(nodes: readonly FlowNode[], styles: TypstStyles): boolean {
   const hasAccentTitles = styles.named?.title?.color === 'accent'
   let drawsLines = false
   let holdsAccentTitle = false
   walkNodes(nodes, { kind: 'flow' }, [], 'flow', ({ node }) => {
      if (node.kind === 'block' && node.type === 'table' && namesLineColor(node)) drawsLines = true
      if (hasAccentTitles && node.kind === 'title') holdsAccentTitle = true
   })
   return drawsLines || holdsAccentTitle || holdsAccent(nodes)
}

/** The imports opening a master side file: the template module when a placed item in it shrinks its text, a
 *  paragraph prints in a style or a color is one of the module's, the data helpers in a document with a Press. */
function sideFileImports(nodes: readonly FlowNode[], context: FlowEmitContext): string {
   const isStyled = [...customStyleIdsIn(nodes)].some(styleId => context.paragraphStyles?.has(styleId) === true)
   const imports = [
      ...(isStyled || usesShrinkFit(nodes) || namesTemplateColor(nodes, context.styles) ? [TEMPLATE_IMPORT] : []),
      ...(context.press === undefined ? [] : [PRESS_IMPORT]),
   ]
   return imports.map(line => `${line}\n`).join('')
}

/** The statement printing one list: an include of its side file in the project layout, written once however
 *  often the master is switched to, or the list in place as content. */
function listStatement(master: PageMaster, scope: MasterScope, region: PageRegion, nodes: readonly FlowNode[], context: FlowEmitContext): RegionStatement {
   if (context.layout === 'standalone') {
      return {
         write: writer => {
            writer.syntax('[')
            writeFlowSequence(writer, nodes, context)
            writer.syntax(']')
         },
         needsContext: false,
      }
   }
   const path = masterFilePath(master.id, scope, region)
   return {
      write: writer => {
         if (!writer.hasSideFile(path)) {
            writer.sideFile(path, file => {
               file.owned('template', owned => owned.syntax(sideFileImports(nodes, context)))
               writeFlowSequence(file, nodes, context)
            })
         }
         writer.syntax(`include ${typstStringLiteral(path)}`)
      },
      needsContext: true,
   }
}

/** Writes a statement as a branch of an `if`: an include inside braces, content as it is. */
function writeBranch(writer: SourceWriter, statement: RegionStatement): void {
   if (!statement.needsContext) {
      statement.write(writer)
      return
   }
   writer.syntax('{ ')
   statement.write(writer)
   writer.syntax(' }')
}

/** The statement printing the first-page list on page one and the following-pages list after it, or null when
 *  both are empty. */
function scopedStatement(first: RegionStatement | null, following: RegionStatement | null): RegionStatement | null {
   const shown = first ?? following
   if (shown === null) return null
   return {
      write: writer => {
         writer.syntax(`if ${first === null ? FOLLOWING_PAGE_TEST : FIRST_PAGE_TEST} `)
         writeBranch(writer, shown)
         if (first !== null && following !== null) {
            writer.syntax(' else ')
            writeBranch(writer, following)
         }
      },
      needsContext: true,
   }
}

/** A statement written as it is, which reads nothing of its page itself. */
function fixedStatement(code: string): RegionStatement {
   return { write: writer => writer.syntax(code), needsContext: false }
}

// A heading of a page template prints on every page, so a table of contents leaves it out; its PDF bookmarks stay.
const UNLISTED_HEADINGS = 'set heading(outlined: false, bookmarked: true)'

function holdsHeading(nodes: readonly FlowNode[]): boolean {
   let found = false
   walkNodes(nodes, { kind: 'flow' }, [], 'flow', ({ node }) => { if (isHeading(node)) found = true })
   return found
}

/** One region argument of the page rule, or nothing when the region prints nothing: `opening` then the master's
 *  lists then `closing`. A single statement stands alone, several join in one code block; the region is a
 *  `context` closure when a statement reads its page. */
function writeRegion(
   writer:  SourceWriter,
   master:  PageMaster,
   region:  PageRegion,
   lists:   RegionLists,
   context: FlowEmitContext,
   opening: string | null,
   closing: string | null,
): void {
   const statement = (scope: MasterScope, nodes: readonly FlowNode[] | undefined): RegionStatement | null => (
      isWritten(nodes) ? listStatement(master, scope, region, nodes, context) : null
   )
   const every = statement('every', lists.every)
   const scoped = scopedStatement(statement('first', lists.first), statement('following', lists.following))
   const isListed = context.listsHeadings === true && holdsHeading([...lists.every ?? [], ...lists.first ?? [], ...lists.following ?? []])
   const statements: RegionStatement[] = [
      ...(isListed ? [fixedStatement(UNLISTED_HEADINGS)] : []),
      ...(opening === null ? [] : [fixedStatement(opening)]),
      ...(every === null ? [] : [every]),
      ...(scoped === null ? [] : [scoped]),
      ...(closing === null ? [] : [fixedStatement(closing)]),
   ]
   if (statements.length === 0) return
   writer.syntax(`, ${region}: `)
   if (statements.some(candidate => candidate.needsContext)) writer.syntax('context ')
   if (statements.length === 1) {
      statements[0].write(writer)
      return
   }
   writer.syntax('{ ')
   statements.forEach((candidate, index) => {
      if (index > 0) writer.syntax('; ')
      candidate.write(writer)
   })
   writer.syntax(' }')
}

// ##############
// # PUBLIC API #
// ##############

/** A master's `#set page` rule: its geometry, then its header, footer and page items as page content, then the
 *  flow items of the page on their layers. The header and footer keep to the room Typst gives them (bandFit.ts).
 *  The Documint look draws its accent bar behind every page. */
export function writePageSetup(writer: SourceWriter, master: PageMaster, flowContext: FlowEmitContext): void {
   const context: FlowEmitContext = { ...flowContext, repeatsOnPages: true }
   const { first, following } = master
   const flowItems = context.pageFlowItems === true
   const emPt = context.styles.text?.sizePt ?? BODY_TEXT_SIZE_PT
   const header: FlowEmitContext = { ...context, band: bandFitOf(master, 'header', emPt) }
   const footer: FlowEmitContext = { ...context, band: bandFitOf(master, 'footer', emPt) }
   writer.syntax(`#set page(${pageGeometryArguments(master, context.colors.pageFill)}`)
   writeRegion(writer, master, 'header', { every: master.header, first: first?.header, following: following?.header }, header, null, null)
   writeRegion(writer, master, 'footer', { every: master.footer, first: first?.footer, following: following?.footer }, footer, null, null)
   writeRegion(writer, master, 'background', {
      every:     onLayer(master.items, true),
      first:     onLayer(first?.items, true),
      following: onLayer(following?.items, true),
   }, context, context.styles.base === 'documint' ? ACCENT_BAR : null, flowItems ? FLOW_ITEMS_BEHIND : null)
   writeRegion(writer, master, 'foreground', {
      every:     onLayer(master.items, false),
      first:     onLayer(first?.items, false),
      following: onLayer(following?.items, false),
   }, context, null, flowItems ? FLOW_ITEMS_FRONT : null)
   writer.syntax(')')
}
