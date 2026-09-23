import type { SWMessage, SWResponse } from '../../shared/messages'

/** Send a message to the service worker. Rejects on transport failure; SW-level
 * failures come back as `{ type: 'ERROR' }`. */
export function sendMessage(msg: SWMessage): Promise<SWResponse> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (response: SWResponse) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError)
      resolve(response)
    })
  })
}

/** Like sendMessage, but narrows to the expected response type and throws on
 * ERROR or a mismatched reply. */
export async function request<T extends SWResponse['type']>(
  msg: SWMessage,
  expect: T,
): Promise<Extract<SWResponse, { type: T }>> {
  const resp = await sendMessage(msg)
  if (resp.type === 'ERROR') throw new Error(resp.message)
  if (resp.type !== expect) throw new Error(`Unexpected response: ${resp.type}`)
  return resp as Extract<SWResponse, { type: T }>
}

export function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message)
  return String(err)
}

export function openLibraryPage(hash = ''): void {
  chrome.tabs.create({ url: chrome.runtime.getURL('src/popup/full-page.html') + hash })
}
