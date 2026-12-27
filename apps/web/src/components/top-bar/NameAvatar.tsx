import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@ploutizo/ui/components/avatar';
import { getInitials } from '@/lib/getInitials';

type NameAvatarProps = {
  name: string | null;
  imageUrl: string;
};

/**
 * The picture beside a name or in a labelled button, so screen readers skip it.
 * Unlike `UserAvatar`, the server draws the image too, over the initials.
 */
export const NameAvatar = ({ name, imageUrl }: NameAvatarProps) => (
  <Avatar size="sm" aria-hidden>
    <AvatarImage
      keepMounted
      src={imageUrl}
      alt=""
      className="absolute inset-0 data-error:hidden"
    />
    <AvatarFallback>{getInitials(name)}</AvatarFallback>
  </Avatar>
);
