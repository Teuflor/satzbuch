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
import { removeOpenSheets } from './components/sheet.js';
import { restoreSession, savePerson, clearPerson } from './lib/session-restore.js';
import type { Person } from '../shared/types.js';
import { initTheme } from './lib/theme.js';

initTheme(window.localStorage);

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
      showPlaceholder('Lade …');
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
        clearPerson(window.localStorage);
        void createMirror().clearAll().catch(() => {});
        store.setState({ person: null });
      },
      onBack: () => navigate('#/'),
    });
  }
}

function showAuthScreen(): void {
  removeOpenSheets();
  renderAuthScreen(root, { api, onAuthenticated });
}

/** Meta-Schlüssel: wem gehören die lokalen (Offline-)Daten? */
const MIRROR_OWNER_KEY = 'personId';

function onAuthenticated(person: Person): void {
  savePerson(window.localStorage, person);
  store.setState({ person });
  engine?.stop();
  engine = null;
  const mirror = createMirror();
  const outbox = createOutbox();
  void startEngine(person, mirror, outbox);
  // renderApp läuft über den Store-Subscriber (setState oben).
}

async function startEngine(
  person: Person,
  mirror: ReturnType<typeof createMirror>,
  outbox: ReturnType<typeof createOutbox>,
): Promise<void> {
  // Lokale Daten einer anderen Person nie übernehmen – sonst würde deren
  // Outbox mit dieser Sitzung hochgeladen. Ohne Besitzer-Eintrag (Daten aus
  // einer älteren App-Version) werden sie übernommen, damit nichts verloren geht.
  try {
    const owner = await mirror.getMeta(MIRROR_OWNER_KEY);
    if (owner !== undefined && owner !== person.id) {
      await mirror.clearAll();
    }
    if (owner !== person.id) await mirror.setMeta(MIRROR_OWNER_KEY, person.id);
  } catch {
    // IndexedDB nicht verfügbar – Engine läuft trotzdem (nur ohne Offline-Kopie).
  }
  engine = createSyncEngine({
    api,
    mirror,
    outbox,
    store,
    onUnauthorized: () => {
      // Sitzung abgelaufen → zurück zum Login
      clearPerson(window.localStorage);
      showAuthScreen();
    },
  });
  void engine.start().catch(() => {});
  renderApp();
}

store.subscribe(renderApp);
onRouteChange((route) => {
  // Offenes Sheet gehört zum alten Screen (z. B. Zurück-Geste) – schließen.
  removeOpenSheets();
  store.setState({ route });
});
store.setState({ route: parseHash(window.location.hash) });

// Bestehende Sitzung (Cookie) wiederherstellen, statt jedes Mal den Login zu zeigen.
showPlaceholder('Lade …');
void restoreSession(api, window.localStorage).then((person) => {
  if (person) onAuthenticated(person);
  else showAuthScreen();
});