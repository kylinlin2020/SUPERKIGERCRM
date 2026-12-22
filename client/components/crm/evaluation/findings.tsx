import { useState, type ReactElement } from 'react';
import { ChevronRight, ExternalLink, Globe, PencilLine } from 'lucide-react';
import { Checkbox } from '#components/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { Markdown } from '../record-markdown.js';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { ErrorNotice, Value } from '../common.js';
import {
  fieldLabelKey,
  localDate,
  useCrmApi,
  useCrmText,
  useMetadata,
} from '../api.js';
import { type EvaluationEntry, type FollowedEntity } from './types.js';
// A long value cut to `length` characters, its end an ellipsis.
function clip(value: string, length: number): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > length ? `${flat.slice(0, length).trimEnd()}…` : flat;
}

// A lead card's web look-up of the company (lead-research.ts): a line
// saying when it was made and how many pages it read, opening on what it
// found, its [ref_n] marks linking those pages; or a line saying why a
// look-up due this time was not made. Nothing on a card that needed none.
export function WebResearch({
  entry,
}: {
  entry: EvaluationEntry;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text, language } = useCrmText();
  const { research, researchMiss } = entry.ai;
  if (!meta) return null;
  if (!research)
    return researchMiss ? (
      <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
        <Globe aria-hidden className='size-3.5 shrink-0' />
        {text(`evaluation.research.${researchMiss}`)}
      </p>
    ) : null;
  const pages = new Map(research.pages.map((page) => [page.index, page]));
  // Each mark a link to its page, numbered as the list below.
  const cited = research.text.replace(/\[ref_(\d+)\]/gu, (_mark, n: string) => {
    const page = pages.get(Number(n));
    return page ? `[[${n}]](${page.url})` : '';
  });
  return (
    <Collapsible className='grid gap-2'>
      <CollapsibleTrigger className='group flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground'>
        <Globe aria-hidden className='size-3.5 shrink-0' />
        {text('evaluation.research.done', {
          time: localDate(research.at, language, meta.settings.timeZone),
          count: research.pages.length,
        })}
        <ChevronRight
          aria-hidden
          className='size-3.5 transition-transform group-data-[panel-open]:rotate-90'
        />
      </CollapsibleTrigger>
      <CollapsibleContent className='grid gap-2 rounded-lg border border-border bg-background/60 p-3'>
        <Markdown compact newTab className='break-words'>
          {cited}
        </Markdown>
        {research.pages.length > 0 && (
          <ol className='grid gap-0.5 border-t border-border pt-2 text-xs'>
            {research.pages.map((page) => (
              <li key={page.index} className='flex min-w-0 gap-1.5'>
                <span className='text-muted-foreground'>{page.index}.</span>
                <a
                  href={page.url}
                  target='_blank'
                  rel='noreferrer'
                  className='min-w-0 truncate text-primary hover:underline'
                  title={page.url}
                >
                  {page.title}
                </a>
                {page.site && (
                  <span className='shrink-0 text-muted-foreground'>
                    {page.site}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

// The web findings on an evaluation: each field's value now and the one
// found, with its source, to be written into the lead as picked. A field the
// lead leaves empty is picked by default; one where the lead already holds a
// different value is the person's to choose (the AI never overwrites what
// a person entered). Written once, then shown as done.
export function Findings({
  entry,
  entity,
  recordId,
  editable,
  onChanged,
  off,
  onToggle,
}: {
  entry: EvaluationEntry;
  // A lead's findings fill the lead; a deal's fill its company.
  entity: FollowedEntity;
  recordId: string;
  editable: boolean;
  onChanged: () => Promise<unknown>;
  // The findings unticked, kept by the card, whose "accept all" writes the
  // rest too.
  off: ReadonlySet<string>;
  onToggle: (next: ReadonlySet<string>) => void;
}): ReactElement | null {
  const { data: meta } = useMetadata();
  const { text, language } = useCrmText();
  const api = useCrmApi();
  const result = entry.ai.result;
  const findings = result?.enrich ?? [];
  // The object the findings are written into.
  const target = entity === 'leads' ? 'leads' : 'companies';
  // The ticked findings.
  const chosen = findings.filter((f) => !off.has(f.field)).map((f) => f.field);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  if (!meta) return null;
  const fields = meta.definitions[target].fields;
  const country = findings.find((f) => f.field === 'country')?.value;
  const done = entry.ai.enrichedAt;
  // A long text as running text, not its folding block, so a finding
  // reads as one passage: old → new, then the source.
  const shown = (field: string, value: string | null) => {
    if (value === null) return <span className='text-muted-foreground'>—</span>;
    const definition = fields.find((f) => f.key === field) ?? { key: field };
    return (
      <Value
        record={{ id: recordId, country, [field]: value } as never}
        field={
          'type' in definition && definition.type === 'textarea'
            ? { ...definition, type: 'text' }
            : definition
        }
      />
    );
  };
  return (
    <div className='grid gap-1.5 rounded-lg border border-border bg-background/60 p-3'>
      <div className='flex items-center gap-1.5 font-medium'>
        {/* Found on the web, or read from the CRM's own material too: a
            lead's suggestions may be both. */}
        {findings.every((finding) => finding.source) ? (
          <Globe className='size-4 text-muted-foreground' />
        ) : (
          <PencilLine className='size-4 text-muted-foreground' />
        )}
        {text(
          entity !== 'leads'
            ? 'evaluation.findingsCompany'
            : findings.every((finding) => finding.source)
              ? 'evaluation.findings'
              : 'evaluation.fieldSuggestions',
        )}
        {done && (
          <span className='text-xs font-normal text-muted-foreground'>
            {text('evaluation.findingsDone', {
              name:
                meta.users.find((u) => u.id === entry.ai.enrichedById)?.name ??
                '',
              time: localDate(done, language, meta.settings.timeZone),
            })}
          </span>
        )}
        {/* Writing the ticked ones on their own, at the heading's end; the
            card's "accept all" writes them too. */}
        {editable && !done && (
          <Button
            size='xs'
            variant='outline'
            // Plainly a button on the card's tint: the AI's colour on its
            // border and text, on the card's white.
            className='-my-1 ml-auto border-primary/40 bg-card font-medium text-primary hover:bg-primary/10 hover:text-primary'
            disabled={busy || chosen.length === 0}
            onClick={() => {
              setBusy(true);
              setError(undefined);
              api(
                `${entity}/${recordId}/evaluations/${entry.id}/enrich`,
                'POST',
                // A deal's findings go to its company, apart from the
                // deal's own fields of the same names.
                entity === 'leads'
                  ? { fields: chosen }
                  : { fields: [], companyFields: chosen },
              )
                .then(() => onChanged())
                .catch(setError)
                .finally(() => setBusy(false));
            }}
          >
            {busy ? <Spinner /> : <PencilLine />}
            {text(
              entity === 'leads'
                ? 'evaluation.writePicked'
                : 'evaluation.writePickedCompany',
              { count: chosen.length },
            )}
          </Button>
        )}
      </div>
      <ul className='grid gap-1'>
        {findings.map((finding) => (
          <li
            key={finding.field}
            className='grid grid-cols-[1.25rem_7rem_minmax(0,1fr)] items-start gap-2'
          >
            <Checkbox
              className='mt-0.5'
              aria-label={text(fieldLabelKey(target, finding.field))}
              // Written: what was written. Still to decide: what is ticked.
              // Decided without writing: nothing.
              checked={
                done
                  ? Boolean(entry.ai.enrichedFields?.includes(finding.field))
                  : editable && !off.has(finding.field)
              }
              disabled={Boolean(done) || !editable || busy}
              onCheckedChange={(on) => {
                const next = new Set(off);
                if (on) next.delete(finding.field);
                else next.add(finding.field);
                onToggle(next);
              }}
            />
            <span className='text-muted-foreground'>
              {text(fieldLabelKey(target, finding.field))}
            </span>
            {/* Inline, not a row of boxes: a long value wraps as text, the
                arrow and the source staying beside the words they follow. */}
            <span className='min-w-0 break-words'>
              {finding.current !== null && (
                <>
                  {/* What it replaces, cut to a line's worth: only that it
                      differs needs reading here (the whole on hover). */}
                  <span
                    className='text-muted-foreground line-through'
                    title={finding.current}
                  >
                    {shown(finding.field, clip(finding.current, 20))}
                  </span>
                  <span className='mx-1.5 text-muted-foreground'>→</span>
                </>
              )}
              {shown(finding.field, finding.value)}
              {finding.source && (
                <a
                  href={finding.source}
                  target='_blank'
                  rel='noreferrer'
                  // Plain inline text, so it sits on the line's baseline (a
                  // centred flex box did not); the icon nudged to match.
                  className='ml-2 text-xs whitespace-nowrap text-primary hover:underline'
                >
                  <ExternalLink className='mr-0.5 inline size-3 align-[-1px]' />
                  {text('evaluation.source')}
                </a>
              )}
              {!finding.source && finding.basis && (
                <span className='ml-2 text-xs text-muted-foreground'>
                  {text('evaluation.basis', { basis: finding.basis })}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <ErrorNotice error={error} />
    </div>
  );
}
