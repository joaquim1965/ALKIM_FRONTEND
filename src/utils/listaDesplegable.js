/**
 * Listas desplegables de TODA la web (20/12/2026, petición del usuario).
 *
 * La lista de un <select> la pinta el navegador: ni se le puede dar el ancho ni avisa de la opción que hay bajo el
 * ratón, así que no se podía leer. Aquí se sustituye, en un solo sitio, por una lista propia para todos los <select>
 * (los que hay y los que se añadan; no hay que tocar cada página):
 *   · ancho justo: el de la opción más larga, ni más ni menos (tope: la ventana);
 *   · lee la opción al dejar el ratón encima 1 s, y al momento con las flechas (la voz de hooks/useMenuSpeech);
 *   · no se sale de la ventana: se abre hacia arriba si abajo no cabe, y se desplaza.
 *
 * El <select> sigue siendo el de siempre: conserva el foco y, al elegir, recibe sus eventos `input` y `change`, así que
 * React no nota la diferencia. Teclado: Espacio, F4 o Alt+flecha abren; flechas, Inicio/Fin, Re/Av Pág, letras, Intro
 * elige, Esc cierra. En móviles y tabletas (dedo) se deja la lista del sistema. No toca los <select multiple> ni los que
 * llevan `size`; para dejar uno como el del navegador: data-lista="navegador".
 *
 * Se activa en main.jsx. `ajustarLista` la usa también SelectLista.
 */
import { speakMenuLabel, hablarAlPasar, cancelarAlPasar } from '../hooks/useMenuSpeech';

const MARGEN = 12;      // separación con el borde de la ventana

/**
 * Coloca una lista (position: fixed) junto a su campo `r` (rectángulo), con el ancho de su opción más larga.
 * Si se necesita barra de desplazamiento, se le hace sitio para que no tape el texto.
 */
export function ajustarLista(lista, r) {
  const abajo = window.innerHeight - r.bottom - MARGEN;
  const arriba = r.top - MARGEN;
  const e = lista.style;
  e.maxHeight = 'none';
  e.width = 'max-content';
  e.minWidth = '0';
  e.maxWidth = `${window.innerWidth - 2 * MARGEN}px`;
  // Hacia abajo si cabe entera; si no, hacia donde haya más sitio.
  const haciaArriba = lista.offsetHeight + 4 > abajo && arriba > abajo;
  e.maxHeight = `${Math.max(80, (haciaArriba ? arriba : abajo) - 4)}px`;
  e.top = haciaArriba ? 'auto' : `${r.bottom + 4}px`;
  e.bottom = haciaArriba ? `${window.innerHeight - r.top + 4}px` : 'auto';
  e.left = '0px';
  e.overflowY = 'hidden';
  e.overflowY = lista.scrollHeight > lista.clientHeight + 1 ? 'scroll' : 'hidden';
  const ancho = lista.getBoundingClientRect().width;
  e.left = `${Math.max(MARGEN, Math.min(r.left, window.innerWidth - MARGEN - ancho))}px`;
}

const esNuestro = (el) => el instanceof HTMLSelectElement && !el.multiple && el.size <= 1 && el.dataset.lista !== 'navegador';
const conDedo = () => window.matchMedia?.('(pointer: coarse)').matches;
const esMac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');
const texto = (o) => o.label || o.textContent || '';

const BASE = 'cursor-pointer whitespace-pre px-4 py-2';
const clases = (elegida, activa, apagada) => [BASE,
  elegida ? 'bg-primary font-black text-on-primary' : (activa ? 'bg-surface-hover text-on-surface-hover' : ''),
  elegida && activa ? 'ring-2 ring-inset ring-current' : '', apagada ? 'opacity-60' : ''].join(' ');

let abierta = null;     // { select, ul, filas: [{ li, i, o }], activa, vigia }

function pintar() {
  for (const f of abierta.filas) f.li.className = clases(f.i === abierta.select.selectedIndex, f.i === abierta.activa, f.apagada);
}

function marcar(i, { conRaton = false } = {}) {
  const fila = abierta?.filas.find((f) => f.i === i);
  if (!fila) return;
  const cambia = abierta.activa !== i;
  abierta.activa = i;
  pintar();
  if (conRaton) { window.setTimeout(() => { if (abierta?.activa === i) hablarAlPasar(texto(fila.o)); }, 0); return; }
  fila.li.scrollIntoView({ block: 'nearest' });
  if (cambia) speakMenuLabel(texto(fila.o), { rapido: true });
}

function cerrar() {
  if (!abierta) return;
  cancelarAlPasar();
  window.clearInterval(abierta.vigia);
  abierta.select.removeAttribute('data-lista-abierta');
  abierta.ul.remove();
  abierta = null;
}

function elegir(i) {
  const { select, filas } = abierta;
  const fila = filas.find((f) => f.i === i);
  if (!fila || fila.apagada) return;
  cerrar();
  select.focus({ preventScroll: true });
  if (select.selectedIndex === i) return;
  select.selectedIndex = i;
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function abrir(select) {
  cerrar();
  const ul = document.createElement('ul');
  ul.setAttribute('role', 'listbox');
  ul.setAttribute('aria-label', select.getAttribute('aria-label') || select.labels?.[0]?.innerText?.split('\n')[0] || '');
  ul.className = 'custom-scrollbar overscroll-contain rounded-xl border border-border bg-background py-1 text-sm font-bold text-on-background shadow-2xl';
  ul.style.cssText = 'position:fixed;z-index:10000;margin:0;list-style:none';
  const filas = [];
  const fila = (o, dentro) => {
    if (o.hidden) return;
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(o.index === select.selectedIndex));
    li.textContent = texto(o) || '\u00A0';
    if (dentro) li.style.paddingLeft = '2rem';
    const apagada = o.disabled || Boolean(o.parentElement?.disabled);
    if (apagada) li.setAttribute('aria-disabled', 'true');
    li.dataset.i = o.index;
    ul.appendChild(li);
    filas.push({ li, i: o.index, o, apagada });
  };
  for (const hijo of select.children) {
    if (hijo instanceof HTMLOptGroupElement) {
      const titulo = document.createElement('li');
      titulo.setAttribute('role', 'presentation');
      titulo.className = 'whitespace-pre px-4 pb-1 pt-2 text-xs font-black uppercase';
      titulo.textContent = hijo.label;
      ul.appendChild(titulo);
      for (const o of hijo.children) fila(o, true);
    } else if (hijo instanceof HTMLOptionElement) fila(hijo, false);
  }
  if (!filas.length) return;

  // Lo que se pulsa en la lista no llega a la página: si no, una ventana abierta creería que se ha pulsado fuera.
  for (const tipo of ['pointerdown', 'mousedown', 'mouseup', 'pointerup']) ul.addEventListener(tipo, (e) => { e.stopPropagation(); if (tipo === 'mousedown') e.preventDefault(); });
  ul.addEventListener('click', (e) => { e.stopPropagation(); const li = e.target.closest('li[data-i]'); if (li) elegir(Number(li.dataset.i)); });
  ul.addEventListener('mouseover', (e) => { const li = e.target.closest('li[data-i]'); if (li) marcar(Number(li.dataset.i), { conRaton: true }); });
  ul.addEventListener('mouseleave', cancelarAlPasar);

  document.body.appendChild(ul);
  select.setAttribute('data-lista-abierta', '');
  // La página puede redibujar o quitar el <select> con la lista abierta.
  const vigia = window.setInterval(() => { if (!select.isConnected || select.disabled) cerrar(); }, 300);
  abierta = { select, ul, filas, activa: select.selectedIndex, vigia, busca: { letras: '', hasta: 0 } };
  pintar();
  ajustarLista(ul, select.getBoundingClientRect());
  const actual = filas.find((f) => f.i === select.selectedIndex);
  if (actual) actual.li.scrollIntoView({ block: 'nearest' });
}

function teclaAbierta(e) {
  const { filas, activa, ul, busca } = abierta;
  const utiles = filas.filter((f) => !f.apagada);
  const n = utiles.findIndex((f) => f.i === activa);
  const ir = (k) => { const f = utiles[Math.min(utiles.length - 1, Math.max(0, k))]; if (f) marcar(f.i); };
  const pagina = Math.max(1, Math.floor(ul.clientHeight / 36));
  if (e.key === 'Tab') { cerrar(); return; }
  if (e.ctrlKey || e.metaKey) return;
  switch (e.key) {
    case 'ArrowDown': if (e.altKey) cerrar(); else ir(n + 1); break;
    case 'ArrowUp': if (e.altKey) cerrar(); else ir(n - 1); break;
    case 'PageDown': ir(n + pagina); break;
    case 'PageUp': ir(n - pagina); break;
    case 'Home': ir(0); break;
    case 'End': ir(utiles.length - 1); break;
    case 'Enter': case ' ': elegir(activa); break;
    case 'Escape': case 'F4': cerrar(); break;
    default: {
      if (e.key.length !== 1) return;
      const ahora = Date.now();
      busca.letras = (ahora < busca.hasta ? busca.letras : '') + e.key.toLowerCase();
      busca.hasta = ahora + 700;
      const f = utiles.find((x) => texto(x.o).trim().toLowerCase().startsWith(busca.letras));
      if (f) marcar(f.i);
    }
  }
  e.preventDefault();
  e.stopImmediatePropagation();
}

let activado = false;
export function activarListasDesplegables() {
  if (activado) return;
  activado = true;
  window.addEventListener('mousedown', (e) => {
    const select = e.target?.closest?.('select');
    if (abierta && !abierta.ul.contains(e.target) && select !== abierta.select) cerrar();
    if (!select || e.button !== 0 || !esNuestro(select) || select.disabled || conDedo()) return;
    e.preventDefault();                       // así el navegador no abre la suya
    select.focus({ preventScroll: true });
    if (abierta) cerrar(); else abrir(select);
  }, true);
  window.addEventListener('keydown', (e) => {
    if (abierta) { teclaAbierta(e); return; }
    const select = e.target;
    if (!esNuestro(select) || select.disabled || conDedo() || e.ctrlKey || e.metaKey) return;
    const flecha = e.key === 'ArrowDown' || e.key === 'ArrowUp';
    if (e.key === ' ' || e.key === 'F4' || (flecha && (e.altKey || esMac))) { e.preventDefault(); abrir(select); }
  }, true);
  window.addEventListener('resize', cerrar);
  window.addEventListener('blur', cerrar);
  window.addEventListener('focusin', (e) => { if (abierta && e.target !== abierta.select) cerrar(); });
  window.addEventListener('scroll', (e) => {
    if (abierta && !abierta.ul.contains(e.target)) ajustarLista(abierta.ul, abierta.select.getBoundingClientRect());
  }, true);
}
