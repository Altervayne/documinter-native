/*
 * The provider of the rule builder's state (ruleBuilder.ts), mounted around a Typst document's workspace.
 */

// -- React Imports --
import { useState } from 'react'
import type { ReactNode } from 'react'

// -- Context Imports --
import { RuleBuilderContext } from './ruleBuilder'

// -- Type Imports --
import type { FocusedCell, RuleBuilder, RuleWindowRequest, VisibilityPickerRequest } from './ruleBuilder'

// ############
// # PROVIDER #
// ############

export function RuleBuilderProvider({ children }: { children: ReactNode }) {
   const [request, setRequest] = useState<RuleWindowRequest | null>(null)
   const [focusedCell, setFocusedCell] = useState<FocusedCell | null>(null)
   const [visibilityPicker, setVisibilityPicker] = useState<VisibilityPickerRequest | null>(null)
   const builder: RuleBuilder = {
      request,
      openRule: (subject, part, options) => setRequest(current => ({
         subject,
         part,
         anchorRect:     options?.anchorRect ?? null,
         pickFirstField: options?.pickFirstField ?? false,
         serial:         (current?.serial ?? 0) + 1,
      })),
      retarget:  (subject, part) => setRequest(current => (current === null ? null : { ...current, subject, part, pickFirstField: false })),
      closeRule: () => setRequest(null),
      focusedCell,
      setFocusedCell,
      visibilityPicker,
      openVisibilityPicker:  setVisibilityPicker,
      closeVisibilityPicker: () => setVisibilityPicker(null),
   }
   return <RuleBuilderContext.Provider value={builder}>{children}</RuleBuilderContext.Provider>
}
