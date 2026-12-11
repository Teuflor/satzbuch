// Client-Einstieg: Fonts, Styles, Store, Router, Screens, Sync-Engine.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import './styles.css';
import { createApi } from './api.js';
import { parseHash, onRouteChange, navigate } from './router.js';
import * as store from './store.js';
import { renderAuthScreen } from './screens/auth.js';
import { renderUebersicht } from './screens/uebersicht.js';
import { renderUebung } from './screens/uebung.js';
import { renderEintragen } from './screens/eintragen.js';
import { renderUebungEditor } from './screens/uebung-editor.js';
import { renderEinstellungen } from './screens/einstellungen.js';
import { createMirror } from './sync/mirror.js';
import { createOutbox } from './sync/outbox.js';
import { createSyncEngine, type SyncEngine } from './sync/engine.js';
import { el } from './lib/dom.js';
import type { Person } from '../shared/types.js';

const api = createApi();
const rootEl = document.getElementById('app');
if (!rootEl) {
  throw new Error('#app fehlt in index.html');
}
const root: HTMLElement = rootEl;

let engine: SyncEngine | null = null;

function showPlaceholder(text: string): void {
  root.textContent = '';
  const main = el('main', 'screen');
  main.append(el('p', 'muted', text));
  root.append(main);
}

function renderApp(): void {
  const state = store.getState();
  if (!state.person) {
    showAuthScreen();
    return;
  }
  const route = state.route;
  if (route.name === 'uebersicht') {
    renderUebersicht(root, {
      store,
      onOpenExercise: (id) => navigate(`#/uebung/${id}`),
      onNewExercise: () => {
        if (!engine) return;
        renderUebungEditor({ store, sync: engine, onClose: () => renderApp() });
      },
      onOpenSettings: () => navigate('#/einstellungen'),
    });
  } else if (route.name === 'uebung') {
    if (!engine) {
      showPlaceholder('Sitzung abgelaufen.');
      return;
    }
    const syncEngine = engine; // Closure-sicher binden (let wird in Funktionen nicht verengt)
    const uebungDeps = {
      store,
      sync: syncEngine,
      exerciseId: route.exerciseId,
      onBack: () => navigate('#/'),
      onEdit: () =>
        renderUebungEditor({
          store,
          exerciseId: route.exerciseId,
          sync: syncEngine,
          onClose: () => renderUebung(root, uebungDeps),
          onDelete: () => navigate('#/'),
        }),
      onEintragen: () =>
        renderEintragen({
          store,
          exerciseId: route.exerciseId,
          sync: syncEngine,
          onClose: () => renderUebung(root, uebungDeps),
        }),
    };
    renderUebung(root, uebungDeps);
  } else {
    renderEinstellungen(root, {
      store,
      api,
      onLogout: () => {
        engine?.stop();
        engine = null;
        store.setState({ person: null });
      },
      onBack: () => navigate('#/'),
    });
  }
}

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
  // renderApp läuft über den Store-Subscriber (setState oben).
}

store.subscribe(renderApp);
onRouteChange((route) => store.setState({ route }));
store.setState({ route: parseHash(window.location.hash) });
renderApp();