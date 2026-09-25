// -- React Imports --
import type { ReactNode } from 'react'

// -- Context Imports --
import { FieldChipProvider } from '../contexts/FieldChipContext'
import { RuleBuilderProvider } from '../contexts/RuleBuilderContext'
import { SampleWindowProvider } from '../contexts/SampleWindowContext'

// -- Component Imports --
import { SampleDataWindow } from './SampleDataWindow'
import { RuleWindow } from './TypstRules/RuleWindow'
import { VisibilityPicker } from './TypstRules/VisibilityPicker'

// -- Style Imports --
import './TypstRules/rules.css'

/** The Press around a Typst document's workspace: chips in every editable text, the Sample data window the Data
 *  panel and the canvas toolbar open, and the rule builder (the Rule window and the field picker of Show when
 *  and Hide when). */
export function TypstPressHost({ children }: { children: ReactNode }) {
   return (
      <FieldChipProvider>
         <SampleWindowProvider>
            <RuleBuilderProvider>
               {children}
               <SampleDataWindow />
               <RuleWindow />
               <VisibilityPicker />
            </RuleBuilderProvider>
         </SampleWindowProvider>
      </FieldChipProvider>
   )
}
