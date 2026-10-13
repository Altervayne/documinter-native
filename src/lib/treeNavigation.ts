/**
 * Scroll a canvas element into view and flash it with the accent colour. IntersectionObserver so the
 * flash fires whether the target is already visible or only once the smooth-scroll reaches it; the rAF
 * waits for layout to settle before adding the animation class.
 */
export function scrollAndFlash(
   selector:    string,
   scrollBlock: ScrollLogicalPosition = 'start',
): void {
   const target = document.querySelector(selector)
   if (!(target instanceof HTMLElement)) return

   target.scrollIntoView({ behavior: 'smooth', block: scrollBlock })

   const observer = new IntersectionObserver((entries, obs) => {
      const entry = entries[0]
      if (!entry.isIntersecting) return
      obs.disconnect()
      requestAnimationFrame(() => {
         target.classList.add('doc-tree-nav-target')
         target.addEventListener(
            'animationend',
            () => target.classList.remove('doc-tree-nav-target'),
            { once: true },
         )
      })
   }, { threshold: 0.1 })

   observer.observe(target)
}

/** Put the caret in a block's source editor on a 1-based line, with that line selected, so a compile error
 *  opens where it happened. A block without a source textarea, or no line, is left alone. */
export function focusBlockSourceLine(blockId: string, line: number | null): void {
   if (line === null) return
   const textarea = document.querySelector(`[data-block-id="${blockId}"] textarea`)
   if (!(textarea instanceof HTMLTextAreaElement)) return
   const lines = textarea.value.split('\n')
   const lineIndex = Math.min(Math.max(line, 1), lines.length) - 1
   const lineStart = lines.slice(0, lineIndex).reduce((offset, text) => offset + text.length + 1, 0)
   textarea.focus({ preventScroll: true })
   textarea.setSelectionRange(lineStart, lineStart + lines[lineIndex].length)
}

/** Scroll one scroll container (smoothly, unless `behavior` says otherwise) so the target sits in its vertical
 *  center, and with `horizontal` in its horizontal center too (a zoomed page wider than its pane). Unlike
 *  `scrollIntoView`, only that container moves, never the target's outer ancestors, so a reveal in one pane leaves
 *  the surrounding workspace where it is. */
export function scrollToCenterWithin(scroller: HTMLElement, target: Element, options: { horizontal?: boolean; behavior?: ScrollBehavior } = {}): void {
   const scrollerRect = scroller.getBoundingClientRect()
   const targetRect   = target.getBoundingClientRect()
   const top = scroller.scrollTop + targetRect.top - scrollerRect.top - (scroller.clientHeight - targetRect.height) / 2
   const left = scroller.scrollLeft + targetRect.left - scrollerRect.left - (scroller.clientWidth - targetRect.width) / 2
   const behavior = options.behavior ?? 'smooth'
   scroller.scrollTo(options.horizontal === true
      ? { top: Math.max(0, top), left: Math.max(0, left), behavior }
      : { top: Math.max(0, top), behavior })
}
