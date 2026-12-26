/**
 * Ancho justo de una lista desplegable (23/12/2026, norma del usuario): tan ancha como su texto más largo, no más.
 * Devuelve el `style` del <select>: el texto más largo en `ch` más el relleno y la flecha. Ver NORMAS_DESARROLLO §15.
 */
export function anchoLista(textos, extraRem = 3.25) {
  const largo = Math.max(4, ...(textos || []).map((t) => String(t ?? '').length));
  return { width: `calc(${largo}ch + ${extraRem}rem)`, minWidth: 0, maxWidth: '100%' };
}

/** Ancho de un campo de fecha «dd/mm/aaaa» (NORMAS_DESARROLLO §15). */
export const ANCHO_FECHA = { width: 'calc(10ch + 1.75rem)', minWidth: 0 };
