/*
 * Pure string and HTML utilities with no dependencies on document types. They live here, not in
 * document.ts, because they operate on raw strings with no knowledge of the block/section model.
 */

/** Escape a value for safe HTML insertion. Covers &, <, >, and ". */
export function esc(str: unknown): string {
   return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
}

/** Image `src` values the app itself writes: a base64 data URL of a raster or SVG type. */
const SAFE_IMAGE_SRC_PATTERN = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i

/** Link schemes an exported document may carry. A value with no scheme (a `#anchor` or a relative path) is safe. */
const SAFE_LINK_SCHEMES = new Set(['http', 'https', 'mailto', 'tel'])

/** The `src` itself when it is an image data URL of an allowed type, otherwise an empty string, which
 *  callers read as "no image". Any other scheme (`javascript:`, other `data:` types, remote URLs) is dropped. */
export function safeImageSrc(src: unknown): string {
   return typeof src === 'string' && SAFE_IMAGE_SRC_PATTERN.test(src) ? src : ''
}

/** The value when it is a finite number, otherwise the fallback. Guards numbers a document supplies before
 *  they are written into a `style` or attribute, where a string could carry CSS. */
export function finiteNumber(value: unknown, fallback: number): number {
   return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** True when a link target is safe to write into an `href`: no scheme, or an allowed one. Whitespace and
 *  control characters are stripped first, because browsers ignore them inside a scheme (`java\tscript:`). */
export function isSafeLinkHref(href: unknown): boolean {
   if (typeof href !== 'string') return false
   // eslint-disable-next-line no-control-regex
   const compact = href.replace(/[\u0000-\u0020]/g, '')
   const scheme  = /^([a-z][a-z0-9+.-]*):/i.exec(compact)
   return scheme === null || SAFE_LINK_SCHEMES.has(scheme[1].toLowerCase())
}

/** Strip all HTML tags, leaving only the text content. */
export function stripTags(s: string): string {
   return s.replace(/<[^>]+>/g, '')
}

/**
 * Sanitize innerHTML from a rich ContentEditable down to <strong>/<em>/<u>/<s>/<a>/<br>. <b>/<i> and
 * browser-produced bold/italic/underline style spans fold to their semantic tags; everything else keeps
 * its text but loses its tags. A trailing browser-added <br> is stripped.
 */
export function sanitizeRichText(html: string): string {
   const parser = new DOMParser()
   const doc = parser.parseFromString(`<body>${html}</body>`, 'text/html')

   function walk(node: Node): string {
      if (node.nodeType === Node.TEXT_NODE) {
         const text = node.textContent ?? ''
         return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return ''
      const el = node as Element
      const tag = el.tagName.toLowerCase()
      if (tag === 'br') return '<br>'
      const inner = Array.from(el.childNodes).map(walk).join('')
      switch (tag) {
         case 'strong': case 'b':                    return inner ? `<strong>${inner}</strong>` : ''
         case 'em':     case 'i':                    return inner ? `<em>${inner}</em>` : ''
         case 'u':                                   return inner ? `<u>${inner}</u>` : ''
         case 's':      case 'del': case 'strike':   return inner ? `<s>${inner}</s>` : ''
         case 'a': {
            const href = (el as HTMLAnchorElement).getAttribute('href') ?? ''
            if (/^javascript:/i.test(href)) return inner
            return inner ? `<a href="${href.replace(/"/g, '&quot;')}">${inner}</a>` : ''
         }
         case 'span': {
            const style = (el as HTMLElement).style
            let result = inner
            if (style.fontWeight === 'bold' || style.fontWeight === '700') result = `<strong>${result}</strong>`
            if (style.fontStyle === 'italic') result = `<em>${result}</em>`
            if (style.textDecoration?.includes('underline')) result = `<u>${result}</u>`
            if (style.textDecoration?.includes('line-through')) result = `<s>${result}</s>`
            return result
         }
         default: return inner
      }
   }

   return Array.from(doc.body.childNodes).map(walk).join('').replace(/(<br>)+$/, '')
}

/** Convert a string to a URL-safe slug. Falls back to 'doc' for empty input. */
export function slugify(s: string): string {
   return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'doc'
}
