import { useEffect } from 'react';
import { textoAImporte, numeroATexto } from '../utils/format';

/**
 * **Números automáticos** (26/12/2026, petición del usuario): en toda la web, al pulsar Intro o al salir de un
 * campo numérico (los `<input inputmode="decimal">`), lo escrito se convierte en un número de verdad y se
 * enseña como en España: «1374,00» → «1.374,00», «1374» → «1.374», «964,5» → «964,50», «1.929,0901» se queda igual.
 *
 * Va a nivel de documento y en captura (antes que los onBlur de cada pantalla). El valor nuevo se pone con el
 * «setter» nativo y un evento `input`, para que React lo guarde en el estado del formulario como si se hubiera
 * escrito. Si lo escrito no es un número, no se toca (la pantalla avisará al guardar).
 * Un campo puede quedarse fuera con `data-sin-formato`.
 * Las pantallas leen el valor con `textoAImporte` (utils/format.js), que entiende el punto de millares.
 */
const ES_NUMERICO = 'input[inputmode="decimal"]:not([data-sin-formato]):not([type="number"])';
const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;

export function formatearCampo(el) {
  if (!el?.matches?.(ES_NUMERICO) || el.readOnly || el.disabled) return;
  const antes = el.value;
  if (!String(antes).trim()) return;
  const n = textoAImporte(antes);
  if (n === null) return;
  // Si se escribieron decimales («1374,00», «12.5»), se enseñan al menos 2: «1.374,00», «12,50».
  const t = String(antes).trim();
  // Desde 1.000 siempre con decimales («1.374,00»): así el punto de millares nunca se confunde con el decimal.
  const nuevo = numeroATexto(n, { conDecimales: Math.abs(n) >= 1000 || /[.,]\d*$/.test(t) });
  if (nuevo === antes) return;
  try {
    if (setter) setter.call(el, nuevo); else el.value = nuevo;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } catch { /* si la página no lo admite, se deja como estaba */ }
}

export default function useNumerosAutomaticos() {
  useEffect(() => {
    const alSalir = (e) => formatearCampo(e.target);
    const alIntro = (e) => { if (e.key === 'Enter') formatearCampo(e.target); };
    document.addEventListener('focusout', alSalir, true);
    document.addEventListener('keydown', alIntro, true);
    return () => {
      document.removeEventListener('focusout', alSalir, true);
      document.removeEventListener('keydown', alIntro, true);
    };
  }, []);
}
