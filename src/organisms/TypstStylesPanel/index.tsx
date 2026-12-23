/*
 * The Styles dock panel of a Typst document: its accent and the look of its body, title, headings and quotes, one card
 * each, one open at a time. It reads the styles, the data and the density level alone, so typing on the page never
 * renders it. A card asked for from elsewhere (typstShell) opens here.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'

// -- Context Imports --
import { useTypstShell } from '../../contexts/typstShell'

// -- Utils Imports --
import { NAMED_STYLE_IDS } from '../../lib/typst/model/styleFields'

// -- Component Imports --
import { AccentCard } from './AccentCard'
import { StyleCard } from './StyleCard'

// -- Type Imports --
import type { StyleCardId } from './styleLabels'

// -- Style Imports --
import './stylesPanel.css'

const STYLE_CARDS: readonly StyleCardId[] = ['body', ...NAMED_STYLE_IDS]

export function TypstStylesPanel() {
   const [openCard, setOpenCard] = useState<'accent' | StyleCardId | null>(null)
   const toggle = (cardId: 'accent' | StyleCardId): void => setOpenCard(openCard === cardId ? null : cardId)

   // Edit beside a block's style asks for its card, which this panel may only open once it is shown.
   const shell = useTypstShell()
   const requested = shell?.styleCardRequest ?? null
   const openRequested = useEffectEvent((cardId: 'accent' | StyleCardId) => {
      setOpenCard(cardId)
      shell?.takeStyleCard()
   })
   useEffect(() => {
      if (requested !== null) openRequested(requested)
   }, [requested])
   return (
      <div className="styles-panel flex min-h-0 flex-1 flex-col gap-[5px] overflow-y-auto p-2">
         <AccentCard isOpen={openCard === 'accent'} onToggle={() => toggle('accent')} />
         {STYLE_CARDS.map(styleId => (
            <StyleCard key={styleId} styleId={styleId} isOpen={openCard === styleId} onToggle={() => toggle(styleId)} />
         ))}
      </div>
   )
}
