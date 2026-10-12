/*
 * The rule edits every entry point shares (the Block panel, a row's gutter, a cell's handle, a chip or a
 * selection of text), each through the one commit path with its undo shape: Show when or Hide when (the field
 * picker, then "has a value"; on a visibility already set, the picked mode and the Rule window open on it), a
 * new style rule (the Rule window with its field picker open), Always, and the style rule menu's duplicate,
 * delete and reorder.
 */

// -- Context Imports --
import { useRuleBuilder } from '../contexts/ruleBuilder'
import { useTypstEditing } from '../contexts/TypstEditingContext'

// -- Lib Imports --
import { moveStyleRule, insertStyleRule, setVisibility } from '../lib/typst/model/ruleOperations'
import { TYPST_STRUCTURE_UNDO_KIND, typstRuleUndoKind } from '../lib/typst/model/undoKinds'
import { presenceVisibility } from '../lib/typst/rules/ruleDraft'
import { removeRule, ruleOfPart, writeRule, writeUndoKind } from '../lib/typst/rules/ruleSubject'

// -- Type Imports --
import type { RuleTarget } from '../lib/typst/model/ruleSites'
import type { StyleRule, Visibility, VisibilityMode } from '../lib/typst/model/ruleTypes'
import type { DataPath } from '../lib/typst/model/types'
import type { RulePart, RuleSubject } from '../lib/typst/rules/ruleSubject'

export interface RuleActions {
   /** Show when or Hide when: on a visibility already set, the mode changes and the Rule window opens on it;
    *  else the field picker opens. */
   startVisibility: (subject: RuleSubject, mode: VisibilityMode, anchorRect: DOMRect) => void
   /** The mode of the visibility set on the subject, or null for Always. */
   visibilityModeOf: (subject: RuleSubject) => VisibilityMode | null
   /** Sets "has a value" on the field picked in the two-click path. */
   setPresence:     (subject: RuleSubject, mode: VisibilityMode, path: DataPath) => void
   startStyleRule:  (subject: RuleSubject, anchorRect: DOMRect | null) => void
   openRule:        (subject: RuleSubject, part: RulePart, anchorRect: DOMRect | null) => void
   /** Back to Always; returns the visibility it removed, so the panel can put it back. */
   clearVisibility: (target: RuleTarget) => Visibility | null
   restoreVisibility: (target: RuleTarget, visibility: Visibility) => void
   duplicateStyle:  (target: RuleTarget, index: number) => void
   deleteRule:      (subject: RuleSubject, part: RulePart) => void
   moveStyle:       (target: RuleTarget, from: number, to: number) => void
}

export function useRuleActions(): RuleActions {
   const editing = useTypstEditing()
   const builder = useRuleBuilder()
   const structural = { coalesce: false }

   function commitWrite(subject: RuleSubject, part: RulePart, rule: Visibility | StyleRule): void {
      const undo = writeUndoKind(editing.document, subject, part)
      editing.commit(undo.kind, document => writeRule(document, subject, part, rule).result, { coalesce: undo.coalesce })
   }

   return {
      startVisibility: (subject, mode, anchorRect) => {
         const current = ruleOfPart(editing.document, subject, { kind: 'visibility' })
         if (current !== null && 'mode' in current) {
            if (current.mode !== mode) commitWrite(subject, { kind: 'visibility' }, { ...current, mode })
            builder.openRule(subject, { kind: 'visibility' }, { anchorRect })
            return
         }
         builder.openVisibilityPicker({ subject, mode, anchorRect })
      },
      visibilityModeOf: subject => {
         const current = ruleOfPart(editing.document, subject, { kind: 'visibility' })
         return current !== null && 'mode' in current ? current.mode : null
      },
      setPresence: (subject, mode, path) => commitWrite(subject, { kind: 'visibility' }, presenceVisibility(mode, path)),
      startStyleRule: (subject, anchorRect) => builder.openRule(subject, { kind: 'newStyle' }, { anchorRect, pickFirstField: true }),
      openRule: (subject, part, anchorRect) => builder.openRule(subject, part, { anchorRect }),
      clearVisibility: target => {
         const current = ruleOfPart(editing.document, { kind: 'target', target }, { kind: 'visibility' })
         if (current === null || !('mode' in current)) return null
         editing.commit(typstRuleUndoKind(target, 'visibility'), document => setVisibility(document, target, null), structural)
         return current
      },
      restoreVisibility: (target, visibility) => commitWrite({ kind: 'target', target }, { kind: 'visibility' }, visibility),
      duplicateStyle: (target, index) => {
         const rule = ruleOfPart(editing.document, { kind: 'target', target }, { kind: 'style', index })
         if (rule === null || 'mode' in rule) return
         const copy: StyleRule = rule.name === undefined ? { ...rule } : { ...rule, name: `${rule.name}-2` }
         editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => insertStyleRule(document, target, index + 1, copy), structural)
      },
      deleteRule: (subject, part) => {
         editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => removeRule(document, subject, part), structural)
         const open = builder.request
         if (open !== null && JSON.stringify(open.subject) === JSON.stringify(subject) && JSON.stringify(open.part) === JSON.stringify(part)) builder.closeRule()
      },
      moveStyle: (target, from, to) => editing.commit(TYPST_STRUCTURE_UNDO_KIND, document => moveStyleRule(document, target, from, to), structural),
   }
}
