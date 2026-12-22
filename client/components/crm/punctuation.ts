// Both Chinese scripts use the same list and quotation marks.
export const listSeparator = (language: string): string =>
  language.startsWith('zh') ? '、' : ', ';
export const colon = (language: string): string =>
  language.startsWith('zh') ? '：' : ': ';
export const quote = (language: string, value: string): string =>
  language.startsWith('zh') ? '「' + value + '」' : '“' + value + '”';
