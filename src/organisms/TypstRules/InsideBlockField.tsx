/*
 * The Block panel's "Inside this block": the rules of the rows, cells, chips and ranges of text of the selected
 * node, under one header per target named in the typographer's words with its indicator chip. A header of a
 * row or a cell opens the table window; one of a chip or a range opens its first rule.
 */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { Database, Grid2x2, Table, TextSelect } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'

// -- Lib Imports --
import { innerTargetGroups, targetLabel } from '../../lib/typst/rules/ruleTargets'

// -- Component Imports --
import { RuleIndicator } from '../../molecules/RuleIndicator'
import { RuleCardList } from './RuleCardList'

// -- Type Imports --
import type { RuleTarget } from '../../lib/typst/model/ruleSites'
import type { FlowNode } from '../../lib/typst/model/types'

function targetIcon(target: RuleTarget): ReactNode {
   switch (target.kind) {
      case 'rows':  return <Table size={12} />
      case 'cell':  return <Grid2x2 size={12} />
      case 'chip':  return <Database size={12} />
      default:      return <TextSelect size={12} />
   }
}

export function InsideBlockField({ node }: { node: FlowNode }) {
   const { t } = useLang()
   const editing = useTypstEditing()
   const actions = useRuleActions()
   const groups = innerTargetGroups(node)
   if (groups.length === 0) return null

   function reveal(target: RuleTarget, anchorRect: DOMRect): void {
      if (target.kind === 'rows' || target.kind === 'cell') {
         editing.openEditor({ nodeId: target.nodeId, anchorRect })
         return
      }
      const first = groups.find(group => JSON.stringify(group.site.target) === JSON.stringify(target))?.entries[0]
      if (first !== undefined) actions.openRule({ kind: 'target', target }, first.part, anchorRect)
   }

   return (
      <div className="flex flex-col gap-1">
         <span className="text-[0.68rem] font-medium uppercase tracking-wide text-muted/60">{t.typstRulesInside}</span>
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
      </div>
   )
}
