/**
 * @packageDocumentation
 *
 * The site shell and the views every page shares: the header, sidebar, install
 * prompts, the service worker and the theme script. A client component imports
 * the file it needs rather than this barrel, because the shell reaches server code.
 */
export { AppHeader, AccountPanel } from './app-header';
export { AppShell } from './app-shell';
export { AppSidebar } from './app-sidebar';
export { BarePage, MessagePage } from './bare-page';
export { InstallButton } from './install-button';
export { InstallIosHint } from './install-ios-hint';
export {
  IOS_HINT_STORAGE_KEY,
  IOS_HINT_TEXT,
  isIosSafari,
  shouldOfferIosInstall,
  readInstallEnvironment,
  rememberDismissed,
} from './ios-install';
export type { InstallEnvironment, InstallHost } from './ios-install';
export { BrandMark, Wordmark } from './logo';
export { INLINE_MARKS, inline, blocks, Markdown } from './markdown';
export {
  PUSH_SUBSCRIPTIONS_PATH,
  WORKER_URL,
  applicationServerKey,
  subscribeToPush,
  unsubscribeFromPush,
  registerWhenLoaded,
  ServiceWorker,
} from './service-worker';
export type { PushEnvironment, WorkerEnvironment } from './service-worker';
export { SidebarLink } from './sidebar-link';
export { SignOutButton } from './sign-out-button';
export { SkipLink } from './skip-link';
export { ThemeScript } from './theme-script';
export {
  isInstallPromptEvent,
  runInstall,
  useInstallPrompt,
} from './use-install-prompt';
export type { InstallPromptEvent } from './use-install-prompt';
