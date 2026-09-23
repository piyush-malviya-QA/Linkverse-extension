// Runs synchronously in <head> before first paint so the popup never flashes
// the wrong theme. Keep in sync with src/shared/theme.ts (same key + rules).
;(function () {
  var pref = 'system'
  try {
    pref = localStorage.getItem('lv_theme') || localStorage.getItem('lv-ext-theme') || 'system'
  } catch (e) {}
  var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light')
})()
