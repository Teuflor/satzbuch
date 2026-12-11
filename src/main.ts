// Client-Einstieg: Fonts, Styles, Store, Router, Auth-Screen (App-Shell ab Task 11).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import './styles.css';
import { createApi } from './api.js';
import { parseHash, onRouteChange } from './router.js';
import { setState } from './store.js';
import { renderAuthScreen } from './screens/auth.js';

const api = createApi();
const root = document.getElementById('app');
if (!root) {
  throw new Error('#app fehlt in index.html');
}

onRouteChange((route) => setState({ route }));
setState({ route: parseHash(window.location.hash) });

renderAuthScreen(root, {
  api,
  onAuthenticated: (person) => {
    setState({ person });
    // App-Shell (Übersicht etc.) folgt ab Task 11+.
    root.textContent = '';
    const main = document.createElement('main');
    main.className = 'screen';
    const h1 = document.createElement('h1');
    h1.textContent = `Angemeldet – Hallo ${person.name}`;
    main.append(h1);
    root.append(main);
  },
});