import { describe, it, expect } from 'vitest'
import { crc32, zipStore } from './zipStore'

interface ReadEntry {
   path:           string
   flags:          number
   method:         number
   crc:            number
   size:           number
   data:           Uint8Array
   localOffset:    number
}

/** Reads an archive back through its central directory, checking each local header against it. */
function readZip(bytes: Uint8Array): { entries: ReadEntry[]; entryCount: number } {
   const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
   const endOffset = bytes.length - 22
   expect(view.getUint32(endOffset, true)).toBe(0x06054b50)
   const entryCount = view.getUint16(endOffset + 10, true)
   const centralSize = view.getUint32(endOffset + 12, true)
   const centralOffset = view.getUint32(endOffset + 16, true)
   expect(centralOffset + centralSize).toBe(endOffset)

   const decoder = new TextDecoder()
   const entries: ReadEntry[] = []
   let cursor = centralOffset
   for (let index = 0; index < entryCount; index += 1) {
      expect(view.getUint32(cursor, true)).toBe(0x02014b50)
      const flags = view.getUint16(cursor + 8, true)
      const method = view.getUint16(cursor + 10, true)
      const crc = view.getUint32(cursor + 16, true)
      const size = view.getUint32(cursor + 20, true)
      expect(view.getUint32(cursor + 24, true)).toBe(size)
      const nameLength = view.getUint16(cursor + 28, true)
      const localOffset = view.getUint32(cursor + 42, true)
      const path = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength))

      expect(view.getUint32(localOffset, true)).toBe(0x04034b50)
      expect(view.getUint32(localOffset + 14, true)).toBe(crc)
      expect(view.getUint32(localOffset + 18, true)).toBe(size)
      const localNameLength = view.getUint16(localOffset + 26, true)
      expect(decoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength))).toBe(path)
      const dataStart = localOffset + 30 + localNameLength
      entries.push({ path, flags, method, crc, size, data: bytes.subarray(dataStart, dataStart + size), localOffset })
      cursor += 46 + nameLength
   }
   return { entries, entryCount }
}

describe('crc32', () => {
   it('matches the standard check value', () => {
      expect(crc32(new TextEncoder().encode('123456789')).toString(16)).toBe('cbf43926')
   })

   it('is zero for no bytes', () => {
      expect(crc32(new Uint8Array())).toBe(0)
   })
})

describe('zipStore', () => {
   const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 3])

   it('writes every entry stored, in order, with its CRC and a UTF-8 name', () => {
      const archive = zipStore([
         { path: 'rapport-trimestriel.typ', data: '= Résultats\n' },
         { path: 'assets/0123456789abcdef0123456789abcdef.png', data: png },
      ], new Date(2026, 8, 24, 10, 30, 12))
      const { entries, entryCount } = readZip(archive)

      expect(entryCount).toBe(2)
      expect(entries.map(entry => entry.path)).toEqual(['rapport-trimestriel.typ', 'assets/0123456789abcdef0123456789abcdef.png'])
      for (const entry of entries) {
         expect(entry.method).toBe(0)
         expect(entry.flags & 0x0800).toBe(0x0800)
         expect(entry.crc).toBe(crc32(entry.data))
      }
      expect(new TextDecoder().decode(entries[0].data)).toBe('= Résultats\n')
      expect(entries[1].data).toEqual(png)
      expect(entries[0].localOffset).toBe(0)
   })

   it('keeps accented names intact as UTF-8', () => {
      const archive = zipStore([{ path: 'dossier/équipe-été.typ', data: 'x' }])
      const { entries } = readZip(archive)
      expect(entries[0].path).toBe('dossier/équipe-été.typ')
      // "é" is two UTF-8 bytes, so the stored name is longer than the string.
      expect(new TextEncoder().encode(entries[0].path).length).toBeGreaterThan(entries[0].path.length)
   })

   it('stamps the local date and time in the DOS fields', () => {
      const archive = zipStore([{ path: 'a.typ', data: '' }], new Date(2026, 8, 24, 10, 30, 12))
      const view = new DataView(archive.buffer)
      expect(view.getUint16(10, true)).toBe((10 << 11) | (30 << 5) | 6)
      expect(view.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (9 << 5) | 24)
   })

   it('writes a valid empty archive', () => {
      const archive = zipStore([])
      expect(archive.length).toBe(22)
      expect(readZip(archive).entryCount).toBe(0)
   })

   it('refuses a duplicate, empty or absolute path', () => {
      expect(() => zipStore([{ path: 'a.typ', data: '' }, { path: 'a.typ', data: '' }])).toThrow(/Duplicate/)
      expect(() => zipStore([{ path: '', data: '' }])).toThrow(/Invalid/)
      expect(() => zipStore([{ path: '/a.typ', data: '' }])).toThrow(/Invalid/)
   })
})
