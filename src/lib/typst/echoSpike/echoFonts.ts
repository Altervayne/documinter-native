/*
 * The fonts the echo draws with: the very files Typst printed the runs with, loaded from their bytes as FontFaces,
 * one per font instance (a face at its variation coordinates). Each instance takes a family of its own, so a weight
 * of a variable font is asked for by that family alone. The native side also sends each instance's advances, the
 * other way to measure an insert. An id not known yet starts a fetch of the list; the echo waits for it.
 */

// -- Library Imports --
import { invoke } from '@tauri-apps/api/core'

// #########
// # TYPES #
// #########

interface NativeEchoFont {
   id:         number
   file:       number
   family:     string
   variations: [string, number][]
   advances:   [number, number][]
}

export interface EchoFont {
   id:         number
   /** The CSS family the instance is loaded under. */
   cssFamily:  string
   family:     string
   weight:     number
   variations: [string, number][]
   /** The advance in em per code point, from the font's own metrics: no kerning, no ligature. */
   advances:   Map<number, number>
}

// #########
// # STATE #
// #########

const fonts = new Map<number, EchoFont>()
const fileBytes = new Map<number, Promise<ArrayBuffer>>()
let listing: Promise<void> | null = null

// ###########
// # HELPERS #
// ###########

function bytesOf(file: number): Promise<ArrayBuffer> {
   const known = fileBytes.get(file)
   if (known !== undefined) return known
   const loading = invoke<ArrayBuffer>('typst_echo_spike_font_file', { file })
   fileBytes.set(file, loading)
   return loading
}

async function load(native: NativeEchoFont): Promise<void> {
   const weight = native.variations.find(([tag]) => tag === 'wght')?.[1] ?? 400
   const cssFamily = `documinter-echo-${native.id}`
   const face = new FontFace(cssFamily, await bytesOf(native.file), { weight: '1 1000' })
   await face.load()
   document.fonts.add(face)
   fonts.set(native.id, { id: native.id, cssFamily, family: native.family, weight, variations: native.variations, advances: new Map(native.advances) })
}

async function list(): Promise<void> {
   const natives = await invoke<NativeEchoFont[]>('typst_echo_spike_fonts')
   await Promise.all(natives.filter(native => !fonts.has(native.id)).map(load))
}

// ##############
// # PUBLIC API #
// ##############

/** The loaded font of an instance id, or null while it loads (a fetch of the list starts for an unknown id). */
export function echoFont(id: number): EchoFont | null {
   const font = fonts.get(id)
   if (font !== undefined) return font
   listing ??= list()
      .catch(() => undefined)
      .finally(() => { listing = null })
   return null
}

/** The advance of a text in a font from the native advances, in em; null when one of its code points is missing. */
export function nativeAdvanceEm(font: EchoFont, text: string): number | null {
   let total = 0
   for (const character of text) {
      const advance = font.advances.get(character.codePointAt(0) ?? -1)
      if (advance === undefined) return null
      total += advance
   }
   return total
}
