/*
 * The field picker of the two-click path, opened by Show when or Hide when on a target with no condition, from
 * the Block panel, a row's gutter, a cell's handle or a chip: picking a field sets "has a value" and the picker
 * closes, no window. Escape or a press outside leaves the target as it was, and so does a row or a column added to
 * or taken from the table holding the target by index.
 */

// -- React Imports --
import { useEffect, useState } from 'react'

// -- Context / Hook Imports --
import { useRuleBuilder } from '../../contexts/ruleBuilder'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'
import { useRuleFieldChoices } from '../../hooks/useRuleFieldChoices'

// -- Lib Imports --
import { tableShapeKey } from '../../lib/typst/model/tableShape'
import { indexedTableOf, subjectSite } from '../../lib/typst/rules/ruleSubject'

// -- Component Imports --
import { RuleFieldPicker } from '../../molecules/RuleFieldPicker'
import { FloatingWindowBoundary } from '../errors/FloatingWindowBoundary'

// -- Type Imports --
import type { VisibilityPickerRequest } from '../../contexts/ruleBuilder'
import type { RuleSite } from '../../lib/typst/model/ruleSites'

export function VisibilityPicker() {
   const request = useRuleBuilder().visibilityPicker
   return request === null ? null : <VisibilityPickerOn request={request} />
}

/** The picker of a request, while its subject is still in the document. */
function VisibilityPickerOn({ request }: { request: VisibilityPickerRequest }) {
   const builder = useRuleBuilder()
   const { document } = useTypstEditing()
   const site = subjectSite(document, request.subject)
   if (site === null) return null
   return (
      <FloatingWindowBoundary operation="render.typst-press" surface="typst-press" onClose={builder.closeVisibilityPicker}>
         <OpenVisibilityPicker key={`${request.mode}:${JSON.stringify(request.subject)}`} request={request} site={site} />
      </FloatingWindowBoundary>
   )
}

function OpenVisibilityPicker({ request, site }: { request: VisibilityPickerRequest; site: RuleSite }) {
   const builder = useRuleBuilder()
   const { document } = useTypstEditing()
   const actions = useRuleActions()
   const choices = useRuleFieldChoices(site.visibilityScope)
   const [indexed] = useState(() => {
      const tableId = indexedTableOf(request.subject)
      return tableId === null ? null : { tableId, shape: tableShapeKey(document, tableId) }
   })
   const isReshaped = indexed !== null && tableShapeKey(document, indexed.tableId) !== indexed.shape
   const { closeVisibilityPicker } = builder
   useEffect(() => { if (isReshaped) closeVisibilityPicker() }, [isReshaped, closeVisibilityPicker])
   if (isReshaped) return null
   return (
      <RuleFieldPicker
         anchorRect={request.anchorRect}
         entriesFor={choices.entriesFor}
         valueOf={choices.valueOf}
         onPick={path => {
            builder.closeVisibilityPicker()
            actions.setPresence(request.subject, request.mode, path)
         }}
         onCancel={builder.closeVisibilityPicker}
      />
   )
}
