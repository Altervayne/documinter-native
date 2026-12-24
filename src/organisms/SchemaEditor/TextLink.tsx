/** A way out of what the text before it says. */
export function TextLink({ label, onClick }: { label: string; onClick: () => void }) {
   return <button type="button" onClick={onClick} className="cursor-pointer font-sans text-xs font-medium text-accent-text underline decoration-accent-text/40 underline-offset-2 hover:decoration-current">{label}</button>
}
