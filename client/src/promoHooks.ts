import { useEffect, useState } from 'react';

/** Each one-pager has its own static title and description; the home route renders the regular page too, so they are set here as well. */
export function usePageHead(title: string, description: string) {
  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const previousDescription = meta?.getAttribute('content') ?? null;
    document.title = title;
    meta?.setAttribute('content', description);
    return () => {
      document.title = previousTitle;
      if (previousDescription !== null) meta?.setAttribute('content', previousDescription);
    };
  }, [title, description]);
}

/** Hides the mobile action bar while the page already shows its own call to action. */
export function useActionBarHidden() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    const targets = ['hero-acties', 'organiseer'].map(id => document.getElementById(id)).filter((element): element is HTMLElement => element !== null);
    if (!targets.length || typeof IntersectionObserver === 'undefined') { setHidden(false); return undefined; }
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target); else visible.delete(entry.target);
      }
      setHidden(visible.size > 0);
    });
    targets.forEach(target => observer.observe(target));
    return () => observer.disconnect();
  }, []);
  return hidden;
}
