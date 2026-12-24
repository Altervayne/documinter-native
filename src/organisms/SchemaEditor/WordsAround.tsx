interface WordsAroundProps {
   /** A sentence with `{name}` places. */
   text:   string
   /** Field names and paths, set in mono. */
   values: Readonly<Record<string, string>>
   /** Values that are words of the sentence. */
   plain?: Readonly<Record<string, string>>
}

/** A sentence with the names of fields standing out in it. */
export function WordsAround({ text, values, plain = {} }: WordsAroundProps) {
   return text.split(/(\{\w+\})/).map((part, index) => {
      const name = /^\{(\w+)\}$/.exec(part)?.[1]
      if (name === undefined) return part
      return Object.hasOwn(values, name) ? <code key={index} className="font-mono text-xs">{values[name]}</code> : plain[name] ?? part
   })
}
