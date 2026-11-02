/*
 * One slot of the position footer: its letter, then the value. An editable slot is the app's length field made
 * compact, its help line floating above it since a 24 px bar has no room under it, and arrows stepping half a
 * millimetre. A read-only slot is muted text with no field chrome; an "auto" slot stands for a width that follows
 * the column.
 */

// -- Context Imports --
import { useLang } from '../../contexts/LangContext'

// -- Hook Imports --
import { useLengthFormat } from '../../hooks/useLengthFormat'

// -- Utils Imports --
import { lengthNumber, roundMillimetres, storedMillimetres, unitSymbol } from '../../lib/lengthUnits'

// -- Type Imports --
import type { EnteredLength } from '../../lib/lengthUnits'
import type { LengthRange } from '../../atoms/LengthField'

// -- Component Imports --
import { LengthField } from '../../atoms/LengthField'

// #########
// # TYPES #
// #########

type FooterLengthFieldProps =
   | {
      mode:     'edit'
      label:    string
      /** The tooltip and the accessible name. */
      title:    string
      valueMm:  number
      range:    LengthRange
      disabled: boolean
      /** A line shown above the field while it has the focus, unless the field has its own to show. */
      note?:    string
      onCommit: (length: EnteredLength) => void
   }
   | { mode: 'readOnly'; label: string; valueMm: number }
   | { mode: 'auto'; label: string }

// #############
// # CONSTANTS #
// #############

// One arrow press, in millimetres; Shift steps ten.
const STEPS = { mm: 0.5 }

// #############
// # COMPONENT #
// #############

export function FooterLengthField(props: FooterLengthFieldProps) {
   const { t } = useLang()
   const format = useLengthFormat()

   if (props.mode === 'auto') {
      return (
         <span className="typst-footer-slot" title={t.typstFooterAutoTitle}>
            <span className="typst-footer-label">{props.label}</span>
            <span className="typst-footer-value is-auto">{t.typstFooterAuto}</span>
            <span className="typst-footer-unit" />
         </span>
      )
   }

   if (props.mode === 'readOnly') {
      return (
         <span className="typst-footer-slot" title={t.typstFooterFlowTitle}>
            <span className="typst-footer-label">{props.label}</span>
            <span className="typst-footer-value">{lengthNumber(props.valueMm, format)}</span>
            <span className="typst-footer-unit">{unitSymbol(format.unit, format)}</span>
         </span>
      )
   }

   const { label, title, valueMm, range, disabled, note, onCommit } = props
   return (
      <span className="typst-footer-slot">
         <span className="typst-footer-label" title={title}>{label}</span>
         <LengthField
            value={storedMillimetres(roundMillimetres(valueMm))}
            range={range}
            steps={STEPS}
            ariaLabel={title}
            disabled={disabled}
            helpPlacement="above"
            onCommit={length => { if (length !== null) onCommit(length) }}
            className="typst-footer-field"
         />
         {note !== undefined && <span className="typst-footer-note">{note}</span>}
      </span>
   )
}
