/** The small rounded square that names a guide category's color in menus and lists. The color is data, drawn as given. */
export function GuideCategoryChip({ color }: { color: string }) {
   return (
      <span
         aria-hidden="true"
         data-guide-chip=""
         className="inline-block h-[11px] w-[11px] shrink-0 rounded-[3px] shadow-[inset_0_0_0_1px_#00000026]"
         style={{ background: color }}
      />
   )
}
