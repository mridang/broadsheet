import Link from 'next/link';
import { cn } from '@/lib/ui';
import type { ComponentProps, ReactElement, ReactNode } from 'react';

/** Matches an address that starts with an http or https scheme. */
const HTTP_URL_PREFIX = /^https?:/u;

/**
 * Whether an address is one of our server routes (`/api/...` or the sign-in
 * flow under `/auth/...`). Those answer with a redirect to another site
 * (Google), which the client router can't follow, so a link to one must be a
 * plain `<a>` that the browser follows itself.
 */
export function isServerHref(href: string): boolean {
  return href.startsWith('/api/') || href.startsWith('/auth/');
}

/** The side of each icon button: a square, so the icon sits centred. */
const ICON_SIZES = {
  sm: 'size-8',
  md: 'size-10',
} as const;

/**
 * A button that shows only an icon. `label` is required: it is what a screen
 * reader says and what the tooltip shows, since there are no words to read.
 */
export function IconButton({
  label,
  size = 'sm',
  className: cssClasses,
  children,
  ...props
}: Readonly<
  {
    label: string;
    size?: keyof typeof ICON_SIZES;
  } & Omit<ComponentProps<'button'>, 'aria-label'>
>): ReactElement {
  return (
    <button
      type="button"
      aria-label={label}
      className={cn(
        'focus-ring inline-flex shrink-0 items-center justify-center rounded-control text-muted transition-colors',
        'hover:bg-ink/5 hover:text-ink active:bg-ink/10',
        'disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:text-accent',
        ICON_SIZES[size],
        cssClasses,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** The colour of each kind of text link. */
const LINK_TONES = {
  /** Ink, underlined on hover: a link inside a sentence or a list. */
  ink: 'text-ink hover:underline',
  /** Quiet grey that darkens on hover: a secondary link beside other text. */
  muted: 'text-muted hover:text-ink',
  /** The accent colour: a call to follow the link. */
  accent: 'text-accent hover:underline',
} as const;

/**
 * A link to an address. Our own pages go through the client router; server
 * routes and other sites are plain `<a>`, and other sites open in a new tab.
 * `bare` drops the link look, for a component that styles it itself.
 */
export function TextLink({
  href,
  tone = 'ink',
  bare = false,
  external,
  className: cssClasses,
  children,
  ...props
}: Readonly<
  {
    href: string;
    tone?: keyof typeof LINK_TONES;
    bare?: boolean;
    /** Opens in a new tab; on by default for another site's address. */
    external?: boolean;
    // eslint-disable-next-line unicorn/no-keyword-prefix -- React prop name
    className?: string;
    children: ReactNode;
  } & Omit<ComponentProps<'a'>, 'href' | 'className' | 'children'>
>): ReactElement {
  const classes = bare
    ? cssClasses
    : cn(
        'focus-ring rounded-sm underline-offset-4 transition-colors',
        LINK_TONES[tone],
        cssClasses,
      );
  const outside = external ?? HTTP_URL_PREFIX.test(href);
  if (outside) {
    return (
      <a
        href={href}
        className={classes}
        target="_blank"
        rel="noopener noreferrer"
        {...props}
      >
        {children}
      </a>
    );
  }
  if (isServerHref(href) || href.startsWith('mailto:')) {
    return (
      <a href={href} className={classes} {...props}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes} {...props}>
      {children}
    </Link>
  );
}
