import { useState } from 'react';

export const useCollapsibleNavItem = (isActive: boolean) => {
  const [open, setOpen] = useState(isActive);
  const [prevActive, setPrevActive] = useState(isActive);

  if (prevActive !== isActive) {
    setPrevActive(isActive);
    setOpen(isActive);
  }

  return { open, setOpen };
};
