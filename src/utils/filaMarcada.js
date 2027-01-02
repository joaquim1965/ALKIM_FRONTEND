/**
 * utils/filaMarcada.js — fila marcada al clicarla, en TODAS las tablas (14/12/2026, petición del usuario).
 *
 * Un solo gestor para toda la aplicación (se activa en main.jsx): al clicar una fila del cuerpo de cualquier
 * tabla (<tbody><tr>) o de una lista pintada con claseFila (clase «fila-tema»), se marca con data-marcada="1"
 * y se desmarca la que estuviera marcada en esa misma tabla o lista. El color es el de fila seleccionada del
 * tema (--color-table-row-selected / --color-on-table-row-selected), en styles/utilities.css.
 * No cambia nada de React: las tablas no tienen que hacer nada para tenerlo.
 *
 * Excepción (31/12/2026): una tabla con `data-marca-propia` se queda fuera. Es para las que ya saben cuál es su fila
 * elegida y la cambian sin clic (flechas, dirección…): marcan la suya con data-elegida="1", que lleva el mismo color.
 */
const SELECTOR = 'tbody > tr, .fila-tema';

export function activarFilaMarcada() {
  if (typeof document === 'undefined' || document.__filaMarcada) return;
  document.__filaMarcada = true;
  document.addEventListener('click', (e) => {
    const fila = e.target instanceof Element ? e.target.closest(SELECTOR) : null;
    if (!fila || !fila.parentElement || fila.closest('[data-marca-propia]')) return;
    // Las filas de cabecera o de totales pintadas como cabecera dentro del cuerpo no se marcan.
    if (fila.classList.contains('bg-table-header') || fila.querySelector(':scope > th')) return;
    for (const otra of fila.parentElement.querySelectorAll(':scope > [data-marcada]')) {
      if (otra !== fila) otra.removeAttribute('data-marcada');
    }
    fila.setAttribute('data-marcada', '1');
  }, true);
}
