import type { ReactElement } from 'react';
import { Search } from 'lucide-react';
import { Button } from '#components/ui/button';
import { toText, useCrmText } from './api.js';
import { useGlobalSearch, SEARCH_SHORTCUT } from './global-search-state.js';
import {
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '#components/ui/sidebar';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
// The search's button at the right of the sidebar's brand (AppSidebar's
// `action`), with its shortcut on hover; in the phone's sheet it closes the
// sheet first.
export function SearchHeaderButton(): ReactElement | null {
  const search = useGlobalSearch();
  const { text } = useCrmText();
  const { isMobile, setOpenMobile } = useSidebar();
  if (!search) return null;
  const label = toText(text('globalSearch.label'));
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            // The menu's own actions' colour (SidebarGroupAction), the icon
            // where theirs sits: a larger box for the hover's ground, pulled
            // back by its margin so the icon keeps its place.
            className='-m-1 size-7 rounded-md p-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
            onClick={() => {
              if (isMobile) setOpenMobile(false);
              search.setOpen(true);
            }}
            size='icon-sm'
            variant='ghost'
          />
        }
      >
        <Search />
      </TooltipTrigger>
      <TooltipContent side='bottom'>
        {isMobile ? label : `${label} · ${SEARCH_SHORTCUT}`}
      </TooltipContent>
    </Tooltip>
  );
}

// The collapsed sidebar has no room beside its mark, so there the search is
// the menu's item under the overview (NavigationMenu's `after`).
export function SearchNavButton(): ReactElement | null {
  const search = useGlobalSearch();
  const { text } = useCrmText();
  const { isMobile, state } = useSidebar();
  if (!search || isMobile || state !== 'collapsed') return null;
  const label = toText(text('globalSearch.label'));
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        onClick={() => search.setOpen(true)}
        tooltip={{
          children: `${label} · ${SEARCH_SHORTCUT}`,
          role: 'tooltip',
          sideOffset: 8,
        }}
      >
        <Search />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
