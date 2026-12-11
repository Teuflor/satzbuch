import { el } from '../lib/dom.js';

export interface StepperOpts {
  /** Anzeigewert (z. B. „60" oder „62,5" – fertig formatiert). */
  value: string;
  unit: string;
  onDec: () => void;
  onInc: () => void;
  labelDec: string;
  labelInc: string;
}

/** Mockup-Optik: − grau rund, Wert + Unit, + violett rund. */
export function createStepper(opts: StepperOpts): HTMLElement {
  const wrap = el('div', 'stepper');

  const dec = el('button', 'stepper-btn stepper-btn-dec', '\u2212');
  dec.type = 'button';
  dec.setAttribute('aria-label', opts.labelDec);
  dec.addEventListener('click', opts.onDec);

  const value = el('div', 'stepper-value');
  value.append(el('span', 'stepper-num', opts.value), el('span', 'stepper-unit', opts.unit));

  const inc = el('button', 'stepper-btn stepper-btn-inc', '+');
  inc.type = 'button';
  inc.setAttribute('aria-label', opts.labelInc);
  inc.addEventListener('click', opts.onInc);

  wrap.append(dec, value, inc);
  return wrap;
}