# LinkVerse browser extension

This Chrome extension saves the page you are on to LinkVerse. It also gives you a full page library to search and manage your links. It uses Manifest V3

The extension works without an account and keeps links in your browser. Pro users can sync with the LinkVerse Android app and the web library

## Features

1. Save the current page from the popup or with one shortcut
2. Save any page or link from the right click menu
3. Add tags and collections while saving
4. Search, filter, pin and archive links in the full page library
5. Export links as JSON, CSV or a bookmarks HTML file
6. Restore links from a LinkVerse JSON export

## Shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl+Shift+S` or `Command+Shift+S` on Mac | Open the popup |
| `Alt+Shift+S` | Save the page without opening the popup |
| `Ctrl+K` or `⌘K` on Mac | Open the command palette |
| `/` | Search |
| `?` | Show all shortcuts |

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS, Yjs with IndexedDB for local data and Supabase for login and sync

## Run it on your computer

You need Node.js 20 or newer and Chrome

```bash
git clone https://github.com/piyush-malviya-QA/Linkverse-extension.git
cd Linkverse-extension
npm ci
npm run build
```

Then load it in Chrome

1. Open `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked** and pick the `dist` folder

Use `npm run dev` while you work on the code

> The Supabase URL and `anon` key are in `src/shared/supabaseConfig.ts` and point to the real project

## Tests

```bash
npm test             # all tests
npx tsc --noEmit     # TypeScript check
```

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` and `scripting` | Read the title and preview of the page you save |
| `contextMenus` | Add the right click menu |
| `storage` | Keep login and settings |
| `alarms` | Run background sync |
| `declarativeNetRequest` | Set the request header some sites need to return a preview |
| `tabs` (optional) | Show a badge on pages you already saved |
| `<all_urls>` (optional) | Reach other sites, for example to fetch link previews |

## Folders

| Path | What is inside |
| --- | --- |
| `src/background/` | Service worker, link previews and local database |
| `src/background/sync/` | Sync engine and sync rules |
| `src/popup/` | Popup and full page library |
| `src/shared/` | Code used by both the popup and the service worker |
| `src/utils/` | URL and image helpers |
| `test/` | Older unit tests and helpers |
| `manifest.config.ts` | Extension manifest |

## Before you release

1. Set the same version in `package.json` and `manifest.config.ts`
2. Run the tests and the TypeScript check
3. Run `npm run build`
4. Zip what is inside `dist` and upload the zip to the Chrome Web Store

## Code shared with other repos

1. `src/background/sync/contract.ts` must match `utils/sync/contract.ts` in the [Linkverse](https://github.com/piyush-malviya-QA/Linkverse) app
2. The [website](https://github.com/piyush-malviya-QA/linkverse-website) copies the library page from this repo. Run `scripts/vendor-library.sh` there after you change the library

## License

This is a private project. No license is given to copy or reuse the code
