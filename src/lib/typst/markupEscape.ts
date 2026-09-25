/*
 * The escape rules for model text written as Typst markup: which characters take a backslash so the page prints
 * the model text and nothing else. They follow the Typst 0.15 markup lexer. A few characters are always special;
 * the rest only beside a given neighbor, right after an embedded expression, or where a list, enum, heading or
 * term marker would start. A backslash before any non-space character is a valid escape, so an escape is always
 * two bytes for one model character.
 */

// #############
// # CONSTANTS #
// #############

/** The typography Typst applies to plain markup text, and whether the writer escapes it so the page prints the
 *  characters as typed (true) or lets Typst turn them into typography (false). */
export const PRINT_AS_TYPED: Readonly<Record<'dashes' | 'ellipsis' | 'tilde' | 'softHyphen' | 'minusSign' | 'straightQuotes', boolean>> = {
   /** `--` en dash and `---` em dash. */
   dashes:         true,
   /** `...` ellipsis. */
   ellipsis:       true,
   /** `~` non-breaking space. */
   tilde:          true,
   /** `-?` soft hyphen. */
   softHyphen:     true,
   /** `-` before a digit: a minus sign. */
   minusSign:      true,
   /** `"` and `'`: false keeps Typst's language-aware smart quotes. */
   straightQuotes: false,
}

// Special wherever they appear: markup, math, raw, references, labels, content brackets, the escape itself.
const ALWAYS_SPECIAL: ReadonlySet<string> = new Set(['\\', '#', '$', '*', '_', '`', '@', '<', '[', ']'])

// Every character the Typst lexer reads as a newline.
const TYPST_NEWLINES: ReadonlySet<string> = new Set(['\n', '\r', '\u000B', '\u000C', '\u0085', '\u2028', '\u2029'])

const NUMERIC = /^\p{N}$/u
const ASCII_DIGIT = /^[0-9]$/

// #########
// # STATE #
// #########

/** Where the writer stands in the markup, as far as the escape rules care. */
export interface MarkupState {
   /** After `[` or a line start, up to the first non-space character: list, enum, heading and term markers are
    *  live here. */
   atMarkerPosition:  boolean
   /** Only ASCII digits, after optional spaces, since the marker position began: `12.` plus a space would be an
    *  enum marker. */
   digitsSinceMarker: boolean
   /** Right after an embedded expression closed with `]`, `)` or `}`: `(`, `.` and `;` would continue it. */
   afterExpression:   boolean
}

/** The state at the start of a line or a content block, where every marker is live. */
export function markerPositionState(): MarkupState {
   return { atMarkerPosition: true, digitsSinceMarker: true, afterExpression: false }
}

/** The state after emitter-authored syntax: a line start or an opening bracket makes markers live, other
 *  visible syntax ends the marker position, and a closing bracket, parenthesis or brace ends an embedded
 *  expression (a function call such as `#h(1em)` or a code block `#{ ... }` is continued by `(`, `.` or `;` as
 *  surely as a content block is). */
export function stateAfterSyntax(state: MarkupState, syntax: string): MarkupState {
   if (syntax.length === 0) return state
   if (syntax.endsWith('\n') || syntax.endsWith('[')) return markerPositionState()
   const isBlank = syntax.trim().length === 0
   return {
      atMarkerPosition:  isBlank && state.atMarkerPosition,
      digitsSinceMarker: isBlank && state.digitsSinceMarker,
      afterExpression:   syntax.endsWith(']') || syntax.endsWith(')') || syntax.endsWith('}'),
   }
}

/** The state after one model character was written (escaped or not). */
export function stateAfterCharacter(state: MarkupState, character: string): MarkupState {
   const isSpace = character === ' ' || character === '\t'
   return {
      atMarkerPosition:  isSpace && state.atMarkerPosition,
      digitsSinceMarker: state.digitsSinceMarker && (ASCII_DIGIT.test(character) || (isSpace && state.atMarkerPosition)),
      afterExpression:   false,
   }
}

// #########
// # RULES #
// #########

/** True for every character the Typst lexer reads as a newline. */
export function isTypstNewline(character: string): boolean {
   return TYPST_NEWLINES.has(character)
}

function isSpaceOrEnd(character: string | undefined): boolean {
   return character === undefined || character === ' ' || character === '\t'
}

/** True when `character` must be backslash-escaped to print as itself. `previous`, `next` and `afterNext` are
 *  the neighboring model characters (code points), undefined past either end. */
export function needsEscape(
   character: string,
   previous:  string | undefined,
   next:      string | undefined,
   afterNext: string | undefined,
   state:     MarkupState,
): boolean {
   if (ALWAYS_SPECIAL.has(character)) return true
   switch (character) {
      case '~':
         return PRINT_AS_TYPED.tilde
      case '"':
      case '\'':
         return PRINT_AS_TYPED.straightQuotes
      case '/':
         // `//` and `/*` open comments (which also defeats `http://` autolinks); `/ ` opens a term item.
         return next === '/' || next === '*' || (state.atMarkerPosition && isSpaceOrEnd(next))
      case '-':
         return (PRINT_AS_TYPED.dashes && next === '-')
            || (PRINT_AS_TYPED.softHyphen && next === '?')
            || (PRINT_AS_TYPED.minusSign && next !== undefined && NUMERIC.test(next))
            || (state.atMarkerPosition && isSpaceOrEnd(next))
      case '.':
         return (PRINT_AS_TYPED.ellipsis && next === '.' && afterNext === '.')
            || state.afterExpression
            || (state.digitsSinceMarker && previous !== undefined && ASCII_DIGIT.test(previous) && isSpaceOrEnd(next))
      case '=':
         return state.atMarkerPosition
      case '+':
         return state.atMarkerPosition && isSpaceOrEnd(next)
      case '(':
      case ';':
         return state.afterExpression
      default:
         return false
   }
}
