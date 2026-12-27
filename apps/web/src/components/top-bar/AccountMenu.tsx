import { useClerk } from '@clerk/tanstack-react-start';
import { Button } from '@ploutizo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@ploutizo/ui/components/dropdown-menu';
import { LogOut, Settings } from 'lucide-react';
import { NameAvatar } from './NameAvatar';

type AccountMenuProps = {
  name: string | null;
  imageUrl: string;
};

export const AccountMenu = ({ name, imageUrl }: AccountMenuProps) => {
  const clerk = useClerk();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="size-11 rounded-full md:size-8"
            aria-label="Account menu"
          />
        }
      >
        <NameAvatar name={name} imageUrl={imageUrl} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          {name ? (
            <>
              <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem onClick={() => clerk.openUserProfile()}>
            <Settings />
            Manage account
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => void clerk.signOut()}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
