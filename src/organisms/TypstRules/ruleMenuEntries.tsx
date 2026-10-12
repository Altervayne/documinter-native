/*
 * The three rule items every entry point offers for what it stands on (a row, a cell, a chip, a selection of
 * text): Show when..., Hide when..., Style rule..., under a header naming the target. The mode a visibility already
 * set has is checked.
 */

// -- Icon Imports --
import { Eye, EyeOff, Paintbrush } from 'lucide-react'

// -- Type Imports --
import type { RuleActions } from '../../hooks/useRuleActions'
import type { RuleSubject } from '../../lib/typst/rules/ruleSubject'
import type { ContextMenuEntry } from '../../molecules/ContextMenu'
import type { T } from '../../lib/i18n'

/** The rule items for a subject; `header` names it, or is left out. `anchorRect` is where the field picker or
 *  the Rule window opens. */
export function ruleMenuEntries(t: T, subject: RuleSubject, anchorRect: DOMRect, actions: RuleActions, header?: string): ContextMenuEntry[] {
   const mode = actions.visibilityModeOf(subject)
   return [
      ...(header === undefined ? [] : [{ type: 'header', label: header } as const]),
      { label: t.typstShowWhenMenu, icon: <Eye size={13} />, checked: mode === 'showWhen', onSelect: () => actions.startVisibility(subject, 'showWhen', anchorRect) },
      { label: t.typstHideWhenMenu, icon: <EyeOff size={13} />, checked: mode === 'hideWhen', onSelect: () => actions.startVisibility(subject, 'hideWhen', anchorRect) },
      { label: t.typstStyleRuleMenu, icon: <Paintbrush size={13} />, onSelect: () => actions.startStyleRule(subject, anchorRect) },
   ]
}
