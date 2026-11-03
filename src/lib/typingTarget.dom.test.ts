// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'

import { isTypingTarget } from './typingTarget'

afterEach(() => {
   document.body.innerHTML = ''
})

function place(markup: string): Element {
   const holder = document.createElement('div')
   holder.innerHTML = markup
   document.body.appendChild(holder)
   return holder.firstElementChild as Element
}

describe('isTypingTarget', () => {
   it('is true for a text field, a text area and a select', () => {
      for (const markup of ['<input type="text">', '<input type="search">', '<textarea></textarea>', '<select><option>one</option></select>']) {
         expect(isTypingTarget(place(markup)), markup).toBe(true)
      }
   })

   it('is true for editable text, whatever value its attribute holds', () => {
      expect(isTypingTarget(place('<div contenteditable="true"></div>'))).toBe(true)
      expect(isTypingTarget(place('<div contenteditable=""></div>'))).toBe(true)
   })

   it('is true for an element with the textbox role', () => {
      expect(isTypingTarget(place('<div role="textbox"></div>'))).toBe(true)
   })

   it('is true for an element inside any of them', () => {
      const editable = place('<div contenteditable="true"><p><span id="inner">text</span></p></div>')
      expect(isTypingTarget(editable.querySelector('#inner'))).toBe(true)
      const textbox = place('<div role="textbox"><span id="inside">text</span></div>')
      expect(isTypingTarget(textbox.querySelector('#inside'))).toBe(true)
   })

   it('is false for an element that takes no typing', () => {
      expect(isTypingTarget(place('<div></div>'))).toBe(false)
      expect(isTypingTarget(place('<button type="button">Go</button>'))).toBe(false)
      expect(isTypingTarget(place('<div contenteditable="false"><span id="locked">text</span></div>').querySelector('#locked'))).toBe(false)
   })

   it('is false for no target and for a target that is not an element', () => {
      expect(isTypingTarget(null)).toBe(false)
      expect(isTypingTarget(window)).toBe(false)
      expect(isTypingTarget(document)).toBe(false)
   })
})
