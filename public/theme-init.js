// Läuft blockierend im <head>, bevor die Seite gezeichnet wird – so gibt es
// beim Start im Dunkelmodus keinen hellen Blitz. Muss eine eigene Datei sein,
// weil die CSP keine Inline-Skripte erlaubt. Rest: src/lib/theme.ts.
(function () {
  try {
    var pref = localStorage.getItem('satzbuch.theme');
    if (pref === 'light' || pref === 'dark') {
      document.documentElement.setAttribute('data-theme', pref);
    }
  } catch (e) {
    // Speicher gesperrt – dann gilt die iOS-Einstellung.
  }
})();
