import path from 'node:path';
import { normalizePath, type Plugin } from 'vite';

// The Agents usage kit imports the calendar and its locales to render a
// closed range button. Split those two imports together, only for this
// consumer. Leave its trigger, popover, range state and callbacks in place.
export function usageCalendar(root: string): Plugin {
  const picker =
    '/node_modules/@nocobase/app-plugin-agents/client/pages/usage/date-range-picker.tsx';
  const lazyCalendar = '\0crm:usage-calendar';
  const selectors = '\0crm:usage-calendar-selectors';
  const bundle = 'virtual:crm-usage-calendar';
  // Re-export just these locales from the lazy bundle. Importing the entire
  // namespace as an object would retain every language in react-day-picker.
  const names = 'enUS zhCN zhTW ja es ptBR fr de vi id ru ko'.split(' ');
  let calendar: string | undefined;
  let hasSelectors = false;
  return {
    name: 'crm-usage-calendar',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (source === bundle) return '\0' + bundle;
      if (!importer?.endsWith(picker)) return;
      if (source === 'react-day-picker/locale') {
        hasSelectors = true;
        return selectors;
      }
      if (source !== '../../components/ui/calendar.js') return;
      const resolved = await this.resolve(source, importer, { skipSelf: true });
      if (!resolved) return this.error('Missing Agents calendar');
      calendar = resolved.id;
      return lazyCalendar;
    },
    load(id) {
      if (id === selectors) {
        // The kit selects one of these by language. Resolve that selection
        // against the actual locales only when the popover mounts.
        return names
          .map((name) => `export const ${name} = module => module.${name};`)
          .join('\n');
      }
      if (id === '\0' + bundle) {
        return `export { Calendar } from ${JSON.stringify(calendar)};
          export { ${names.join(',')} } from 'react-day-picker/locale';`;
      }
      if (id !== lazyCalendar) return;
      const deferred = normalizePath(
        path.resolve(root, 'client/components/crm/deferred.tsx'),
      );
      return `import { createElement } from 'react';
        import { deferred } from ${JSON.stringify(deferred)};
        export const Calendar = deferred(async () => {
          const module = await import('${bundle}');
          return props => createElement(module.Calendar, { ...props, locale: props.locale(module) });
        });`;
    },
    buildEnd(error) {
      if (!error && Boolean(calendar) !== hasSelectors)
        this.error(
          'The Agents date picker imports changed. Review the calendar split.',
        );
    },
  };
}
