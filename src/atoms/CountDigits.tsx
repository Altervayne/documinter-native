/*
 * The digits of a count pill, drawn as SVG text. HTML text is laid on whole device pixels vertically, so a number
 * centred by its cap height drifts by a fraction of a pixel (a visible step at 125% and 150% display scaling); SVG text
 * is not snapped. Horizontally a digit is centred on its visual weight, not its outline: a "4" carries its weight in its
 * upright on the right, so an outline-centred 4 reads as shifted right. The box is the digits' cap height tall and
 * their width wide, so the pill's own centring places it.
 */

// -- Lib Imports --
import { CAP_HEIGHT_EM, countDigitsLayout } from '../lib/countDigits'

// #########
// # TYPES #
// #########

interface CountDigitsProps {
   value:    number
   /** The pill's font size, in px. */
   fontSize: number
}

// #############
// # COMPONENT #
// #############

export function CountDigits({ value, fontSize }: CountDigitsProps) {
   const text = String(value)
   const { width, startX } = countDigitsLayout(text, fontSize)
   const height = CAP_HEIGHT_EM * fontSize
   // SVG text stays text: assistive technology reads it and the pill's text content is the number.
   return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block overflow-visible">
         <text x={startX} y={height} fill="currentColor" fontSize={fontSize}>
            {text}
         </text>
      </svg>
   )
}
