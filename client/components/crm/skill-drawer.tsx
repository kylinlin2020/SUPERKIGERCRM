import { useQuery } from '@tanstack/react-query';
import { Maximize2, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';
import { ErrorNotice, Loading } from './common.js';
import { Markdown } from './record-markdown.js';
import { useCrmApi, useCrmText } from './api.js';

// A skill of the Agents plugin's library in a drawer over the page that
// names it: a work agent's method skill on its Agents page. Its name, what
// it is for and its SKILL.md as written (agentsGetSkill, which needs
// `agents.skills` read), read only; its toolbar offers it on the Skills page
// (System settings), where it is edited. The plugin exports no drawer of
// its own.

type SkillView = {
  id: string;
  name: string;
  description?: string | null;
  content: string;
};

export function SkillDrawer({
  skillId,
  onClose,
}: {
  // The skill shown; none closes the drawer.
  skillId: string | null;
  onClose: () => void;
}): ReactElement {
  const { text } = useCrmText();
  return (
    <Sheet open={Boolean(skillId)} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side='right'
        showCloseButton={false}
        className='gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl'
      >
        <div className='flex items-center gap-2 border-b px-4 py-2'>
          <SheetTitle className='flex-1 text-sm text-muted-foreground'>
            {text('agents.skillTitle')}
          </SheetTitle>
          {skillId ? (
            <Button
              variant='ghost'
              size='sm'
              nativeButton={false}
              render={
                <Link to={`/settings/skills/${encodeURIComponent(skillId)}`} />
              }
            >
              <Maximize2 />
              {text('openFullPage')}
            </Button>
          ) : null}
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={text('close')}
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        {skillId ? <SkillBody key={skillId} id={skillId} /> : null}
      </SheetContent>
    </Sheet>
  );
}

// SKILL.md without its front matter, which the heading already shows.
function skillBody(content: string): string {
  return content.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '').trim();
}

function SkillBody({ id }: { id: string }): ReactElement {
  const api = useCrmApi();
  const query = useQuery({
    queryKey: ['agents', 'skills', id],
    queryFn: () =>
      api<{ data: SkillView }>(`agents/skills/${encodeURIComponent(id)}`).then(
        (r) => r.data,
      ),
  });
  if (query.error && !query.data)
    return (
      <div className='p-4'>
        <ErrorNotice error={query.error} />
      </div>
    );
  if (!query.data) return <Loading />;
  const skill = query.data;
  return (
    <div className='min-h-0 flex-1 overflow-y-auto px-6 py-4'>
      <h2 className='font-mono text-base font-medium'>{skill.name}</h2>
      {skill.description ? (
        <p className='mt-1 text-sm text-muted-foreground'>
          {skill.description}
        </p>
      ) : null}
      <Markdown className='mt-4 text-sm'>{skillBody(skill.content)}</Markdown>
    </div>
  );
}
