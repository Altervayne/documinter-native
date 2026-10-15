// -- Icon Imports --
import { Braces, Brackets, Calendar, Hash, Image, Palette, ToggleLeft, Type } from 'lucide-react'

// -- Type Imports --
import type { DataFieldType } from '../lib/typst/model/types'

interface DataTypeIconProps {
   type:       DataFieldType
   size?:      number
   className?: string
}

/** The glyph of a data type. None is a block glyph, so a field never reads as a block of the catalog. */
export function DataTypeIcon({ type, size = 13, className }: DataTypeIconProps) {
   switch (type) {
      case 'string':  return <Type size={size} className={className} />
      case 'number':  return <Hash size={size} className={className} />
      case 'boolean': return <ToggleLeft size={size} className={className} />
      case 'date':    return <Calendar size={size} className={className} />
      case 'color':   return <Palette size={size} className={className} />
      case 'image':   return <Image size={size} className={className} />
      case 'array':   return <Brackets size={size} className={className} />
      case 'object':  return <Braces size={size} className={className} />
   }
}
