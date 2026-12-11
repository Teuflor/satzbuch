import { el } from '../lib/dom.js';

export interface Sheet {
  el: HTMLElement;
  setContent(node: HTMLElement): void;
  /** Sheet aus dem DOM nehmen und onClose aufrufen (idempotent). */
  close(): void;
}

export interface SheetOpts {
  title: string;
  onClose: () => void;
}

/** Alle offenen Sheets entfernen (z. B. bevor ein neues geöffnet wird). */
export function removeOpenSheets(): void {
  document.querySelectorAll('.sheet-backdrop').forEach((node) => node.remove());
}

/**
 * Bottom Sheet (Mockup-Optik: Backdrop, 28px-abgerundeter Sheet-Kopf,
 * Drag-Handle, Schließen-Button). Schließen nur via Button/Backdrop/close() –
 * keine Drag-Geste (YAGNI).
 *
 * Das Sheet hängt an document.body, nicht am Screen-Root. Deshalb muss es
 * sich beim Schließen selbst entfernen – ein Re-Render des Screens erreicht
 * es nicht.
 */
export function createSheet(opts: SheetOpts): Sheet {
  removeOpenSheets();

  const backdrop = el('div', 'sheet-backdrop');
  const sheet = el('div', 'sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', opts.title);

  const handle = el('div', 'sheet-handle');
  const header = el('div', 'sheet-header');
  const title = el('h2', 'sheet-title', opts.title);
  const closeBtn = el('button', 'icon-btn sheet-close', '✕');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Schließen');
  header.append(title, closeBtn);

  const body = el('div', 'sheet-body');
  sheet.append(handle, header, body);
  backdrop.append(sheet);

  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    backdrop.remove();
    opts.onClose();
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });

  return {
    el: backdrop,
    setContent(node: HTMLElement): void {
      body.textContent = '';
      body.append(node);
    },
    close,
  };
}
