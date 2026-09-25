import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'Linkverse',
  version: '0.3.0',
  description: 'Save, organize and rediscover links — synced with the Linkverse app.',
  permissions: ['activeTab', 'contextMenus', 'storage', 'scripting', 'declarativeNetRequest', 'alarms'],
  // Supabase auth API origin — the popup calls it directly for sign in/up.
  host_permissions: ['https://wiydzctrxqkwasmbouzt.supabase.co/*'],
  // @ts-ignore - optional_host_permissions is valid MV3; absent from crxjs type defs
  optional_host_permissions: ['<all_urls>'],
  // Lets the toolbar badge mark already-saved pages. Optional so updating the
  // extension doesn't raise a new install-time warning; granted from Settings.
  optional_permissions: ['tabs'],
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'Save to Linkverse',
  },
  options_page: 'src/popup/full-page.html',
  icons: {
    '16': 'icons/icon16.png',
    '32': 'icons/icon32.png',
    '48': 'icons/icon48.png',
    '128': 'icons/icon128.png',
  },
  commands: {
    '_execute_action': {
      suggested_key: {
        default: 'Ctrl+Shift+S',
        mac: 'Command+Shift+S',
      },
      description: 'Open Linkverse on the current tab',
    },
    'quick-save': {
      suggested_key: {
        default: 'Alt+Shift+S',
        mac: 'Alt+Shift+S',
      },
      description: 'Quick-save the current tab without opening the popup',
    },
  },
})
