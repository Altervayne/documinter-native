// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const host = vi.hoisted(() => ({ tauri: true, openUrl: vi.fn(async (_url: string) => undefined) }))

vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: host.openUrl }))
vi.mock('./platform', () => ({ isTauri: () => host.tauri }))

import { externalUrlOf, installExternalLinkGuard } from './externalLinks'
import { clearErrorLog, getErrorSnapshot } from './errors'

// The guard is what keeps a clicked link from replacing the whole app window: these tests dispatch real
// events on real anchors and check what the guard did with the default action and the opener.

let uninstall: () => void
let nativeOpen: ReturnType<typeof vi.fn>

beforeEach(() => {
   host.tauri = true
   host.openUrl.mockReset()
   host.openUrl.mockResolvedValue(undefined)
   clearErrorLog()
   nativeOpen = vi.fn(() => null)
   window.open = nativeOpen as unknown as typeof window.open
   uninstall = installExternalLinkGuard()
})

afterEach(() => {
   uninstall()
   document.body.innerHTML = ''
})

/** Mounts `markup`, dispatches a cancelable mouse event on `selector` and says whether the guard had already
 *  cancelled the default by the time the event reached the bubble phase. The bubble listener then cancels it
 *  itself, so jsdom never tries a real navigation. */
function fire(markup: string, selector: string, init: MouseEventInit & { type?: 'click' | 'auxclick' } = {}): boolean {
   document.body.innerHTML = markup
   const target = document.querySelector(selector)!
   const { type = 'click', ...rest } = init
   const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...rest })
   let preventedByGuard = false
   const observe = (seen: Event) => { preventedByGuard = seen.defaultPrevented; seen.preventDefault() }
   document.addEventListener(type, observe)
   target.dispatchEvent(event)
   document.removeEventListener(type, observe)
   return preventedByGuard
}

describe('externalUrlOf', () => {
   it('accepts the four system schemes and nothing else', () => {
      expect(externalUrlOf('https://example.com/a')).toBe('https://example.com/a')
      expect(externalUrlOf('HTTP://example.com')).toBe('http://example.com/')
      expect(externalUrlOf('mailto:a@b.co')).toBe('mailto:a@b.co')
      expect(externalUrlOf('tel:+33123456789')).toBe('tel:+33123456789')
      expect(externalUrlOf('javascript:alert(1)')).toBeNull()
      expect(externalUrlOf('file:///C:/secret.txt')).toBeNull()
      expect(externalUrlOf('data:text/html,hi')).toBeNull()
      expect(externalUrlOf('blob:https://x/1')).toBeNull()
      expect(externalUrlOf('//example.com')).toBeNull()
      expect(externalUrlOf('/relative/path')).toBeNull()
      expect(externalUrlOf('page.html')).toBeNull()
      expect(externalUrlOf('')).toBeNull()
   })
})

describe('external links in a rendered document', () => {
   it('opens an https link through the opener and cancels the navigation', () => {
      const prevented = fire('<p><a href="https://example.com/x">go <b id="inner">now</b></a></p>', '#inner')
      expect(prevented).toBe(true)
      expect(host.openUrl).toHaveBeenCalledTimes(1)
      expect(host.openUrl).toHaveBeenCalledWith('https://example.com/x')
   })

   it('opens mailto and tel links the same way', () => {
      fire('<a id="link" href="mailto:me@example.com">mail</a>', '#link')
      fire('<a id="link" href="tel:+33123456789">call</a>', '#link')
      expect(host.openUrl).toHaveBeenNthCalledWith(1, 'mailto:me@example.com')
      expect(host.openUrl).toHaveBeenNthCalledWith(2, 'tel:+33123456789')
   })

   it('opens on a middle click too', () => {
      const prevented = fire('<a id="link" href="https://example.com">x</a>', '#link', { type: 'auxclick', button: 1 })
      expect(prevented).toBe(true)
      expect(host.openUrl).toHaveBeenCalledWith('https://example.com/')
   })

   it('ignores a right-button auxclick', () => {
      const prevented = fire('<a id="link" href="https://example.com">x</a>', '#link', { type: 'auxclick', button: 2 })
      expect(prevented).toBe(false)
      expect(host.openUrl).not.toHaveBeenCalled()
   })

   it('opens a link inside an SVG, read from its xlink href', () => {
      document.body.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><a id="svg-link" xlink:href="https://example.com/svg"><text id="label">t</text></a></svg>'
      const event = new MouseEvent('click', { bubbles: true, cancelable: true })
      document.querySelector('#label')!.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
      expect(host.openUrl).toHaveBeenCalledWith('https://example.com/svg')
   })

   it('reports a failed open instead of throwing', async () => {
      host.openUrl.mockRejectedValue(new Error('no handler'))
      fire('<a id="link" href="https://example.com">x</a>', '#link')
      await vi.waitFor(() => expect(getErrorSnapshot().session.some(entry => entry.operation === 'link.open')).toBe(true))
   })
})

describe('links the guard leaves alone', () => {
   it('lets an in-document anchor reach its own handler', () => {
      const handler = vi.fn()
      document.addEventListener('click', handler)
      const prevented = fire('<a id="link" href="#section-2">jump</a>', '#link')
      document.removeEventListener('click', handler)
      expect(handler).toHaveBeenCalledTimes(1)
      expect(prevented).toBe(false)
      expect(host.openUrl).not.toHaveBeenCalled()
   })

   it('leaves a download anchor and an anchor with no href', () => {
      expect(fire('<a id="link" href="blob:https://app/1" download="x.pdf">save</a>', '#link')).toBe(false)
      expect(fire('<a id="link">nothing</a>', '#link')).toBe(false)
      expect(host.openUrl).not.toHaveBeenCalled()
   })

   it('ignores a click that is not on a link', () => {
      expect(fire('<button id="button">ok</button>', '#button')).toBe(false)
   })
})

describe('links that would navigate the window', () => {
   it.each([
      ['javascript:', 'javascript:alert(1)'],
      ['file:', 'file:///C:/Windows/win.ini'],
      ['relative path', '/settings'],
      ['relative file', 'other.html'],
      ['empty href', ''],
      ['protocol-relative', '//example.com/x'],
      ['data:', 'data:text/html,hello'],
   ])('blocks a %s link without opening anything', (_label, href) => {
      const prevented = fire(`<a id="link" href="${href}">x</a>`, '#link')
      expect(prevented).toBe(true)
      expect(host.openUrl).not.toHaveBeenCalled()
      expect(nativeOpen).not.toHaveBeenCalled()
   })

   it('blocks a middle click on one too', () => {
      expect(fire('<a id="link" href="/x">x</a>', '#link', { type: 'auxclick', button: 1 })).toBe(true)
      expect(host.openUrl).not.toHaveBeenCalled()
   })
})

describe('links in editable text', () => {
   const EDITABLE = '<div contenteditable="true" data-rich="true"><a id="link" href="https://example.com/e">link</a></div>'

   it('does not open on a plain click, and the webview still does not follow it', () => {
      const prevented = fire(EDITABLE, '#link')
      expect(prevented).toBe(true)
      expect(host.openUrl).not.toHaveBeenCalled()
   })

   it('does not open on a middle click', () => {
      fire(EDITABLE, '#link', { type: 'auxclick', button: 1 })
      expect(host.openUrl).not.toHaveBeenCalled()
   })

   it('opens on Ctrl+click and on Cmd+click', () => {
      fire(EDITABLE, '#link', { ctrlKey: true })
      fire(EDITABLE, '#link', { metaKey: true })
      expect(host.openUrl).toHaveBeenCalledTimes(2)
      expect(host.openUrl).toHaveBeenCalledWith('https://example.com/e')
   })

   it('still lets the editor see a plain click, to place the caret or open the link panel', () => {
      const handler = vi.fn()
      document.addEventListener('click', handler)
      fire(EDITABLE, '#link')
      document.removeEventListener('click', handler)
      expect(handler).toHaveBeenCalledTimes(1)
   })
})

describe('outside the Tauri shell', () => {
   it('falls back to the browser window.open with no opener', () => {
      host.tauri = false
      const prevented = fire('<a id="link" href="https://example.com/web">x</a>', '#link')
      expect(prevented).toBe(true)
      expect(host.openUrl).not.toHaveBeenCalled()
      expect(nativeOpen).toHaveBeenCalledWith('https://example.com/web', '_blank', 'noopener')
   })
})

describe('window.open and form submits', () => {
   it('routes an external window.open to the opener and returns no window', () => {
      expect(window.open('https://example.com/pop')).toBeNull()
      expect(host.openUrl).toHaveBeenCalledWith('https://example.com/pop')
   })

   it('swallows any other window.open', () => {
      expect(window.open('/settings')).toBeNull()
      expect(window.open('javascript:alert(1)')).toBeNull()
      expect(window.open()).toBeNull()
      expect(host.openUrl).not.toHaveBeenCalled()
   })

   it('cancels a native form submit', () => {
      document.body.innerHTML = '<form id="form" action="/go"><input name="q"></form>'
      const event = new Event('submit', { bubbles: true, cancelable: true })
      document.querySelector('#form')!.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
   })

   it('puts window.open back when the guard is removed', () => {
      uninstall()
      expect(window.open).toBe(nativeOpen)
      uninstall = installExternalLinkGuard()
   })
})
