import type { Progress, Song } from '../schemas/song'

export type LibraryState = { songs: Song[]; progress: Progress }
let connection: Promise<IDBDatabase> | undefined
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('fm-1-studio', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('library')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      connection = undefined
      reject(request.error)
    }
  }))
}
export async function readLibrary() {
  const db = await database()
  return new Promise<LibraryState | undefined>((resolve, reject) => {
    const request = db
      .transaction('library')
      .objectStore('library')
      .get('state')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function writeLibrary(library: LibraryState) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('library', 'readwrite')
    transaction.objectStore('library').put(library, 'state')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.onerror = () => reject(transaction.error)
  })
}
export function download(name: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  )
  const link = Object.assign(document.createElement('a'), {
    href: url,
    download: name,
  })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
