/*
 * The Styles dock panel of a Typst document: its accent, the look of its body, title, headings and quotes, then the
 * author's paragraph styles, one card each, one open at a time. It reads the styles, the data and the density level
 * alone, so typing on the page never renders it. A card asked for from elsewhere (typstShell) opens here.
 */

// -- React Imports --
import { useEffect, useEffectEvent, useState } from 'react'

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'
import { useTypstStyles } from '../../contexts/TypstEditingContext'
import { useTypstShell, useTypstShownStyle } from '../../contexts/typstShell'

// -- Utils Imports --
import { NAMED_STYLE_IDS } from '../../lib/typst/model/styleFields'
import { customCardId, isCustomCard, type CustomCardId } from '../../lib/typst/styles/resolve'

// -- Component Imports --
import { AccentCard } from './AccentCard'
import { CustomStyleCard } from './CustomStyleCard'
import { NewStyleButton } from './NewStyleButton'
import { StyleCard } from './StyleCard'

// -- Type Imports --
import type { StyleCardId } from './styleLabels'

// -- Style Imports --
import './stylesPanel.css'

const STYLE_CARDS: readonly StyleCardId[] = ['body', ...NAMED_STYLE_IDS]

export function TypstStylesPanel() {
   const [openCard, setOpenCard] = useState<'accent' | StyleCardId | null>(null)
   // The custom style whose name is being typed.
   const [namedCard, setNamedCard] = useState<CustomCardId | null>(null)
   const { t } = useLang()
   const styles = useTypstStyles()
   const toggle = (cardId: 'accent' | StyleCardId): void => setOpenCard(openCard === cardId ? null : cardId)
   const openOnName = (cardId: CustomCardId): void => {
      setOpenCard(cardId)
      setNamedCard(cardId)
   }

   // Edit beside a block's style asks for its card, which this panel may only open once it is shown.
   const shell = useTypstShell()
   const requested = shell?.styleCardRequest ?? null
   const openRequested = useEffectEvent((cardId: 'accent' | StyleCardId) => {
      if (shell?.styleNameRequested === true && isCustomCard(cardId)) openOnName(cardId)
      else setOpenCard(cardId)
      shell?.takeStyleCard()
   })
   useEffect(() => {
      if (requested !== null) openRequested(requested)
   }, [requested])

   // The page outlines what prints in the open card's style, for as long as the panel shows it.
   const showStyle = useTypstShownStyle()?.showStyle
   useEffect(() => {
      showStyle?.(openCard)
      return () => showStyle?.(null)
   }, [showStyle, openCard])
   return (
      <div className="styles-panel flex min-h-0 flex-1 flex-col gap-[5px] overflow-y-auto p-2">
         <AccentCard isOpen={openCard === 'accent'} onToggle={() => toggle('accent')} />
         {STYLE_CARDS.map(styleId => (
            <StyleCard key={styleId} styleId={styleId} isOpen={openCard === styleId} onToggle={() => toggle(styleId)} />
         ))}
         <div className="style-list-head">{t.typstStylesOwn}</div>
         {(styles.custom ?? []).map(style => {
            const cardId = customCardId(style.id)
            return (
               <CustomStyleCard
                  key={cardId}
                  style={style}
                  isOpen={openCard === cardId}
                  onToggle={() => toggle(cardId)}
                  isNamed={namedCard === cardId}
                  onName={isNamed => setNamedCard(isNamed ? cardId : null)}
               />
            )
         })}
         <NewStyleButton onCreate={openOnName} />
      </div>
   )
}
