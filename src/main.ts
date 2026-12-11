// Client-Einstieg: Fonts, Styles, Store, Router, Auth-Screen, Sync-Engine (App-Shell ab Task 13).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import './styles.css';
import { createApi } from './api.js';
import { parseHash, onRouteChange } from './router.js';
import * as store from './store.js';
import { renderAuthScreen } from './screens/auth.js';
import { createMirror } from './sync/mirror.js';
import { createOutbox } from './sync/outbox.js';
import { createSyncEngine, type SyncEngine } from './sync/engine.js';
import type { Person } from '../shared/types.js';

const api = createApi();
const rootEl = document.getElementById('app');
if (!rootEl) {
  throw new Error('#app fehlt in index.html');
}
const root: HTMLElement = rootEl;

let engine: SyncEngine | null = null;

onRouteChange((route) => store.setState({ route }));
store.setState({ route: parseHash(window.location.hash) });

function showAuthScreen(): void {
  renderAuthScreen(root, { api, onAuthenticated });
}

function onAuthenticated(person: Person): void {
  store.setState({ person });
  engine?.stop();
  const mirror = createMirror();
  const outbox = createOutbox();
  engine = createSyncEngine({
    api,
    mirror,
    outbox,
    store,
    onUnauthorized: showAuthScreen, // Sitzung abgelaufen → zurück zum Login
  });
  void engine.start().catch(() => {});
  // App-Shell (Übersicht etc.) folgt ab Task 13+.
  root.textContent = '';
  const main = document.createElement('main');
  main.className = 'screen';
  const h1 = document.createElement('h1');
  h1.textContent = `Angemeldet – Hallo ${person.name}`;
  main.append(h1);
  root.append(main);
}

showAuthScreen();