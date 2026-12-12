import type { LucideIcon } from 'lucide-react';

import type { FileRouteTypes } from '../../routeTree.gen';

/**
 * Navigable destinations typed from the generated route tree. Membership in
 * navigation is declared per route via `staticData.nav`.
 */
export type AppNavRoute = FileRouteTypes['to'];

export type SidebarNavChild = {
  label: string;
  to: AppNavRoute;
  icon: LucideIcon;
  keywords?: readonly string[];
};

export type SidebarNavItem = {
  label: string;
  to: AppNavRoute;
  icon: LucideIcon;
  keywords?: readonly string[];
  children?: readonly SidebarNavChild[];
};
