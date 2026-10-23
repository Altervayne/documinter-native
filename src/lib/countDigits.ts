// Where the digits of a count pill sit: Inter's metrics and the optical centring (the drawing is atoms/CountDigits).

// #############
// # CONSTANTS #
// #############

// Inter's cap height, as a share of the font size (measured: 8.37 px at 11.5 px).
export const CAP_HEIGHT_EM = 0.728

// Inter semibold, per digit: its advance, and how far its centre of mass (ink weighted by coverage) sits right of the
// advance's centre, both as a share of the font size. Measured at 1000 px.
const DIGIT_METRICS: Record<string, { advance: number; massOffset: number }> = {
   '0': { advance: 0.6597, massOffset: -0.0004 },
   '1': { advance: 0.4229, massOffset: 0.0451 },
   '2': { advance: 0.623, massOffset: 0.0101 },
   '3': { advance: 0.6362, massOffset: 0.0354 },
   '4': { advance: 0.666, massOffset: 0.0283 },
   '5': { advance: 0.6123, massOffset: -0.0025 },
   '6': { advance: 0.6396, massOffset: -0.0078 },
   '7': { advance: 0.5762, massOffset: 0.0151 },
   '8': { advance: 0.6401, massOffset: -0.0006 },
   '9': { advance: 0.6396, massOffset: 0.0066 },
}

// A character outside the table (never expected in a count) is laid out as an average digit with no correction.
const FALLBACK_METRICS = { advance: 0.62, massOffset: 0 }

// ###########
// # HELPERS #
// ###########

/** The width of the digits and where to start them so their combined centre of mass lands on the box's middle. Each
 *  digit counts as an equal weight placed at its own centre of mass. */
export function countDigitsLayout(text: string, fontSize: number): { width: number; startX: number } {
   let cursor = 0
   let massSum = 0
   for (const character of text) {
      const metrics = DIGIT_METRICS[character] ?? FALLBACK_METRICS
      massSum += cursor + metrics.advance / 2 + metrics.massOffset
      cursor += metrics.advance
   }
   const width = cursor * fontSize
   const massCentre = text.length === 0 ? cursor / 2 : massSum / text.length
   return { width, startX: (cursor / 2 - massCentre) * fontSize }
}

