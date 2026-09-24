/*
 * A store-only zip writer: every entry is written uncompressed, with its CRC-32, a local header, a central
 * directory record and the end record, and names flagged as UTF-8 so accented names survive every reader.
 * Storing is enough for what it packs (PNG and JPEG are already compressed, Typst sources are small) and keeps
 * the writer free of any dependency. No zip64: an archive stays under 4 GB and 65535 entries, and `zipStore`
 * refuses anything larger rather than writing a broken file.
 */

// #############
// # CONSTANTS #
// #############

const LOCAL_HEADER_SIGNATURE   = 0x04034b50
const CENTRAL_HEADER_SIGNATURE = 0x02014b50
const END_RECORD_SIGNATURE     = 0x06054b50

const LOCAL_HEADER_LENGTH   = 30
const CENTRAL_HEADER_LENGTH = 46
const END_RECORD_LENGTH     = 22

// 2.0: the lowest version that knows folders in names.
const VERSION_NEEDED = 20
// Bit 11: the name is UTF-8.
const UTF8_NAME_FLAG = 0x0800
const METHOD_STORED  = 0

const MAX_ENTRY_COUNT = 0xffff
const MAX_OFFSET      = 0xffffffff

const DOS_EPOCH_YEAR = 1980

const CRC_TABLE = buildCrcTable()

// #########
// # TYPES #
// #########

/** One file of an archive: its path inside the archive (forward slashes, no leading slash) and its content,
 *  text written as UTF-8. */
export interface ZipEntry {
   path: string
   data: string | Uint8Array
}

// ###########
// # HELPERS #
// ###########

function buildCrcTable(): Uint32Array {
   const table = new Uint32Array(256)
   for (let index = 0; index < 256; index += 1) {
      let value = index
      for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1)
      table[index] = value >>> 0
   }
   return table
}

/** The CRC-32 (IEEE 802.3) of `bytes`, as zip stores it. */
export function crc32(bytes: Uint8Array): number {
   let crc = 0xffffffff
   for (let index = 0; index < bytes.length; index += 1) crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8)
   return (crc ^ 0xffffffff) >>> 0
}

/** The MS-DOS time and date fields of a local time, clamped to the format's first year. */
function dosDateTime(date: Date): { time: number; day: number } {
   const year = Math.max(date.getFullYear(), DOS_EPOCH_YEAR)
   const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
   const day  = ((year - DOS_EPOCH_YEAR) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
   return { time, day }
}

function concatenate(parts: readonly Uint8Array[]): Uint8Array {
   const total = parts.reduce((sum, part) => sum + part.length, 0)
   const out = new Uint8Array(total)
   let cursor = 0
   for (const part of parts) {
      out.set(part, cursor)
      cursor += part.length
   }
   return out
}

// ##############
// # PUBLIC API #
// ##############

/** The whole archive for `entries`, in order, stamped with `date`. Throws on a duplicate or empty path, or an
 *  archive past the format's 32-bit limits; nothing is returned half-built. */
export function zipStore(entries: readonly ZipEntry[], date: Date = new Date()): Uint8Array {
   if (entries.length > MAX_ENTRY_COUNT) throw new Error('Too many entries for a zip without zip64')
   const encoder = new TextEncoder()
   const { time, day } = dosDateTime(date)
   const seen = new Set<string>()
   const locals: Uint8Array[] = []
   const centrals: Uint8Array[] = []
   let offset = 0

   for (const entry of entries) {
      if (entry.path === '' || entry.path.startsWith('/')) throw new Error(`Invalid zip entry path: ${entry.path}`)
      if (seen.has(entry.path)) throw new Error(`Duplicate zip entry path: ${entry.path}`)
      seen.add(entry.path)
      const name = encoder.encode(entry.path)
      const data = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data
      const crc = crc32(data)

      const local = new DataView(new ArrayBuffer(LOCAL_HEADER_LENGTH))
      local.setUint32(0, LOCAL_HEADER_SIGNATURE, true)
      local.setUint16(4, VERSION_NEEDED, true)
      local.setUint16(6, UTF8_NAME_FLAG, true)
      local.setUint16(8, METHOD_STORED, true)
      local.setUint16(10, time, true)
      local.setUint16(12, day, true)
      local.setUint32(14, crc, true)
      local.setUint32(18, data.length, true)
      local.setUint32(22, data.length, true)
      local.setUint16(26, name.length, true)
      local.setUint16(28, 0, true)
      locals.push(new Uint8Array(local.buffer), name, data)

      const central = new DataView(new ArrayBuffer(CENTRAL_HEADER_LENGTH))
      central.setUint32(0, CENTRAL_HEADER_SIGNATURE, true)
      central.setUint16(4, VERSION_NEEDED, true)
      central.setUint16(6, VERSION_NEEDED, true)
      central.setUint16(8, UTF8_NAME_FLAG, true)
      central.setUint16(10, METHOD_STORED, true)
      central.setUint16(12, time, true)
      central.setUint16(14, day, true)
      central.setUint32(16, crc, true)
      central.setUint32(20, data.length, true)
      central.setUint32(24, data.length, true)
      central.setUint16(28, name.length, true)
      central.setUint32(42, offset, true)
      centrals.push(new Uint8Array(central.buffer), name)

      offset += LOCAL_HEADER_LENGTH + name.length + data.length
      if (offset > MAX_OFFSET) throw new Error('Archive too large for a zip without zip64')
   }

   const centralSize = centrals.reduce((sum, part) => sum + part.length, 0)
   const end = new DataView(new ArrayBuffer(END_RECORD_LENGTH))
   end.setUint32(0, END_RECORD_SIGNATURE, true)
   end.setUint16(8, entries.length, true)
   end.setUint16(10, entries.length, true)
   end.setUint32(12, centralSize, true)
   end.setUint32(16, offset, true)
   return concatenate([...locals, ...centrals, new Uint8Array(end.buffer)])
}
