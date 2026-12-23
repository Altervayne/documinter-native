/* The style a block's text takes its look from, with a way to that style's card in the Styles panel. */

// -- React Imports --
import type { ReactNode } from 'react'

// -- Icon Imports --
import { ArrowRight, Palette } from 'lucide-react'

// -- Context / Lib Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstShell } from '../../contexts/typstShell'

// -- Component Imports --
import { Button } from '../../atoms/Button'
import { TypstInspectorField } from '../../molecules/TypstInspectorField'

// -- Type Imports --
import type { StyleCardId } from '../../lib/typst/styles/resolve'

interface StyleLinkProps {
   label:   string
   styleId: StyleCardId
   name:    string
   /** Chooses the style, for a block that can take another. */
   picker?: ReactNode
}

export function StyleLink({ label, styleId, name, picker }: StyleLinkProps) {
   const { t } = useLang()
   const shell = useTypstShell()
   return (
      <TypstInspectorField label={label}>
         <div className="flex items-center gap-2">
            {picker !== undefined ? (
               <span data-text-style="" className="min-w-0 flex-1">{picker}</span>
            ) : (
               <span data-text-style="" className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border bg-control px-2 text-xs text-text">
                  <Palette size={13} className="shrink-0 text-muted" />
                  <span className="min-w-0 truncate">{name}</span>
               </span>
            )}
            {shell !== null && (
               <Button size="sm" data-text-style-edit="" title={t.typstTextStyleOpen.replace('{style}', name)} onClick={() => shell.requestStyleCard(styleId)}>
                  {t.typstTextStyleEdit}<ArrowRight size={12} />
               </Button>
            )}
         </div>
      </TypstInspectorField>
   )
}
