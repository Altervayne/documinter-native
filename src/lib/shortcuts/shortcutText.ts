/*
 * How a shortcut reads: the key caps of a chord in a language, the text a menu prints beside an item, and the words
 * the Settings search finds a shortcut by. One formatter for every surface, so a key is named the same everywhere.
 * Ctrl and Alt keep their names in every language; Shift, Delete, Enter and the others come from the strings.
 */

// -- Utils Imports --
import { translations, type T } from '../i18n'
import { shortcutById, type ShortcutChord, type ShortcutDefinition, type ShortcutId, type ShortcutKey } from './shortcutRegistry'

// ###########
// # HELPERS #
// ###########

function keyCapOf(key: ShortcutKey, t: T): string {
   if (key.kind === 'letter') return key.letter.toUpperCase()
   if (key.kind === 'char') return key.char
   if (key.kind === 'click') return t.keyClick
   switch (key.name) {
      case 'Enter':      return t.keyEnter
      case 'Escape':     return t.keyEscape
      case 'Delete':     return t.keyDelete
      case 'Backspace':  return t.keyBackspace
      case 'Tab':        return t.keyTab
      case 'F10':        return 'F10'
      case 'Menu':       return t.keyMenu
      case 'ArrowUp':    return '↑'
      case 'ArrowDown':  return '↓'
      case 'Arrows':     return t.keyArrows
   }
}

// ##########
// # PUBLIC #
// ##########

/** The key caps of a chord, modifiers first: ["Ctrl", "Maj", "Z"] in French. */
export function keyCapsOf(chord: ShortcutChord, t: T): string[] {
   const caps: string[] = []
   if (chord.ctrl === true) caps.push('Ctrl')
   if (chord.alt === true) caps.push('Alt')
   if (chord.shift === true) caps.push(t.keyShift)
   caps.push(keyCapOf(chord.key, t))
   return caps
}

/** A chord as one run of text: "Ctrl+Shift+D". */
export function chordText(chord: ShortcutChord, t: T): string {
   return keyCapsOf(chord, t).join('+')
}

/** The text a menu prints beside an item: the shortcut's first binding. */
export function shortcutText(id: ShortcutId, t: T): string {
   return chordText(shortcutById(id).bindings[0], t)
}

/** Every word a shortcut is found by, in English and in French at once: its action, where it applies and each
 *  binding as text. */
export function shortcutSearchText(definition: ShortcutDefinition): string {
   const parts: string[] = []
   for (const language of [translations.en, translations.fr]) {
      parts.push(language[definition.actionKey])
      if (definition.hintKey !== undefined) parts.push(language[definition.hintKey])
      for (const chord of definition.bindings) parts.push(chordText(chord, language))
   }
   return parts.join(' ')
}
