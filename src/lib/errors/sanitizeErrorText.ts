/*
 * Scrubs error text before it is stored. A message can still carry content even though the context cannot:
 * V8's JSON.parse errors quote the input they choked on, an image failure can echo its data URL, and every
 * path names the user's home folder. The quoted input and the data payload are removed, the home folder
 * becomes `~`, and the text is capped. Paths themselves stay: they are what makes a failure diagnosable.
 */

// ####################
// # CONSTANTS        #
// ####################

export const MAX_MESSAGE_LENGTH = 2000
export const MAX_STACK_LENGTH = 4000

const TRUNCATION_MARK = '...'

// V8: `Unexpected token 'x', "{"a": 1}x" is not valid JSON`, `"undefined" is not valid JSON`, and for a long
// input `Unexpected token 'h', "hello worl"... is not valid JSON`. The quoted snippet is raw file text and may
// hold quotes of its own, so it runs from its anchored opening quote to the first closing tail.
const V8_JSON_INPUT_PATTERN = /(Unexpected token '[\s\S]{1,2}', |^|: |\n)(?:\.\.\.)?"[\s\S]*?"(?:\.\.\.)? is not valid JSON/g
// JavaScriptCore: `JSON Parse error: Unexpected identifier "secret"`.
const JSC_JSON_TOKEN_PATTERN = /(JSON Parse error: [^"\n]*)"[^"\n]*"/g

// `data:image/png;base64,iVBOR...`: keeps the media type, drops the payload.
const DATA_URL_PATTERN = /\bdata:([\w.+-]+\/[\w.+-]+)?((?:;[\w.+-]+(?:=[\w.+-]+)?)*),[^\s"'`)\]]*/gi

// The usual home folders, for when the real one is not known: `C:\Users\name`, `/Users/name`, `/home/name`.
const WINDOWS_PROFILE_PATTERN = /\b[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"':;]+/g
const MAC_PROFILE_PATTERN = /(^|[\s"'(=:])\/Users\/[^/\s"':;]+/g
const LINUX_PROFILE_PATTERN = /(^|[\s"'(=:])\/home\/[^/\s"':;]+/g

// ####################
// # SANITIZE         #
// ####################

function escapeForPattern(text: string): string {
   return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Replaces `homeDirectory` (any slash direction, any case on Windows paths) and the usual profile roots
 *  with `~`. */
export function shortenHomeDirectory(text: string, homeDirectory: string | null): string {
   let shortened = text
   const home = homeDirectory?.replace(/[\\/]+$/, '') ?? ''
   if (home.length > 1) {
      // Match the home folder whichever slash a path was written with.
      const pattern = escapeForPattern(home).replace(/\\\\|\//g, '[\\\\/]')
      shortened = shortened.replace(new RegExp(pattern, 'gi'), '~')
   }
   return shortened
      .replace(WINDOWS_PROFILE_PATTERN, '~')
      .replace(MAC_PROFILE_PATTERN, '$1~')
      .replace(LINUX_PROFILE_PATTERN, '$1~')
}

/** Drops the input a JSON parse error quotes, keeping the reason. */
export function stripJsonInput(text: string): string {
   return text
      .replace(V8_JSON_INPUT_PATTERN, '$1[input] is not valid JSON')
      .replace(JSC_JSON_TOKEN_PATTERN, '$1[input]')
}

/** Replaces the payload of every data URL with `[data]`. */
export function stripDataUrls(text: string): string {
   return text.replace(DATA_URL_PATTERN, (_match, mediaType: string | undefined, parameters: string) =>
      `data:${mediaType ?? ''}${parameters},[data]`)
}

/** Cuts `text` to `limit` characters, marking the cut. */
export function capLength(text: string, limit: number): string {
   return text.length > limit ? text.slice(0, limit - TRUNCATION_MARK.length) + TRUNCATION_MARK : text
}

/** The scrubbed form of one piece of error text, capped at `limit`. */
export function sanitizeErrorText(text: string, homeDirectory: string | null, limit: number): string {
   return capLength(shortenHomeDirectory(stripDataUrls(stripJsonInput(text)), homeDirectory), limit)
}
