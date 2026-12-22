import type { ReactElement } from 'react';
import { baseTotal, money, toText, useCrmText, useMetadata } from './api.js';

// An amount converted to the company's base currency, shown beside its
// per-currency total as "≈ US$35,000" (server/providers/crm/reports.ts).
// A currency the settings hold no exchange rate for is left out of the
// converted amount, so a marker after it says which ones, on hover and to
// a screen reader; without one the hint only says what the conversion is.
export function BaseAmount({
  total,
  className,
}: {
  // A response's base figure, by any name (wonBase, amountBase, sumBase …);
  // nothing is drawn when it carries none.
  total: unknown;
  className?: string;
}): ReactElement | null {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const figure = baseTotal(total);
  if (!figure) return null;
  const currency = toText(meta?.settings.baseCurrency) || 'USD';
  const hint = figure.missing.length
    ? text('reports.missingRates', {
        currencies: figure.missing.join(', '),
      })
    : text('reports.baseHint');
  return (
    <span
      className={`text-muted-foreground tabular-nums ${className ?? ''}`}
      title={hint}
      data-missing={
        figure.missing.length ? figure.missing.join(',') : undefined
      }
    >
      ≈ {money(figure.amount, currency, language)}
      {figure.missing.length > 0 && (
        <span aria-hidden className='ml-0.5 text-warning'>
          *
        </span>
      )}
      {figure.missing.length > 0 && <span className='sr-only'> {hint}</span>}
    </span>
  );
}

// An amount a record keeps in its own currency, converted into the
// company's base currency at the settings' saved exchange rates and shown
// beside it as "≈ US$35,000" (the same rates CrmService.toBaseCurrency
// uses). A currency without a saved rate is not converted: nothing is
// drawn, since no figure would be true.
export function ConvertedAmount({
  amount,
  currency,
  className,
}: {
  // The record's amount, in its currency; nothing is drawn when it is empty.
  amount: unknown;
  currency: unknown;
  className?: string;
}): ReactElement | null {
  const { text, language } = useCrmText();
  const { data: meta } = useMetadata();
  const value = Number(amount);
  const code = toText(currency);
  const base = toText(meta?.settings.baseCurrency);
  // What one unit of the record's currency is worth in the base currency;
  // the base currency itself is always 1.
  const rate =
    code === base ? 1 : Number(meta?.settings.exchangeRates?.[code]);
  if (
    amount === null ||
    amount === undefined ||
    amount === '' ||
    !code ||
    !base ||
    !Number.isFinite(value) ||
    !Number.isFinite(rate) ||
    rate <= 0
  )
    return null;
  return (
    <span
      className={`text-muted-foreground tabular-nums ${className ?? ''}`}
      title={text('reports.baseHint')}
    >
      ≈ {money(value * rate, base, language)}
    </span>
  );
}
