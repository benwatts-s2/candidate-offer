import { useEffect } from 'react';

/** Adds `noindex` while a candidate or company page is mounted (spec 11.2). */
export function NoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  return null;
}
