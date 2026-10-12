// -- Util Imports --
import { clsx } from '../../lib/clsx'

/** The full error message in a selectable mono box that scrolls past its cap. `tall` is the report box of
 *  the log and the whole-app fallback. */
export function ErrorMessageBox({ text, tall = false }: { text: string; tall?: boolean }) {
   return (
      <div
         className={clsx(
            'overflow-auto rounded-md border border-border font-mono whitespace-pre-wrap break-words text-text select-text',
            tall
               ? 'max-h-[230px] px-2.5 py-2 bg-raised text-[10.5px] leading-[1.55]'
               : 'max-h-[120px] px-2 py-1.5 bg-control text-[11px] leading-normal',
         )}
      >
         {text}
      </div>
   )
}
