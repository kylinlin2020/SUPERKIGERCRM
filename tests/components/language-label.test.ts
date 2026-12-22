import { describe, expect, it } from 'vitest';
import { labelOf } from '#lib/language-label';

// The language menu's names (client/lib/language-label.ts): the two Chinese
// by script in their own writing, whatever the browser's Intl would say,
// Indonesian by its own name, and the rest as the framework names them,
// starting with a capital.
describe('language names', () => {
  it('names the two Chinese by script, the same in every browser', () => {
    expect(labelOf({ locale: 'zh-CN', label: '中文（中国）' })).toBe(
      '简体中文',
    );
    expect(labelOf({ locale: 'zh-TW', label: '中文（台灣）' })).toBe(
      '繁體中文',
    );
  });

  it('names Indonesian by its own name and capitalises the others', () => {
    expect(labelOf({ locale: 'id-ID', label: 'Indonesia' })).toBe(
      'Bahasa Indonesia',
    );
    expect(labelOf({ locale: 'es-ES', label: 'español' })).toBe('Español');
    expect(labelOf({ locale: 'en-US', label: 'English' })).toBe('English');
  });
});
