import type { ApiClient } from '../api.js';
import type { EngineStore } from '../sync/engine.js';
import { formatDateLabel } from '../format.js';
import { base64UrlToBytes, bytesToBase64Url } from '../lib/webauthn.js';
import { el } from '../lib/dom.js';
import { THEME_LABELS, THEME_PREFS, loadThemePref, setTheme, type ThemePref } from '../lib/theme.js';

export interface EinstellungenDeps {
  store: EngineStore;
  api: ApiClient;
  onLogout: () => void;
  onBack: () => void;
}

interface RegisterBeginOptions {
  challenge: string;
  rp?: { name?: string; id?: string };
  user?: { id?: string; name?: string; displayName?: string };
  pubKeyCredParams?: { type: string; alg: number }[];
  timeout?: number;
  authenticatorSelection?: Record<string, unknown>;
  excludeCredentials?: { id: string }[];
  attestation?: string;
}

function attestationToJson(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response;
  if (!(response instanceof AuthenticatorAttestationResponse)) {
    throw new Error('Unerwarteter Credential-Typ');
  }
  return {
    id: credential.id,
    rawId: bytesToBase64Url(credential.rawId),
    type: 'public-key',
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      attestationObject: bytesToBase64Url(response.attestationObject),
      clientDataJSON: bytesToBase64Url(response.clientDataJSON),
      transports: response.getTransports(),
    },
  };
}

export function renderEinstellungen(root: HTMLElement, deps: EinstellungenDeps): void {
  const person = deps.store.getState().person;
  root.textContent = '';
  const screen = el('main', 'screen einstellungen');

  const topRow = el('div', 'einstellungen-top');
  const back = el('button', 'back-link', '‹ Übungen');
  back.type = 'button';
  back.addEventListener('click', deps.onBack);
  topRow.append(back);
  screen.append(topRow);
  screen.append(el('h1', 'einstellungen-title', 'Einstellungen'));

  // ── Konto ──
  const konto = el('section', 'card settings-section');
  konto.append(el('h2', 'settings-heading', 'Konto'));
  konto.append(el('div', 'settings-name', person?.name ?? '–'));
  const logoutBtn = el('button', 'btn btn-block', 'Abmelden');
  logoutBtn.type = 'button';
  logoutBtn.addEventListener('click', () => {
    void deps.api
      .logout()
      .catch(() => undefined)
      .then(() => deps.onLogout());
  });
  konto.append(logoutBtn);
  screen.append(konto);

  // ── Darstellung ──
  const darstellung = el('section', 'card settings-section');
  darstellung.append(el('h2', 'settings-heading', 'Darstellung'));
  const themeToggle = el('div', 'period-toggle theme-toggle');
  themeToggle.setAttribute('role', 'radiogroup');
  themeToggle.setAttribute('aria-label', 'Darstellung');
  const themeButtons = new Map<ThemePref, HTMLButtonElement>();
  function markActive(active: ThemePref): void {
    for (const [pref, btn] of themeButtons) {
      btn.className = pref === active ? 'period-btn period-btn-active' : 'period-btn';
      btn.setAttribute('aria-checked', String(pref === active));
    }
  }
  for (const pref of THEME_PREFS) {
    const btn = el('button', 'period-btn', THEME_LABELS[pref]);
    btn.type = 'button';
    btn.setAttribute('role', 'radio');
    btn.addEventListener('click', () => {
      setTheme(window.localStorage, pref);
      markActive(pref);
    });
    themeButtons.set(pref, btn);
    themeToggle.append(btn);
  }
  markActive(loadThemePref(window.localStorage));
  darstellung.append(
    themeToggle,
    el('p', 'muted settings-hint', '„Automatisch“ folgt der Einstellung des iPhones.'),
  );
  screen.append(darstellung);

  // ── Passkeys ──
  const passkeys = el('section', 'card settings-section');
  passkeys.append(el('h2', 'settings-heading', 'Passkeys'));
  const passkeyList = el('div', 'passkey-list');
  const passkeyError = el('p', 'field-error', '');
  passkeyError.hidden = true;
  const addPasskeyBtn = el('button', 'btn btn-block', 'Passkey hinzufügen');
  addPasskeyBtn.type = 'button';
  passkeys.append(passkeyList, addPasskeyBtn, passkeyError);
  screen.append(passkeys);

  async function reloadPasskeys(): Promise<void> {
    passkeyList.textContent = '';
    try {
      const list = await deps.api.passkeys();
      if (list.length === 0) {
        passkeyList.append(el('p', 'muted settings-empty', 'Noch kein Passkey hinterlegt.'));
        return;
      }
      for (const pk of list) {
        const row = el('div', 'passkey-row');
        const info = el('div', 'passkey-info');
        info.append(
          el('div', 'passkey-nickname', pk.nickname ?? 'Passkey'),
          el('div', 'muted passkey-date', `angelegt am ${formatDateLabel(pk.createdAt.slice(0, 10))}`),
        );
        const deleteBtn = el('button', 'passkey-delete', 'Löschen');
        deleteBtn.type = 'button';
        deleteBtn.addEventListener('click', () => {
          if (!window.confirm('Diesen Passkey löschen?')) return;
          void deps.api
            .passkeyDelete(pk.id)
            .then(() => reloadPasskeys())
            .catch(() => {
              passkeyError.textContent = 'Löschen fehlgeschlagen.';
              passkeyError.hidden = false;
            });
        });
        row.append(info, deleteBtn);
        passkeyList.append(row);
      }
    } catch {
      passkeyList.append(el('p', 'muted settings-empty', 'Passkeys konnten nicht geladen werden.'));
    }
  }
  void reloadPasskeys();

  addPasskeyBtn.addEventListener('click', () => {
    passkeyError.hidden = true;
    addPasskeyBtn.disabled = true;
    void (async () => {
      try {
        const options = (await deps.api.passkeyRegisterBegin()) as unknown as RegisterBeginOptions;
        const credential = (await navigator.credentials.create({
          publicKey: {
            challenge: base64UrlToBytes(options.challenge),
            rp: { name: options.rp?.name ?? 'Satzbuch', id: options.rp?.id ?? 'localhost' },
            user: {
              id: base64UrlToBytes(options.user?.id ?? ''),
              name: options.user?.name ?? '',
              displayName: options.user?.displayName ?? options.user?.name ?? '',
            },
            pubKeyCredParams: (options.pubKeyCredParams ?? [
              { type: 'public-key', alg: -7 },
              { type: 'public-key', alg: -257 },
            ]) as PublicKeyCredentialParameters[],
            timeout: options.timeout ?? 60000,
            authenticatorSelection: options.authenticatorSelection as PublicKeyCredentialCreationOptions['authenticatorSelection'],
            excludeCredentials: (options.excludeCredentials ?? []).map((c) => ({
              id: base64UrlToBytes(c.id),
              type: 'public-key' as const,
            })),
            attestation: (options.attestation as PublicKeyCredentialCreationOptions['attestation']) ?? 'none',
          },
        })) as PublicKeyCredential | null;
        if (!credential) {
          throw new Error('Kein Credential erstellt');
        }
        await deps.api.passkeyRegisterFinish(attestationToJson(credential), options.challenge);
        await reloadPasskeys();
      } catch {
        passkeyError.textContent = 'Passkey-Hinzufügen fehlgeschlagen. Bitte erneut versuchen.';
        passkeyError.hidden = false;
      } finally {
        addPasskeyBtn.disabled = false;
      }
    })();
  });

  // ── Daten ──
  const daten = el('section', 'card settings-section');
  daten.append(el('h2', 'settings-heading', 'Daten'));
  const exportLink = el('a', 'btn btn-block', 'CSV-Export');
  exportLink.href = deps.api.exportUrl();
  exportLink.download = '';
  daten.append(exportLink, el('p', 'muted settings-hint', 'Sicherung: Daten-Volume des Servers kopieren.'));
  screen.append(daten);

  // ── Info ──
  const info = el('section', 'card settings-section');
  info.append(el('h2', 'settings-heading', 'Info'));
  info.append(el('p', 'muted settings-hint', 'Satzbuch · Konzeptstand Dez 2026'));
  screen.append(info);

  root.append(screen);
}