import type { ApiClient, ApiError } from '../api.js';
import type { Person } from '../../shared/types.js';

export interface AuthScreenDeps {
  api: ApiClient;
  onAuthenticated: (person: Person) => void;
}

/* ── Base64url-Helfer für die WebAuthn-Umrechnung (Browser-Teil, manuell getestet) ── */

function base64UrlToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (const b of view) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

interface LoginBeginOptions {
  challenge: string;
  allowCredentials?: { id: string }[];
  userVerification?: 'required' | 'preferred' | 'discouraged';
  timeout?: number;
  rpId?: string;
}

/** Entschlüsselten Authenticator-Assertion-Response ins Server-Format übersetzen. */
function assertionToJson(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response;
  if (!(response instanceof AuthenticatorAssertionResponse)) {
    throw new Error('Unerwarteter Credential-Typ');
  }
  return {
    id: credential.id,
    rawId: bytesToBase64Url(credential.rawId),
    type: 'public-key',
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      clientDataJSON: bytesToBase64Url(response.clientDataJSON),
      authenticatorData: bytesToBase64Url(response.authenticatorData),
      signature: bytesToBase64Url(response.signature),
      ...(response.userHandle ? { userHandle: bytesToBase64Url(response.userHandle) } : {}),
    },
  };
}

async function passkeyLogin(api: ApiClient): Promise<Person> {
  const options = (await api.passkeyLoginBegin()) as unknown as LoginBeginOptions;
  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToBytes(options.challenge),
      allowCredentials: (options.allowCredentials ?? []).map((c) => ({
        id: base64UrlToBytes(c.id),
        type: 'public-key' as const,
      })),
      userVerification: options.userVerification ?? 'preferred',
      timeout: options.timeout ?? 60000,
      ...(options.rpId ? { rpId: options.rpId } : {}),
    },
  })) as PublicKeyCredential | null;
  if (!credential) {
    throw new Error('Kein Passkey gefunden');
  }
  const { person } = await api.passkeyLoginFinish(assertionToJson(credential), options.challenge);
  return person;
}

/* ── DOM-Helfer ── */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function germanError(e: unknown): string {
  if (e instanceof Error && 'code' in e) {
    const err = e as ApiError;
    switch (err.code) {
      case 'exists':
        return 'Es existiert bereits ein Konto.';
      case 'validation':
        return 'Bitte prüfe deine Eingaben.';
      case 'locked':
        return err.message || 'Konto temporär gesperrt.';
      case 'invalid_credentials':
        return 'Name oder Passwort ist falsch.';
      default:
        return err.message || 'Etwas ist schiefgelaufen.';
    }
  }
  return 'Etwas ist schiefgelaufen.';
}

/* ── Screen ── */

export function renderAuthScreen(root: HTMLElement, deps: { api: ApiClient; onAuthenticated: (person: Person) => void }): void {
  root.textContent = '';
  const wrap = el('div', 'auth-screen');
  const card = el('div', 'card auth-card');
  const title = el('h1', 'auth-title', 'Satzbuch');
  const subtitle = el('p', 'muted auth-subtitle', 'Dein Trainingstagebuch.');
  const form = el('form', 'auth-form');
  const nameInput = el('input', 'auth-input');
  nameInput.type = 'text';
  nameInput.placeholder = 'Name';
  nameInput.autocomplete = 'username';
  const passwordInput = el('input', 'auth-input');
  passwordInput.type = 'password';
  passwordInput.placeholder = 'Passwort';
  passwordInput.autocomplete = 'current-password';
  const submit = el('button', 'btn btn-primary btn-block', 'Anmelden');
  submit.type = 'submit';
  const passkeyButton = el('button', 'btn btn-block', 'Mit Passkey anmelden');
  passkeyButton.type = 'button';
  const error = el('p', 'auth-error', '');
  error.hidden = true;

  form.append(nameInput, passwordInput, submit);
  card.append(title, subtitle, form, passkeyButton, error);
  wrap.append(card);
  root.append(wrap);

  const showError = (message: string): void => {
    error.textContent = message;
    error.hidden = false;
  };
  const clearError = (): void => {
    error.hidden = true;
  };

  deps.api
    .setupStatus()
    .then(({ required }) => {
      if (required) {
        title.textContent = 'Willkommen bei Satzbuch';
        subtitle.textContent = 'Lege dein Konto an – du bist gleich angemeldet.';
        submit.textContent = 'Konto anlegen';
        passwordInput.autocomplete = 'new-password';
      }
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearError();
        submit.disabled = true;
        try {
          const name = nameInput.value.trim();
          const password = passwordInput.value;
          const { person } = required ? await deps.api.register(name, password) : await deps.api.login(name, password);
          deps.onAuthenticated(person);
        } catch (e) {
          showError(germanError(e));
        } finally {
          submit.disabled = false;
        }
      });
      passkeyButton.addEventListener('click', async () => {
        clearError();
        passkeyButton.disabled = true;
        try {
          const person = await passkeyLogin(deps.api);
          deps.onAuthenticated(person);
        } catch {
          showError('Passkey-Anmeldung fehlgeschlagen. Bitte Passwort verwenden.');
        } finally {
          passkeyButton.disabled = false;
        }
      });
    })
    .catch((e) => showError(germanError(e)));
}