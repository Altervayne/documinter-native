// -- React Imports --
import { Fragment } from 'react'
import type { ReactNode } from 'react'

interface SentenceProps {
   /** A sentence with `{name}` places. */
   text:  string
   parts: Readonly<Record<string, ReactNode>>
}

/** A sentence whose places are drawn, such as a name in bold. */
export function Sentence({ text, parts }: SentenceProps) {
   return text.split(/(\{\w+\})/).map((part, index) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1]
      return <Fragment key={index}>{name !== undefined && Object.hasOwn(parts, name) ? parts[name] : part}</Fragment>
   })
}
