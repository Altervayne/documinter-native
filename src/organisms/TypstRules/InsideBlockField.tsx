/*
 * The Block panel's "Inside this block": the rules of the rows, cells, chips and ranges of text of the selected
 * node, under one header per target named in the typographer's words with its indicator chip. A header of a
 * row or a cell opens the table window; one of a chip or a range opens its first rule. A placed item holding one
 * text block lists that block first, as a target of its own: its header shows its visibility, and opens its
 * Visibility and Style rules under it, so the item and its text speak in one section. A Repeat or a repeated grid
 * row lists the blocks of its template that carry rules, each selecting its block in the template.
 */

// -- React Imports --
import { useState } from 'react'
import type { ReactNode } from 'react'

// -- Icon Imports --
import { Database, Grid2x2, Table, TextSelect } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'

// -- Lib Imports --
import { kindOfNode } from '../../lib/typst/blockKinds'
import { loneTextBlockOf } from '../../lib/typst/model/placedName'
import { holdsTemplate } from '../../lib/typst/model/repeatPlacement'
import { innerTargetGroups, nodeLabel, nodeRuleEntries, targetLabel, templateRuleNodes } from '../../lib/typst/rules/ruleTargets'

// -- Component Imports --
import { TypstBlockIcon } from '../../atoms/TypstBlockIcon'
import { RuleIndicator } from '../../molecules/RuleIndicator'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { RuleCardList } from './RuleCardList'
import { StyleRulesField } from './StyleRulesField'
import { VisibilityField } from './VisibilityField'

// -- Type Imports --
import type { RuleTarget } from '../../lib/typst/model/ruleSites'
import type { BlockNode, FlowNode } from '../../lib/typst/model/types'
import type { T } from '../../lib/i18n'

function targetIcon(target: RuleTarget): ReactNode {
   switch (target.kind) {
      case 'rows':  return <Table size={12} />
      case 'cell':  return <Grid2x2 size={12} />
      case 'chip':  return <Database size={12} />
      default:      return <TextSelect size={12} />
   }
}

function visibilityWord(block: BlockNode, t: T): string {
   switch (block.rules?.visibility?.mode) {
      case 'showWhen': return t.typstShowWhen
      case 'hideWhen': return t.typstHideWhen
      default:         return t.typstShowAlways
   }
}

export function InsideBlockField({ node }: { node: FlowNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = useRuleActions()
   const lone = loneTextBlockOf(node)
   const groups = [...innerTargetGroups(editing.document, node), ...(lone === null ? [] : innerTargetGroups(editing.document, lone))]
   const templateNodes = holdsTemplate(node) ? templateRuleNodes(editing.document, node) : []
   if (groups.length === 0 && lone === null && templateNodes.length === 0) return null

   function reveal(target: RuleTarget, anchorRect: DOMRect): void {
      if (target.kind === 'rows' || target.kind === 'cell') {
         editing.openEditor({ nodeId: target.nodeId, anchorRect })
         return
      }
      const first = groups.find(group => JSON.stringify(group.site.target) === JSON.stringify(target))?.entries[0]
      if (first !== undefined) actions.openRule({ kind: 'target', target }, first.part, anchorRect)
   }

   return (
      <TypstInspectorField label={t.typstRulesInside}>
         {lone !== null && <LoneBlockTarget key={lone.id} block={lone} />}
         {templateNodes.map(({ node: inner, entries }) => (
            <div key={inner.id} className="inside-group" data-inside-template={inner.id}>
               <button type="button" className="inside-target" onClick={() => editing.select(inner.id)}>
                  <span className="shrink-0 text-muted"><TypstBlockIcon kind={kindOfNode(inner)} size={12} /></span>
                  <span className="inside-target-label">{nodeLabel(inner, t)}</span>
                  <RuleIndicator entries={entries} />
               </button>
            </div>
         ))}
         {groups.map(group => (
            <div key={JSON.stringify(group.site.target)} className="inside-group">
               <button type="button" className="inside-target" onClick={event => reveal(group.site.target, event.currentTarget.getBoundingClientRect())}>
                  <span className="shrink-0 text-muted">{targetIcon(group.site.target)}</span>
                  <span className="inside-target-label">{targetLabel(editing.document, group.site.target, t)}</span>
                  <RuleIndicator entries={group.entries} />
               </button>
               <RuleCardList entries={group.entries} />
            </div>
         ))}
      </TypstInspectorField>
   )
}

/** The text block a placed item holds alone, as a target: its header opens its own Visibility and Style rules. */
function LoneBlockTarget({ block }: { block: BlockNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const [isOpen, setIsOpen] = useState(false)
   const target = { kind: 'node', nodeId: block.id } as const
   const ownEntries = nodeRuleEntries(editing.document, block).filter(entry => entry.site.target.kind === 'node')
   return (
      <div className="inside-group" data-inside-lone={block.id}>
         <button type="button" className="inside-target" aria-expanded={isOpen} onClick={() => setIsOpen(open => !open)}>
            <span className="shrink-0 text-muted"><TypstBlockIcon kind={kindOfNode(block)} size={12} /></span>
            <span className="inside-target-label">{nodeLabel(block, t)}</span>
            <RuleIndicator entries={ownEntries} />
            <span className="ml-auto shrink-0 text-muted">{visibilityWord(block, t)}</span>
         </button>
         {isOpen && (
            <div className="flex flex-col gap-3 border-l-2 border-border pl-2.5">
               <VisibilityField target={target} />
               <StyleRulesField target={target} />
            </div>
         )}
      </div>
   )
}
