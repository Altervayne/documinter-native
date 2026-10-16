/*
 * The Block panel's Visibility field: Always, Show when or Hide when, then the condition's card. Choosing Show
 * when or Hide when on a target with no condition opens the field picker under the toggle, and picking a field
 * sets "has a value": two clicks, no window. Escape on the picker leaves it at Always. Always (or the field's reset)
 * removes the condition, and choosing Show when or Hide when again puts it back while the selection stays on this
 * node. On a repeat's items it reads Items: All items or Only items where, the filter tested on each item. On the
 * range of a table that nests (`asTreeItems`) it also offers Hide when, and reads Row rules once a hide rule is the
 * range's one visibility: a range has one, tested on each item before numbering, whichever word it is set in.
 */

// -- React Imports --
import { useRef, useState } from 'react'

// -- Icon Imports --
import { Eye, EyeOff } from 'lucide-react'

// -- Context / Hook Imports --
import { useLang } from '../../contexts/LangContext'
import { useRuleBuilder } from '../../contexts/ruleBuilder'
import { useTypstEditing } from '../../contexts/TypstEditingContext'
import { useRuleActions } from '../../hooks/useRuleActions'

// -- Lib Imports --
import { subjectSite } from '../../lib/typst/rules/ruleSubject'

// -- Component Imports --
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'
import { RuleCardList } from './RuleCardList'

// -- Type Imports --
import type { RuleTarget } from '../../lib/typst/model/ruleSites'
import type { Visibility, VisibilityMode } from '../../lib/typst/model/ruleTypes'

type VisibilityChoice = 'always' | VisibilityMode

interface VisibilityFieldProps {
   target: RuleTarget
   /** The line under the toggle. */
   help?:  string
   /** The target is the repeating range of a tree table: its items filter, with Hide when as a third choice. */
   asTreeItems?: boolean
}

export function VisibilityField({ target, help, asTreeItems = false }: VisibilityFieldProps) {
   const { t } = useLang()
   const { document } = useTypstEditing()
   const builder = useRuleBuilder()
   const actions = useRuleActions()
   const toggleRef = useRef<HTMLDivElement>(null)
   const [removed, setRemoved] = useState<Visibility | null>(null)
   const subject = { kind: 'target', target } as const
   const site = subjectSite(document, subject)
   if (site === null) return null
   const visibility = site.rules.visibility ?? null
   const picker = builder.visibilityPicker
   const pending = picker !== null && picker.subject.kind === 'target' && JSON.stringify(picker.subject.target) === JSON.stringify(target) ? picker.mode : null
   const value: VisibilityChoice = visibility?.mode ?? pending ?? 'always'

   function choose(choice: VisibilityChoice): void {
      if (choice === 'always') {
         const cleared = actions.clearVisibility(target)
         if (cleared !== null) setRemoved(cleared)
         return
      }
      if (visibility === null && removed !== null) {
         actions.restoreVisibility(target, { ...removed, mode: choice })
         setRemoved(null)
         return
      }
      const rect = toggleRef.current?.getBoundingClientRect() ?? new DOMRect()
      actions.startVisibility(subject, choice, rect)
   }

   const forItems = target.kind === 'items' || asTreeItems
   const label = asTreeItems && visibility?.mode === 'hideWhen' ? t.typstTreeRowRules : forItems ? t.typstItemsLabel : t.typstVisibility
   const always = forItems ? t.typstItemsAll : t.typstShowAlways
   const itemOptions = [{ value: 'always' as const, label: t.typstItemsAll }, { value: 'showWhen' as const, label: t.typstItemsOnly }]
   const options = forItems
      ? asTreeItems ? [...itemOptions, { value: 'hideWhen' as const, label: t.typstHideWhen, icon: <EyeOff size={13} /> }] : itemOptions
      : [
         { value: 'always' as const, label: t.typstShowAlways },
         { value: 'showWhen' as const, label: t.typstShowWhen, icon: <Eye size={13} /> },
         { value: 'hideWhen' as const, label: t.typstHideWhen, icon: <EyeOff size={13} /> },
      ]
   return (
      <TypstInspectorField label={label} help={help} reset={visibility === null ? null : { to: always, onReset: () => choose('always') }}>
         <div ref={toggleRef}>
            <SegmentedIconToggle<VisibilityChoice>
               options={options}
               value={value}
               onChange={choose}
               ariaLabel={label}
            />
         </div>
         {visibility !== null && (
            <div className="mt-1">
               <RuleCardList entries={[{ site, part: { kind: 'visibility' }, rule: visibility }]} />
            </div>
         )}
      </TypstInspectorField>
   )
}
