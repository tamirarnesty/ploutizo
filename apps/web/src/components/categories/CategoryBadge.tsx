import { Badge } from '@ploutizo/ui/components/badge';
import { colourTokenBadgeStyle } from '@/components/colour/colour-token-style';
import { CategoryIcon } from './CategoryIcon';

type CategoryBadgeProps = {
  name: string;
  icon: string | null;
  colour: Parameters<typeof colourTokenBadgeStyle>[0] | null;
};

export const CategoryBadge = ({ name, icon, colour }: CategoryBadgeProps) => (
  <Badge
    variant="outline"
    className="gap-1 px-1.5 py-0.5 text-xs font-normal"
    style={colour ? colourTokenBadgeStyle(colour) : undefined}
  >
    <CategoryIcon name={icon} size={12} />
    <span className="min-w-0 truncate">{name}</span>
  </Badge>
);
