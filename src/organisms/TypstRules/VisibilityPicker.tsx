/*
 * The field picker of the two-click path, opened by Show when or Hide when on a target with no condition, from
 * the Block panel, a row's gutter, a cell's handle or a chip: picking a field sets "has a value" and the picker
 * closes, no window. Escape or a press outside leaves the target as it was.
 */

// -- Context / Hook Imports --
import { useRuleBuilder } from '../../contexts/ruleBuilder'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'
import { useRuleFieldChoices } from '../../hooks/useRuleFieldChoices'

// -- Lib Imports --
import { subjectSite } from '../../lib/typst/rules/ruleSubject'

// -- Component Imports --
import { RuleFieldPicker } from '../../molecules/RuleFieldPicker'
import { FloatingWindowBoundary } from '../errors/FloatingWindowBoundary'

// -- Type Imports --
import type { VisibilityPickerRequest } from '../../contexts/ruleBuilder'
import type { RuleSite } from '../../lib/typst/model/ruleSites'

export function VisibilityPicker() {
   const builder = useRuleBuilder()
   const { document } = useTypstEditing()
   const request = builder.visibilityPicker
   const site = request === null ? null : subjectSite(document, request.subject)
   if (request === null || site === null) return null
   return (
      <FloatingWindowBoundary operation="render.typst-press" surface="typst-press" onClose={builder.closeVisibilityPicker}>
         <OpenVisibilityPicker request={request} site={site} />
      </FloatingWindowBoundary>
   )
}

function OpenVisibilityPicker({ request, site }: { request: VisibilityPickerRequest; site: RuleSite }) {
   const builder = useRuleBuilder()
   const actions = useRuleActions()
   const choices = useRuleFieldChoices(site.visibilityScope)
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
