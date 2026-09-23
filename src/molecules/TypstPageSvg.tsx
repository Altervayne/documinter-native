// #############
// # COMPONENT #
// #############

interface TypstPageSvgProps {
   svg: string
}

/** Injects one compiled page's SVG. Isolated in its own component so it is memoized on `svg` (React
 *  Compiler): when the document recompiles, a page whose SVG did not change is skipped entirely and its DOM
 *  is never re-parsed, so only the page(s) that actually changed swap. The compiler output is trusted (the
 *  bundled Typst compiler over the user's own document), not arbitrary external HTML. */
export function TypstPageSvg({ svg }: TypstPageSvgProps) {
   return (
      <div
         className="[&_svg]:block [&_svg]:w-full [&_svg]:h-auto [&_svg]:pointer-events-none"
         dangerouslySetInnerHTML={{ __html: svg }}
      />
   )
}
