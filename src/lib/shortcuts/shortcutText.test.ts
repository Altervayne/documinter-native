import { describe, expect, it } from 'vitest'

import { translations } from '../i18n'
import { SHORTCUTS, shortcutById } from './shortcutRegistry'
import { chordText, keyCapsOf, shortcutSearchText, shortcutText } from './shortcutText'

// One formatter names a key the same way on every surface, in both languages.

const en = translations.en
const fr = translations.fr

describe('keyCapsOf', () => {
   it('puts the modifiers first and names the keys in the language', () => {
      expect(keyCapsOf(shortcutById('redo').bindings[0], en)).toEqual(['Ctrl', 'Shift', 'Z'])
      expect(keyCapsOf(shortcutById('redo').bindings[0], fr)).toEqual(['Ctrl', 'Maj', 'Z'])
      expect(keyCapsOf(shortcutById('delete').bindings[0], fr)).toEqual(['Suppr'])
      expect(keyCapsOf(shortcutById('editInWindow').bindings[0], fr)).toEqual(['Entrée'])
      expect(keyCapsOf(shortcutById('guideLetGo').bindings[0], fr)).toEqual(['Échap'])
      expect(keyCapsOf(shortcutById('guideLetGo').bindings[0], en)).toEqual(['Esc'])
      expect(keyCapsOf(shortcutById('guideNudgeTen').bindings[0], fr)).toEqual(['Maj', 'Flèches'])
      expect(keyCapsOf(shortcutById('guideDelete').bindings[1], fr)).toEqual(['Retour arrière'])
   })

   it('keeps Ctrl and Alt in every language and draws the arrows as glyphs', () => {
      expect(keyCapsOf(shortcutById('moveUp').bindings[0], fr)).toEqual(['Alt', '↑'])
      expect(keyCapsOf(shortcutById('moveDown').bindings[0], en)).toEqual(['Alt', '↓'])
      expect(keyCapsOf(shortcutById('duplicate').bindings[0], fr)).toEqual(['Ctrl', 'D'])
   })

   it('names the characters as they are typed', () => {
      expect(keyCapsOf(shortcutById('guides').bindings[0], en)).toEqual(['Ctrl', ';'])
      expect(keyCapsOf(shortcutById('settings').bindings[0], en)).toEqual(['Ctrl', ','])
      expect(keyCapsOf(shortcutById('zoomIn').bindings[1], en)).toEqual(['Ctrl', '+'])
      expect(keyCapsOf(shortcutById('nodeMenu').bindings[1], en)).toEqual(['Menu'])
   })

   it('names a pointer chord by the gesture', () => {
      expect(keyCapsOf(shortcutById('pickStacked').bindings[0], en)).toEqual(['Ctrl', 'Click'])
      expect(keyCapsOf(shortcutById('pickStacked').bindings[0], fr)).toEqual(['Ctrl', 'Clic'])
      expect(shortcutText('pickStacked', en)).toBe('Ctrl+Click')
   })
})

describe('chordText and shortcutText', () => {
   it('joins the caps with a plus, and prints the first binding in a menu', () => {
      expect(chordText(shortcutById('toggleWysiwyg').bindings[0], en)).toBe('Ctrl+Shift+D')
      expect(chordText(shortcutById('toggleWysiwyg').bindings[0], fr)).toBe('Ctrl+Maj+D')
      expect(shortcutText('redo', en)).toBe('Ctrl+Shift+Z')
      expect(shortcutText('zoomIn', en)).toBe('Ctrl+=')
      expect(shortcutText('delete', fr)).toBe('Suppr')
      expect(shortcutText('moveUp', en)).toBe('Alt+↑')
      expect(shortcutText('backToDocuments', fr)).toBe('Échap')
   })

   it('reads every registered shortcut without an empty cap', () => {
      for (const definition of SHORTCUTS) {
         for (const chord of definition.bindings) {
            for (const language of [en, fr]) {
               for (const cap of keyCapsOf(chord, language)) expect(cap, definition.id).not.toBe('')
            }
         }
      }
   })
})

describe('shortcutSearchText', () => {
   it('holds the action, the hint and every binding in both languages', () => {
      const text = shortcutSearchText(shortcutById('guideNudgeTen'))
      for (const word of ['Nudge ten ticks', 'Déplacer de dix crans', 'The arrows across the guide', 'Les flèches en travers du repère', 'Shift+Arrows', 'Maj+Flèches']) {
         expect(text, word).toContain(word)
      }
   })

   it('lists each alternative of a row', () => {
      const text = shortcutSearchText(shortcutById('redo'))
      expect(text).toContain('Ctrl+Shift+Z')
      expect(text).toContain('Ctrl+Maj+Z')
      expect(text).toContain('Ctrl+Y')
   })
})
