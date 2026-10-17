import { useRef } from 'react'
import { tokenize } from '../lib/highlight/tokenize'
import { markdownRules } from '../lib/highlight/languages/markdown'
import { json } from '../lib/highlight/languages/json'

// #########
// # TYPES #
// #########

interface HighlightedTextareaProps {
   value:        string
   language:     'markdown' | 'json'
   onChange:     (event: React.ChangeEvent<HTMLTextAreaElement>) => void
   /** No event arg: a `() => void` is assignable to React's FocusEventHandler. */
   onFocus?:     () => void
   onBlur?:      () => void
   onKeyDown?:   (event: React.KeyboardEvent<HTMLTextAreaElement>) => void
   placeholder?: string
   /** The accessible name of the textarea, for a field that has no visible label. */
   ariaLabel?:   string
   /** Classes for the box around the two layers (size, border, background). The default fills its flex parent. */
   className?:   string
   /** Replaces the shared font metrics (see below) for a field that is not the Markdown panel. */
   metrics?:     string
}

// #######################
// # SHARED FONT METRICS #
// #######################
// Applied identically to both the backdrop and the textarea: every property that affects glyph
// position, so the two stay aligned. Keep them in sync, and add no border to either (a border shifts
// the content box).

const METRIC_CLASSES =
   'font-mono text-sm leading-relaxed p-5 whitespace-pre-wrap break-words [tab-size:4]'

const RULES = { markdown: markdownRules, json: json.rules }

// #############
// # COMPONENT #
// #############

export function HighlightedTextarea({
   value,
   language,
   onChange,
   onFocus,
   onBlur,
   onKeyDown,
   placeholder,
   ariaLabel,
   className = 'flex-1',
   metrics = METRIC_CLASSES,
}: HighlightedTextareaProps) {

   const backdropRef = useRef<HTMLDivElement>(null)

   // The trailing '\n ' keeps the backdrop from ending up shorter than the textarea when the cursor
   // sits on the last empty line.
   const highlightedHtml = tokenize(value + '\n ', RULES[language])

   // The backdrop is overflow:hidden, so only a programmatic scroll keeps it aligned with the textarea.
   function handleScroll(event: React.UIEvent<HTMLTextAreaElement>) {
      if (backdropRef.current) {
         backdropRef.current.scrollTop  = event.currentTarget.scrollTop
         backdropRef.current.scrollLeft = event.currentTarget.scrollLeft
      }
   }

   return (
      <div className={`relative overflow-hidden ${className}`}>

         {/* The backdrop under the textarea, holding the tokenized HTML. */}
         <div
            ref={backdropRef}
            aria-hidden="true"
            className={`tok-backdrop ${metrics} absolute inset-0 overflow-hidden pointer-events-none select-none text-text`}
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
         />

         {/* The textarea on top: its text is transparent so the backdrop's coloured spans show through,
             with caret-color restoring a visible caret. */}
         <textarea
            className={`${metrics} absolute inset-0 w-full h-full overflow-auto [scrollbar-gutter:stable] bg-transparent text-transparent [caret-color:var(--color-text)] resize-none border-0 focus:outline-none placeholder:text-faint`}
            value={value}
            onChange={onChange}
            onFocus={onFocus}
            onBlur={onBlur}
            onKeyDown={onKeyDown}
            onScroll={handleScroll}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            placeholder={placeholder}
            aria-label={ariaLabel}
         />
      </div>
   )
}
