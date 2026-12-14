import { memo } from 'react';
import { Tag } from 'lucide-react';
import { DynamicIcon } from 'lucide-react/dynamic';
import {
  pascalToKebab,
  toLucideIconName,
} from '@/components/categories/lucideIconNames';

type CachedLucideIconProps = {
  name: string | null;
  size?: number;
  className?: string;
};

export const CachedLucideIcon = memo(
  ({ name, size = 16, className }: CachedLucideIconProps) => {
    const iconName = name ? toLucideIconName(pascalToKebab(name)) : null;

    if (!iconName) {
      return <Tag size={size} className={className} aria-hidden="true" />;
    }

    return (
      <DynamicIcon
        name={iconName}
        size={size}
        className={className}
        aria-hidden="true"
        fallback={() => (
          <span
            className={className}
            style={{ width: size, height: size, display: 'inline-block' }}
            aria-hidden="true"
          />
        )}
      />
    );
  }
);

CachedLucideIcon.displayName = 'CachedLucideIcon';
