import { type MouseEvent, useCallback, useEffect, useState } from 'react';

export const VIEWS = ['home', 'history', 'saved', 'about', 'privacy'] as const;
export type View = (typeof VIEWS)[number];

// Path of each view below the app root. About and Privacy end with a slash: they are also
// static pages (about/index.html, privacy/index.html) for crawlers and store listings.
export const VIEW_PATHS: Record<View, string> = {
  home: '',
  history: 'history',
  saved: 'saved',
  about: 'about/',
  privacy: 'privacy/',
};

// The app root: the <base> element set in index.html ("/" or "/knowlio/" on GitHub Pages).
export function appBasePath(baseURI = document.baseURI): string {
  return new URL(baseURI).pathname.replace(/[^/]*$/, '');
}

export function viewFromPath(pathname: string, basePath = appBasePath()): View {
  const relative = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : pathname.replace(/^\/+/, '');
  const segment = relative.replace(/index\.html$/, '').replace(/\/+$/, '');
  return VIEWS.find((view) => VIEW_PATHS[view].replace(/\/$/, '') === segment) ?? 'home';
}

// Keeps the query (?date= preview, ?lang=) when moving between views.
export function viewHref(view: View, search = window.location.search, basePath = appBasePath()): string {
  return `${basePath}${VIEW_PATHS[view]}${search}`;
}

export function useRoute(): [View, (view: View) => void] {
  const [view, setView] = useState<View>(() => viewFromPath(window.location.pathname));

  useEffect(() => {
    const onPopState = () => setView(viewFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((next: View) => {
    const href = viewHref(next);
    if (`${window.location.pathname}${window.location.search}` !== href) {
      window.history.pushState(null, '', href);
    }
    setView(next);
    window.scrollTo({ top: 0 });
  }, []);

  return [view, navigate];
}

// Plain left clicks are handled in the app; others (new tab, etc.) follow the link.
export function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
