import { useClerk } from '@clerk/tanstack-react-start';
import { Button } from '@ploutizo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ploutizo/ui/components/dropdown-menu';
import { ChevronsUpDown, Plus, Settings } from 'lucide-react';
import { HouseholdList } from './HouseholdList';
import { NameAvatar } from './NameAvatar';
import type { Household } from './HouseholdList';

export const HouseholdMenu = ({ household }: { household: Household }) => {
  const clerk = useClerk();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className="h-11 max-w-40 min-w-0 shrink px-2 sm:max-w-64 md:h-8"
            aria-label={`Household: ${household.name}`}
          />
        }
      >
        <NameAvatar name={household.name} imageUrl={household.imageUrl} />
        <span className="truncate">{household.name}</span>
        <ChevronsUpDown className="text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <HouseholdList active={household} />
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => clerk.openOrganizationProfile()}>
          <Settings />
          Manage household
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() =>
            clerk.openCreateOrganization({
              afterCreateOrganizationUrl: '/dashboard',
            })
          }
        >
          <Plus />
          Create household
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
