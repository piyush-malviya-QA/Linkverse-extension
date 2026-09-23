import React, { useRef, useState } from 'react'
import { Download, FileJson, FileSpreadsheet, Globe, Upload } from 'lucide-react'
import type { Link, Collection } from '../../../types/interfaces'
import type { Library } from '../../state/useLibrary'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { plural } from '../../lib/format'
import { toErrorMessage } from '../../lib/api'

function download(name: string, mime: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const stamp = () => new Date().toISOString().slice(0, 10)

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function toCsv(links: Link[], cols: Map<string, Collection>): string {
  const head = ['title', 'url', 'domain', 'collection', 'tags', 'pinned', 'state', 'status', 'created_at']
  const rows = links.map(l => [
    l.title, l.url, l.domain, l.collectionId ? cols.get(l.collectionId)?.name ?? '' : '',
    (l.tags ?? []).join(' '), l.pinned ? 'yes' : '', l.state ?? '', l.status, l.createdAt,
  ].map(csvCell).join(','))
  return [head.join(','), ...rows].join('\n')
}

/** Netscape bookmark file — imports into every browser and most read-later apps. */
export function toBookmarksHtml(links: Link[], collections: Collection[]): string {
  const item = (l: Link) =>
    `    <DT><A HREF="${esc(l.url)}" ADD_DATE="${Math.floor(Date.parse(l.createdAt) / 1000)}"${l.tags?.length ? ` TAGS="${esc(l.tags.join(','))}"` : ''}>${esc(l.title || l.url)}</A>`
  const groups = collections.map(c => {
    const ls = links.filter(l => l.collectionId === c.id)
    return ls.length ? `  <DT><H3>${esc(c.name)}</H3>\n  <DL><p>\n${ls.map(item).join('\n')}\n  </DL><p>` : ''
  }).filter(Boolean)
  const loose = links.filter(l => !l.collectionId || !collections.some(c => c.id === l.collectionId)).map(item)
  return `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Linkverse</TITLE>
<H1>Linkverse</H1>
<DL><p>
${[...groups, ...loose].join('\n')}
</DL><p>
`
}

export function DataSettings({ library }: { library: Library }) {
  const toast = useToast()
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const { links, collections, collectionById } = library

  async function onImport(f: File) {
    setBusy(true)
    try {
      const parsed = JSON.parse(await f.text()) as { links?: Link[] } | Link[]
      const incoming = Array.isArray(parsed) ? parsed : parsed.links ?? []
      if (!Array.isArray(incoming) || incoming.length === 0) throw new Error('No links found in that file')
      const n = await library.importLinks(incoming)
      toast({ message: n ? `Imported ${plural(n, 'link')}` : 'Everything was already saved', tone: n ? 'success' : 'info' })
    } catch (err) {
      toast({ message: `Import failed — ${toErrorMessage(err)}`, tone: 'error' })
    } finally {
      setBusy(false)
      if (file.current) file.current.value = ''
    }
  }

  const Row = ({ icon, title, desc, action }: { icon: React.ReactNode; title: string; desc: string; action: React.ReactNode }) => (
    <li className="flex items-center gap-3 px-3 py-3 border-b border-line last:border-0">
      <span className="w-8 h-8 rounded-sm bg-surface-3 text-ink-2 flex items-center justify-center shrink-0">{icon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-ink font-medium">{title}</p>
        <p className="text-2xs text-ink-3">{desc}</p>
      </div>
      {action}
    </li>
  )

  return (
    <div className="flex flex-col gap-4">
      <section>
        <h3 className="text-2xs font-semibold uppercase tracking-wider text-ink-3 mb-2">Export {plural(links.length, 'link')}</h3>
        <ul className="rounded-md border border-line bg-surface overflow-hidden">
          <Row
            icon={<FileJson size={15} />} title="JSON" desc="Full backup, re-importable here."
            action={<Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={() => download(`linkverse-${stamp()}.json`, 'application/json', JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), links, collections }, null, 2))}>Export</Button>}
          />
          <Row
            icon={<FileSpreadsheet size={15} />} title="CSV" desc="Open in Sheets, Excel or Numbers."
            action={<Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={() => download(`linkverse-${stamp()}.csv`, 'text/csv', toCsv(links, collectionById))}>Export</Button>}
          />
          <Row
            icon={<Globe size={15} />} title="Browser bookmarks" desc="HTML file any browser can import."
            action={<Button size="sm" variant="secondary" icon={<Download size={13} />} onClick={() => download(`linkverse-bookmarks-${stamp()}.html`, 'text/html', toBookmarksHtml(links, collections))}>Export</Button>}
          />
        </ul>
      </section>
      <section>
        <h3 className="text-2xs font-semibold uppercase tracking-wider text-ink-3 mb-2">Import</h3>
        <div className="flex items-center gap-3 p-3 rounded-md border border-dashed border-line-strong">
          <div className="flex-1">
            <p className="text-sm text-ink font-medium">Restore from a Linkverse JSON export</p>
            <p className="text-2xs text-ink-3">Links you already have are skipped.</p>
          </div>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => e.target.files?.[0] && onImport(e.target.files[0])} />
          <Button size="sm" icon={<Upload size={13} />} loading={busy} onClick={() => file.current?.click()}>Choose file</Button>
        </div>
      </section>
    </div>
  )
}
