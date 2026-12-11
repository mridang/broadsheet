import { AppShell } from '@/domain/site/views';
import type { ReactElement, ReactNode } from 'react';

/** Every page but the paper shares the app's top bar and sidebar. */
export default function SiteLayout({
  children,
}: Readonly<{ children: ReactNode }>): ReactElement {
  return <AppShell>{children}</AppShell>;
}
