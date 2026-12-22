// Each language's name as its own readers write it, the same whatever the
// page's language (#lib/language-label): where the framework's name, from
// Intl.DisplayNames, is not the one they expect. The two Chinese are named
// by script, each in its own: Simplified, Traditional.
export const languageNames: Readonly<Record<string, string>> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  'id-ID': 'Bahasa Indonesia',
};
