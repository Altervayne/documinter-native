/*
 * A stand-in for the browser clipboard in tests: typed entries held the way a real one holds them, the async API on
 * `navigator.clipboard`, and switches that make a read or a write fail or keep only the plain text. Test support only.
 */

class FakeClipboardItem {
   readonly entries: Record<string, Blob>
   constructor(entries: Record<string, Blob>) {
      this.entries = entries
   }
   get types(): string[] { return Object.keys(this.entries) }
   async getType(type: string): Promise<Blob> {
      if (!(type in this.entries)) throw new Error('NotFoundError')
      return this.entries[type]
   }
}

export interface FakeClipboard {
   items:     FakeClipboardItem[]
   failRead:  boolean
   failWrite: boolean
   /** Keeps only the plain text of a write, as a webview that drops custom formats does. */
   textOnly:  boolean
   /** Another program copies this text. */
   copyElsewhere: (text: string) => void
}

export function textOfBlob(blob: Blob): Promise<string> {
   return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
   })
}

function denied(): never {
   throw Object.assign(new Error('denied'), { name: 'NotAllowedError' })
}

export function installFakeClipboard(): FakeClipboard {
   const fake: FakeClipboard = {
      items: [], failRead: false, failWrite: false, textOnly: false,
      copyElsewhere: text => { fake.items = [new FakeClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }) })] },
   }
   Object.defineProperty(globalThis, 'ClipboardItem', { configurable: true, value: FakeClipboardItem })
   Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: {
         async write(items: FakeClipboardItem[]) {
            if (fake.failWrite) denied()
            fake.items = fake.textOnly ? items.map(item => new FakeClipboardItem({ 'text/plain': item.entries['text/plain'] })) : items
         },
         async read() {
            if (fake.failRead) denied()
            return fake.items
         },
         async writeText(text: string) {
            if (fake.failWrite) denied()
            fake.copyElsewhere(text)
         },
         async readText() {
            if (fake.failRead) denied()
            const item = fake.items.find(candidate => candidate.types.includes('text/plain'))
            return item === undefined ? '' : textOfBlob(item.entries['text/plain'])
         },
      },
   })
   return fake
}

export function removeFakeClipboard(): void {
   Reflect.deleteProperty(globalThis, 'ClipboardItem')
   Reflect.deleteProperty(globalThis.navigator, 'clipboard')
}
