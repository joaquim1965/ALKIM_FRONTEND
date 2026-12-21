/**
 * piezasCampo — los campos en el editor se ven como en Word, «Renta», y son UNA pieza (19/12/2026, petición
 * del usuario): se borran enteros y no se puede escribir dentro. Al guardar vuelven a ser [[Renta]], que es
 * lo que entiende el servidor (services/firmas/combinar.js). Escribir «Renta» o <<Renta>> también crea la pieza.
 */
const ETIQUETAS_DENTRO = /^<\/?(strong|b|em|i|u|s|span|font)\b[^>]*>$/i;
const escapar = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const igual = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const visible = (nombre) => `«${nombre}»`;

export function crearPieza(nombre) {
  const s = document.createElement('span'); s.className = 'campo'; s.dataset.campo = nombre; s.textContent = visible(nombre);
  return s;
}
/** Lo que tiene que poner la pieza: su nombre o, con «Marcar campos», el valor (data-ver). */
const textoDe = (p) => p.dataset.ver || visible(p.dataset.campo || '');
const textosDe = (p) => { const l = []; const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); while (w.nextNode()) l.push(w.currentNode); return l; };
const igualador = (x) => igual(x).replace(/[^a-z0-9]+/g, ' ').trim();
export const nombresDe = (papel) => [...new Set([...papel.querySelectorAll('span.campo')].map((p) => p.dataset.campo).filter(Boolean))];
/**
 * «Marcar campos»: cada pieza enseña su valor (`valores` = { normal, avalista }, services/firmas/combinar.js); con
 * null vuelve el nombre. Solo cambia lo que se ve: al guardar sigue siendo [[Campo]]. El formato se conserva.
 */
export function pintarValores(papel, valores) {
  let avalista = false;
  for (const b of papel.children) {
    const solo = b.textContent.trim() === b.querySelector('span.campo')?.textContent ? igualador(b.querySelector('span.campo').dataset.campo) : '';
    if (solo === 'si avalista') avalista = true; else if (solo === 'fin' || solo === 'si no avalista') avalista = false;
    for (const p of [...(b.matches('span.campo') ? [b] : []), ...b.querySelectorAll('span.campo')]) {
      const v = valores && ((avalista && valores.avalista[p.dataset.campo]) || valores.normal[p.dataset.campo]);
      if (v) p.dataset.ver = v.texto; else delete p.dataset.ver;
      p.classList.toggle('falta', Boolean(v?.falta)); if (valores) p.title = visible(p.dataset.campo); else p.removeAttribute('title');
      if (p.textContent !== textoDe(p)) { const l = textosDe(p); if (l.length) l.forEach((x, i) => { x.data = i ? '' : textoDe(p); }); else p.textContent = textoDe(p); }
    }
  }
}
/** HTML guardado → HTML del editor. */
export const aPiezas = (html) => String(html || '').replace(/\[\[((?:[^\][<]|<[^>]*>)+)\]\]/g, (todo, n) => {
  const et = n.match(/<[^>]*>/g) || []; if (!et.every((x) => ETIQUETAS_DENTRO.test(x))) return todo;
  const nombre = n.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  return nombre ? `<span class="campo" data-campo="${escapar(nombre)}">${escapar(visible(nombre))}</span>${et.join('')}` : todo;
});
/** Piezas → [[Campo]], sobre una copia del papel. Se conserva el formato puesto a la pieza (negrita, tamaño…). */
export function aCorchetes(copia) {
  copia.querySelectorAll('span.campo').forEach((s) => {
    textosDe(s).forEach((x, i) => { x.data = i ? '' : `[[${s.dataset.campo}]]`; });
    s.removeAttribute('class'); ['data-campo', 'data-ver', 'title'].forEach((a) => s.removeAttribute(a));
    if (!s.getAttribute('style')) s.replaceWith(...s.childNodes);
  });
  return copia;
}
const ponerCursor = (nodo, i) => { const r = document.createRange(); r.setStart(nodo, i); r.collapse(true); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); };
/** La pieza donde está el cursor, si está DENTRO de ella (no en un borde). */
export function piezaDelCursor() {
  const s = window.getSelection(); if (!s.rangeCount || !s.isCollapsed) return null;
  const n = s.anchorNode; const p = (n.nodeType === 1 ? n : n.parentElement)?.closest('span.campo'); if (!p) return null;
  const r = document.createRange(); r.selectNodeContents(p); r.setEnd(n, s.anchorOffset); const i = r.toString().length;
  return i > 0 && i < p.textContent.length ? p : null;
}
export function elegirPieza(p) { const r = document.createRange(); r.selectNode(p); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
export function cursorTras(p) { const x = p.nextSibling?.nodeType === 3 ? p.nextSibling : document.createTextNode(''); if (!x.parentNode) p.after(x); ponerCursor(x, 0); }

/**
 * Tras cada cambio: lo escrito pegado a una pieza sale fuera, una pieza a la que le falta algo se quita
 * entera, y «Renta» o <<Renta>> escritos a mano se convierten en pieza si el campo existe.
 */
export function reparar(papel, conocidos) {
  const s = window.getSelection();
  papel.querySelectorAll('span.campo span.campo').forEach((p) => { let f = p.parentElement.closest('span.campo'); while (f.parentElement.closest('span.campo')) f = f.parentElement.closest('span.campo'); f.after(p); });   // nunca una dentro de otra
  papel.querySelectorAll('span.campo').forEach((p) => {
    const bien = textoDe(p); const t = p.textContent; if (t === bien) return;
    const aqui = s.rangeCount && p.contains(s.anchorNode);
    if (t.startsWith(bien) || t.endsWith(bien)) {
      const delante = !t.startsWith(bien); const x = document.createTextNode(delante ? t.slice(0, -bien.length) : t.slice(bien.length));
      p.textContent = bien; if (delante) p.before(x); else p.after(x);
      if (aqui) ponerCursor(x, x.data.length);
      return;
    }
    const hueco = document.createTextNode(''); const padre = p.parentNode; p.replaceWith(hueco);
    if (aqui) ponerCursor(hueco, 0);
    if (!padre.textContent && !padre.querySelector?.('img,br') && /^(P|H[1-3]|LI|TD)$/.test(padre.tagName)) padre.append(document.createElement('br'));
  });
  const w = document.createTreeWalker(papel, NodeFilter.SHOW_TEXT); const textos = [];
  while (w.nextNode()) if (/«[^«»]+»|<<[^<>]+>>/.test(w.currentNode.data) && !w.currentNode.parentElement.closest('span.campo')) textos.push(w.currentNode);
  for (let x of textos) {
    for (;;) {
      const m = [...x.data.matchAll(/«([^«»]+)»|<<([^<>]+)>>/g)].map((y) => [y, conocidos.find((c) => igual(c) === igual(y[1] || y[2]))]).find(([, c]) => c); if (!m) break;
      const [y, nombre] = m; const aqui = s.rangeCount && s.anchorNode === x ? s.anchorOffset : -1;
      const resto = x.splitText(y.index); const cola = resto.splitText(y[0].length); resto.replaceWith(crearPieza(nombre));
      if (aqui >= y.index + y[0].length) ponerCursor(cola, aqui - y.index - y[0].length);
      x = cola;
    }
  }
}
