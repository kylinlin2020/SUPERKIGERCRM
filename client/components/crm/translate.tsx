import { ApiClientError } from '@nocobase/app-client';
import { Languages } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';
import { useCrmApi, useCrmText } from './api.js';
import { translateTarget } from './translate-target.js';

// Translating what a customer wrote (the WhatsApp messages, a record's
// mail), through POST /api/translate: the server asks its AI model and
// answers the translation, which is shown and never written back over the
// words or kept beyond this page's state.

interface TranslationState {
  // The translation once it arrived.
  translation?: string;
  // Whether it is on screen; once it arrived it folds away and back without
  // asking again.
  open: boolean;
  loading: boolean;
  // Why it did not arrive: the AI has no model (503 AI_UNAVAILABLE), or
  // anything else.
  failed?: 'failed' | 'unavailable';
}
const idle: TranslationState = { open: false, loading: false };

// A text with a Translate action under it: the translation shows beneath the
// text, folds back to it, and a failure says what went wrong. With `source`
// the caller draws the text itself (or nothing, translating what another
// component shows); with none the text is drawn here.
export function TranslatableText({
  text,
  source,
  className = '',
  collapse = 'original',
}: {
  text: string;
  source?: ReactNode;
  className?: string;
  // What the fold-away action says: back to the original words in a message,
  // or hiding the translation in a mail.
  collapse?: 'original' | 'translation';
}): ReactElement | null {
  const { text: words, language } = useCrmText();
  const api = useCrmApi();
  const [state, setState] = useState<TranslationState>(idle);
  // The text this state is for: another text (an edited message, another
  // conversation) starts afresh.
  const [forText, setForText] = useState(text);
  if (forText !== text) {
    setForText(text);
    setState(idle);
  }
  // The text as last committed, so an answer that arrives after it changed
  // is dropped rather than shown under the wrong words.
  const current = useRef(text);
  useEffect(() => {
    current.current = text;
  }, [text]);
  const body = text.trim();
  if (!body) return source ? <>{source}</> : null;
  const ask = async (): Promise<void> => {
    if (state.loading) return;
    if (state.translation !== undefined) {
      setState((now) => ({ ...now, open: !now.open }));
      return;
    }
    setState({ open: false, loading: true });
    try {
      const answer = await api<{ data: { text: string; target: string } }>(
        'translate',
        'POST',
        { text: body, target: translateTarget(language) },
      );
      if (current.current !== text) return;
      setState({ translation: answer.data.text, open: true, loading: false });
    } catch (cause) {
      if (current.current !== text) return;
      const unavailable =
        cause instanceof ApiClientError &&
        (cause.status === 503 || cause.reason === 'AI_UNAVAILABLE');
      setState({
        open: false,
        loading: false,
        failed: unavailable ? 'unavailable' : 'failed',
      });
    }
  };
  const action = state.loading
    ? words('translation.loading')
    : state.open
      ? collapse === 'translation'
        ? words('translation.hide')
        : words('translation.showOriginal')
      : words('translation.action');
  return (
    <div className={className}>
      {source === undefined ? (
        <p className='break-words whitespace-pre-wrap'>{text}</p>
      ) : (
        source
      )}
      <div className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-1'>
        <Button
          type='button'
          variant='ghost'
          size='xs'
          className='h-auto px-1 py-0.5 font-normal text-muted-foreground'
          disabled={state.loading}
          onClick={() => void ask()}
        >
          {state.loading ? (
            <Spinner data-icon='inline-start' />
          ) : (
            <Languages aria-hidden />
          )}
          {action}
        </Button>
        {state.failed ? (
          <span role='alert' className='text-xs text-destructive'>
            {state.failed === 'unavailable'
              ? words('translation.unavailable')
              : words('translation.failed')}
          </span>
        ) : null}
      </div>
      {state.open && state.translation !== undefined ? (
        <p className='mt-1 border-l-2 border-primary/40 pl-2 break-words whitespace-pre-wrap text-muted-foreground'>
          {state.translation}
        </p>
      ) : null}
    </div>
  );
}
