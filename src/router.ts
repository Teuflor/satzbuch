export type Route =
  | { name: 'uebersicht' }
  | { name: 'uebung'; exerciseId: string }
  | { name: 'einstellungen' };

/** Hash (mit oder ohne „#") in eine Route übersetzen; alles Unbekannte → Übersicht. */
export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#/, '');
  const uebung = /^\/uebung\/([^/]+)$/.exec(clean);
  if (uebung) {
    return { name: 'uebung', exerciseId: decodeURIComponent(uebung[1]) };
  }
  if (clean === '/einstellungen') {
    return { name: 'einstellungen' };
  }
  return { name: 'uebersicht' };
}

export function navigate(hash: string): void {
  if (typeof window !== 'undefined') {
    window.location.hash = hash;
  }
}

/** Lauscht auf hashchange; liefert eine Abmelde-Funktion. */
export function onRouteChange(cb: (route: Route) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const handler = (): void => cb(parseHash(window.location.hash));
  window.addEventListener('hashchange', handler);
  return () => window.removeEventListener('hashchange', handler);
}