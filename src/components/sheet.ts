import { el } from '../lib/dom.js';

export interface Sheet {
  el: HTMLElement;
  setContent(node: HTMLElement): void;
}

export interface SheetOpts {
  title: string;
  onClose: () => void;
}

/**
 * Bottom Sheet (Mockup-Optik: Backdrop, 28px-abgerundeter Sheet-Kopf,
 * Drag-Handle, Schließen-Button). Schließen nur via Button/Backdrop –
 * keine Drag-Geste (YAGNI).
 */
export function createSheet(opts: SheetOpts): Sheet {
  const backdrop = el('div', 'sheet-backdrop');
  const sheet = el('div', 'sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');

  const handle = el('div', 'sheet-handle');
  const header = el('div', 'sheet-header');
  const title = el('h2', 'sheet-title', opts.title);
  const closeBtn = el('button', 'icon-btn sheet-close', '✕');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Schließen');
  closeBtn.addEventListener('click', opts.onClose);
  header.append(title, closeBtn);

  const body = el('div', 'sheet-body');
  sheet.append(handle, header, body);
  backdrop.append(sheet);

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) opts.onClose();
  });

  return {
    el: backdrop,
    setContent(node: HTMLElement): void {
      body.textContent = '';
      body.append(node);
    },
  };
}