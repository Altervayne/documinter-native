/*
 * The keys a selected Documint block takes: Ctrl or Command with X, C and V (Cut, Copy, Paste after), the arrows
 * (previous and next block), Delete, Enter (type in the block) and Escape. A letter is read by its character, else by
 * its place where the layout types no Latin letter there, so AZERTY, Cyrillic and German find the clipboard chords
 * where they sit. A held key repeats only the arrows. Framework free.
 */

// #########
// # TYPES #
// #########

export type BlockKeyAction = 'cut' | 'copy' | 'paste' | 'previous' | 'next' | 'delete' | 'edit' | 'escape'

/** The parts of a keydown the rules read: a DOM KeyboardEvent fits. */
export interface BlockKeyEvent {
   key:              string
   code:             string
   ctrlKey:          boolean
   metaKey:          boolean
   altKey:           boolean
   shiftKey:         boolean
   repeat:           boolean
   isComposing:      boolean
   defaultPrevented: boolean
}

// ###########
// # HELPERS #
// ###########

/** Ctrl+<letter>: the letter the layout types, or the key in its place on a layout without Latin letters. */
function isLetterKey(event: BlockKeyEvent, letter: string, code: string): boolean {
   const key = event.key.toLowerCase()
   return key === letter || (!/^[a-z]$/.test(key) && event.code === code)
}

// ##############
// # PUBLIC API #
// ##############

/** The action a keydown is for a selected block, or null. Ctrl with Alt is AltGr, which types a character on many
 *  layouts, and Shift variants belong to other shortcuts, so neither takes a key. */
export function blockKeyActionOf(event: BlockKeyEvent): BlockKeyAction | null {
   if (event.isComposing || event.defaultPrevented) return null
   const hasCommand = event.ctrlKey || event.metaKey
   if (hasCommand) {
      if (event.altKey || event.shiftKey || event.repeat) return null
      if (isLetterKey(event, 'x', 'KeyX')) return 'cut'
      if (isLetterKey(event, 'c', 'KeyC')) return 'copy'
      if (isLetterKey(event, 'v', 'KeyV')) return 'paste'
      return null
   }
   if (event.altKey || event.shiftKey) return null
   if (event.key === 'ArrowUp') return 'previous'
   if (event.key === 'ArrowDown') return 'next'
   if (event.repeat) return null
   if (event.key === 'Delete') return 'delete'
   if (event.key === 'Enter') return 'edit'
   if (event.key === 'Escape') return 'escape'
   return null
}
