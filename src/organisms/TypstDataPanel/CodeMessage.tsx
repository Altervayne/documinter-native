// -- React Imports --
import { Fragment } from 'react'

// -- Type Imports --
import type { FieldMessage } from '../../lib/typst/press/fieldMoveText'

/** A Data panel message with its paths and keys set in mono. */
export function CodeMessage({ message }: { message: FieldMessage }) {
   const parts = message.template.split(/\{(\w+)\}/)
   return (
      <>
         {parts.map((part, index) => {
            // Split with a capture group: the odd parts are placeholder names.
            if (index % 2 === 0) return <Fragment key={index}>{part}</Fragment>
            const value = message.values[part]
            if (value === undefined) return <Fragment key={index}>{`{${part}}`}</Fragment>
            return message.code.includes(part)
               ? <code key={index} className="font-mono text-[11px] text-data">{value}</code>
               : <Fragment key={index}>{value}</Fragment>
         })}
      </>
   )
}
