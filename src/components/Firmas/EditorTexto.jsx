/**
 * EditorTexto — editor con barra de formato, como la de Word (19/12/2026, petición del usuario).
 *
 * Lo usan las plantillas de documentos y los emails de Cartera ▸ Firmas. Sin librerías: un bloque
 * editable del navegador. Todo lo que pone la barra está en la lista cerrada del servidor
 * (BACKEND/services/firmas/html.js): si se añade un formato aquí, hay que admitirlo allí.
 *
 *   <EditorTexto ref={ref} inicial={html} onCambio={fn} campos={[{ grupo, nombres }]} firmas={[{ valor, texto }]} />
 *   ref.current.html()     → HTML actual
 *   ref.current.poner(h)   → cambia todo el texto
 *
 * El papel es blanco con letra negra en todos los temas: enseña cómo saldrá impreso.
 */
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ImageMinus, ImagePlus, IndentDecrease, IndentIncrease, Italic,
  Redo2, RemoveFormatting, Replace, SeparatorHorizontal, Signature, Table, TableRowsSplit, Underline, Undo2,
} from 'lucide-react';
import Tooltip from '../UI/Tooltip';
import { textoAImporte } from '../../utils/format';
import VentanaCarga from '../UI/VentanaCarga';
import { aCorchetes, aPiezas, crearPieza, cursorTras, elegirPieza, nombresDe, piezaDelCursor, pintarValores, reparar, visible } from './piezasCampo';
import { useTmTr } from '../../contexts/TmTrContext';

export const LETRAS = ['Times New Roman', 'Arial', 'Calibri', 'Cambria', 'Courier New', 'Georgia', 'Verdana'];
const TAMANOS = [8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36];
const SIGNOS = [['', '—'], ['•', '•'], ['-', '-'], ['*', '*'], ['>', '>'], ['→', '→'], ['✓', '✓'], ['▪', '▪'], ['1.', '1. 2. 3.'], ['a)', 'a) b) c)']];

/** Estilos del papel (los del PDF: BACKEND/services/firmas/paginas.js). Es papel, no tema. */
export const ESTILO_PAPEL = `
.papel-firma { background: var(--color-background); color: var(--color-on-background); border: 1px solid var(--color-border); font: 11pt/1.32 "Times New Roman", "Liberation Serif", serif; }
.papel-firma p { margin: 0 0 9px; } .papel-firma h1, .papel-firma h2, .papel-firma h3 { font-family: inherit; letter-spacing: normal; line-height: inherit; text-transform: none; } .papel-firma h1 { font-size: 18px; font-weight: 700; margin: 0 0 12px; }
.papel-firma h2 { font-size: 15.5px; font-weight: 700; margin: 10px 0 8px; } .papel-firma h3 { font-size: 14.67px; font-weight: 700; margin: 8px 0 6px; }
.papel-firma strong { font-weight: 700; } .papel-firma em { font-style: italic; }
.papel-firma ul { list-style: disc; padding-left: 24px; margin: 0 0 9px; } .papel-firma ol { list-style: decimal; padding-left: 24px; margin: 0 0 9px; }
.papel-firma table, .papel-firma td { font-family: inherit; font-size: inherit; } .papel-firma *:not(mark):not(.campo) { color: inherit !important; background-color: transparent !important; } .papel-firma img { background-color: #fff !important; } .papel-firma table { border-collapse: collapse; width: 100%; margin: 4px 0 12px; } .papel-firma td { border: 1px solid currentColor; padding: 4px 7px; vertical-align: top; min-width: 2em; }
.papel-firma p[data-signo] { position: relative; } .papel-firma p[data-signo]::before { content: attr(data-signo); position: absolute; left: -0.6cm; }
.papel-firma hr { border: 0; border-top: 2px dashed currentColor; margin: 14px 0; } .papel-firma img { max-width: 100%; display: inline; vertical-align: middle; }
.papel-firma img[data-elegida] { outline: 3px solid currentColor; outline-offset: 2px; }
.papel-firma .fotos { table-layout: fixed; } .papel-firma .fotos td { border: 0; padding: 4px 6px 8px; text-align: center; } .papel-firma .fotos img { max-height: 400px; }
.papel-firma .pagina { display: grid; grid-template-columns: 94px minmax(0, 1fr); column-gap: 18px; padding: 14px 0 22px; } .papel-firma .pagina + .pagina { border-top: 2px solid currentColor; }
.papel-firma .num-pagina { grid-column: 1 / -1; margin: 0 0 14px; text-align: center; font-weight: 700; }
.papel-firma .lateral { align-self: center; display: flex; flex-direction: column; gap: 16px; } .papel-firma .lateral .f { height: 53px; border-bottom: 1px solid currentColor; }
.papel-firma .lateral img, .papel-firma .lateral svg { display: block; width: 94px; height: 50px; object-fit: contain; } .papel-firma .pagina svg { background-color: #fff !important; }
.papel-firma .sigue { margin-bottom: 0; } .papel-firma .sigue[style*="justify"] { text-align-last: justify; }
.papel-firma .pagina .firmas { display: flex; flex-wrap: wrap; gap: 18px 26px; border: 0; padding: 0; margin-top: 20px; } .papel-firma .caja { width: 100%; max-width: 250px; } .papel-firma .caja b, .papel-firma .caja small { display: block; }
.papel-firma .caja b { font-weight: 700; margin-top: 4px; } .papel-firma .caja small { font-size: 11.5px; } .papel-firma .caja .trazo { height: 92px; border-bottom: 1px solid currentColor; } .papel-firma .caja .trazo img, .papel-firma .caja .trazo svg { display: block; width: 100%; height: 88px; object-fit: contain; }
.papel-firma .pagina .zona { position: relative; align-items: center; max-width: 100%; } .papel-firma .zona small { position: absolute; left: 4px; right: 4px; bottom: 2px; font-size: 9px; text-align: center; } .papel-firma .zona img, .papel-firma .zona svg { width: 258px; height: 78px; object-fit: contain; }
.papel-firma mark { background: #ff0; color: #000; padding: 0 2px; }
.papel-firma .zona { display: inline-flex; width: 270px; height: 96px; border: 1px solid currentColor; align-items: flex-end; justify-content: center; font-size: 10px; vertical-align: middle; }
.papel-firma .firmas { border: 1px solid currentColor; min-height: 90px; margin-top: 18px; padding: 8px; font-size: 13px; }
/* «Resaltar campos»: fondo verde y letra blanca en cualquier tema; es el verde más claro en el que el blanco se lee bien. */
.papel-firma.resaltar .campo, .papel-firma.resaltar mark { background: #15833f; color: #fff; padding: 0 3px; border-radius: 3px; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.papel-firma.resaltar mark, .papel-firma.resaltar .campo.falta { outline: 2px solid #ff0; }
.papel-firma .campo { white-space: normal; cursor: pointer; }
`;

const EN_BLOQUE = /^(P|H1|H2|H3|UL|OL|TABLE|HR)$/;
const CM = 37.795;

function Boton({ texto, activo = false, children, ...resto }) {
  return (
    <Tooltip texto={texto}>
      <button type="button" aria-label={texto} aria-pressed={activo} onMouseDown={(e) => e.preventDefault()} {...resto}
        className={`grid h-10 min-w-10 place-items-center rounded-lg border px-2 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40
          ${activo ? 'border-on-surface1 bg-tab-hover text-on-tab-hover' : 'border-border bg-surface1 text-on-surface1 hover:bg-surface-hover hover:text-on-surface-hover'}`}>
        {children}
      </button>
    </Tooltip>
  );
}
const Grupo = ({ children }) => <div className="contents after:mx-1 after:h-8 after:border-r after:border-border after:content-[''] last:after:hidden">{children}</div>;
function Numero({ etiqueta, valor, onValor, paso = 1, min = 0, max = 100, unidad }) {
  const [t, setT] = useState(String(valor ?? ''));
  useEffect(() => { setT(String(valor ?? '').replace('.', ',')); }, [valor]);
  const fijar = () => { const n = textoAImporte(t) ?? NaN; if (t !== '' && Number.isFinite(n)) onValor(Math.min(Math.max(n, min), max)); else setT(String(valor ?? '').replace('.', ',')); };
  return (
    <label className="flex items-center gap-1 text-xs font-bold text-on-surface2">
      <span className="select-text">{etiqueta}</span>
      <input className="input-base px-2 py-1.5 text-sm" style={{ width: 'calc(4ch + 1.2rem)' }} inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)}
        onBlur={fijar} onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); fijar(); }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onValor(Math.min(Math.max(Math.round(((Number(valor) || 0) + (e.key === 'ArrowUp' ? paso : -paso)) * 100) / 100, min), max)); }
        }} />
      <span className="select-text">{unidad}</span>
    </label>
  );
}

/** Imagen → JPEG o PNG de 1000 px como mucho, para que no pese. */
async function leerImagen(fichero) {
  if (!/^image\/(png|jpeg|webp)$/.test(fichero.type)) throw new Error('La imagen tiene que ser JPG, PNG o WEBP.');
  const mapa = await createImageBitmap(fichero);
  const escala = Math.min(1, 1000 / Math.max(mapa.width, mapa.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(mapa.width * escala); lienzo.height = Math.round(mapa.height * escala);
  lienzo.getContext('2d').drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
  const png = fichero.type === 'image/png' ? lienzo.toDataURL('image/png') : '';
  const datos = png && png.length < 900000 ? png : lienzo.toDataURL('image/jpeg', 0.85);
  if (datos.length > 1300000) throw new Error('La imagen pesa demasiado. Prueba con una más pequeña.');
  return { datos, ancho: Math.min(lienzo.width / CM, 12) };
}

const EditorTexto = forwardRef(function EditorTexto({ inicial = '', onCambio, campos = [], firmas = [], alto = '70vh', etiqueta = 'Texto', resaltar = false, arrastre = '', traerValores = null }, ref) {
  const { t } = useTmTr('Firmas');
  const papel = useRef(null);
  const rango = useRef(null);                       // última selección dentro del papel (los desplegables quitan el foco)
  const pasos = useRef({ lista: [], i: -1 });       // deshacer / rehacer propio: la barra cambia cosas que el navegador no deshace
  const temporizador = useRef(null);
  const [estado, setEstado] = useState({ letra: '', tamano: '', alinea: 'left', sangria: 0, signo: '', antes: 0, despues: 7, linea: 1.3, b: false, i: false, u: false, bloque: 'P' });
  const [distancia, setDistancia] = useState(1);    // cm de cada sangría
  const [imagen, setImagen] = useState(null);
  const [cargarImagen, setCargarImagen] = useState(false);
  const [buscar, setBuscar] = useState(null);       // { que, por, aviso }

  // «Marcar campos» («C»): cada campo enseña su valor y va marcado, como en la pestaña Documento
  const [marcar, setMarcar] = useState(false); const valores = useRef(null); const espera = useRef(null); const turno = useRef(0);
  const refrescar = useCallback(async () => {
    if (!marcar || !traerValores || !papel.current) return;
    turno.current += 1; const yo = turno.current; const nombres = nombresDe(papel.current); if (!nombres.length) return;
    const v = await traerValores(nombres).catch(() => undefined);
    if (yo !== turno.current || !papel.current) return;
    if (v) { valores.current = v; pintarValores(papel.current, v); } else setMarcar(false);      // el aviso lo da la pantalla
  }, [marcar, traerValores]);
  useEffect(() => {
    if (!marcar) { turno.current += 1; valores.current = null; pintarValores(papel.current, null); return undefined; }
    espera.current = setTimeout(refrescar, valores.current ? 400 : 0);
    return () => clearTimeout(espera.current);
  }, [marcar, refrescar]);
  /** Tras cambiar el texto: lo que ya se sabe se pone al momento; si hay un campo nuevo, se pide. */
  const repintar = () => {
    pintarValores(papel.current, valores.current);      // sin «C», el nombre: también en lo pegado desde un texto con «C»
    if (valores.current && nombresDe(papel.current).some((n) => !(n in valores.current.normal))) { clearTimeout(espera.current); espera.current = setTimeout(refrescar, 300); }
  };

  const limpio = useCallback(() => {
    const c = papel.current.cloneNode(true);
    c.querySelectorAll('[data-elegida]').forEach((n) => n.removeAttribute('data-elegida'));
    return aCorchetes(c).innerHTML;
  }, []);
  const apuntar = useCallback(() => {
    const h = limpio(); const p = pasos.current;
    if (p.lista[p.i] === h) return;
    p.lista = [...p.lista.slice(0, p.i + 1), h].slice(-80); p.i = p.lista.length - 1;
    onCambio?.(h);
  }, [limpio, onCambio]);

  const poner = useCallback((html) => {
    papel.current.innerHTML = aPiezas(html) || '<p><br></p>';
    rango.current = null; setImagen(null);
    pasos.current = { lista: [limpio()], i: 0 };
  }, [limpio]);
  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    poner(inicial);
    return () => clearTimeout(temporizador.current);
    // `inicial` solo al abrir: después manda lo escrito (para cambiarlo, ref.poner).
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Selección ──
  const dentro = (n) => n && papel.current?.contains(n);
  const bloqueDe = (n) => { let x = n; while (x && x.parentNode !== papel.current) x = x.parentNode; return x?.nodeType === 1 ? x : null; };
  const leerEstado = useCallback(() => {
    const s = window.getSelection();
    if (!s.rangeCount || !dentro(s.anchorNode)) return;
    rango.current = s.getRangeAt(0).cloneRange();
    const el = s.anchorNode.nodeType === 1 ? (s.anchorNode.childNodes[s.anchorOffset] || s.anchorNode) : s.anchorNode.parentElement;
    const e = el.nodeType === 1 ? el : el.parentElement;
    const bl = bloqueDe(s.anchorNode);
    const cs = getComputedStyle(e); const cb = bl ? getComputedStyle(bl) : cs;
    const letra = cs.fontFamily.split(',')[0].replace(/["']/g, '');
    const pt = (v) => Math.round(parseFloat(v) * 0.75 * 2) / 2 || 0;
    setEstado({
      letra: LETRAS.find((x) => x.toLowerCase() === letra.toLowerCase()) || '', tamano: pt(cs.fontSize), b: Number(cs.fontWeight) >= 600, i: cs.fontStyle === 'italic', u: document.queryCommandState('underline'),
      alinea: { start: 'left', end: 'right' }[cb.textAlign] || cb.textAlign, sangria: bl ? Math.round((parseFloat(cb.marginLeft) / CM) * 100) / 100 : 0, signo: bl?.dataset.signo || '',
      antes: pt(cb.marginTop), despues: pt(cb.marginBottom), linea: Math.round((parseFloat(cb.lineHeight) / parseFloat(cb.fontSize)) * 100) / 100 || 1.3, bloque: bl?.tagName || 'P',
    });
  }, []);
  useEffect(() => { document.addEventListener('selectionchange', leerEstado); return () => document.removeEventListener('selectionchange', leerEstado); }, [leerEstado]);

  const recuperar = () => {
    papel.current.focus({ preventScroll: true });
    const s = window.getSelection();
    if (rango.current && dentro(rango.current.commonAncestorContainer)) { s.removeAllRanges(); s.addRange(rango.current); } else if (!dentro(s.anchorNode)) {
      const r = document.createRange(); r.selectNodeContents(papel.current); r.collapse(false); s.removeAllRanges(); s.addRange(r);
    }
    return s;
  };
  const hecho = () => { leerEstado(); apuntar(); };
  const orden = (cmd, valor = null, css = true) => { recuperar(); document.execCommand('styleWithCSS', false, css); document.execCommand(cmd, false, valor); hecho(); };

  /** Los párrafos que toca la selección. El texto suelto se mete antes en un párrafo. */
  const bloques = () => {
    const s = recuperar(); const r = s.getRangeAt(0);
    [...papel.current.childNodes].forEach((n) => {
      if (n.nodeType === 1 && EN_BLOQUE.test(n.tagName)) return;
      if (n.nodeType === 3 && !n.data.trim()) return;
      const p = document.createElement('p'); n.replaceWith(p);
      if (n.nodeName === 'DIV') p.append(...n.childNodes); else p.append(n);
    });
    const lista = [...papel.current.children].filter((b) => r.intersectsNode(b));
    return lista.length ? lista : [bloqueDe(s.anchorNode)].filter(Boolean);
  };
  const estilo = (cambios) => { bloques().forEach((b) => Object.assign(b.style, cambios)); hecho(); };
  const sangrar = (n) => {
    bloques().forEach((b) => { const cm = Math.max(0, Math.min(10, (parseFloat(b.style.marginLeft) || 0) + n * distancia)); b.style.marginLeft = cm ? `${Math.round(cm * 100) / 100}cm` : ''; });
    hecho();
  };
  const sangriaA = (niveles) => estilo({ marginLeft: niveles ? `${Math.round(niveles * distancia * 100) / 100}cm` : '' });
  const ponerSigno = (signo) => {
    let n = 0;
    bloques().forEach((b) => {
      if (b.tagName !== 'P') return;
      if (!signo) { delete b.dataset.signo; return; }
      b.dataset.signo = signo === '1.' ? `${n + 1}.` : signo === 'a)' ? `${String.fromCharCode(97 + (n % 26))})` : signo;
      n += 1;
      if (!(parseFloat(b.style.marginLeft) > 0)) b.style.marginLeft = `${distancia}cm`;
    });
    hecho();
  };
  const tamano = (pt) => {
    if (!pt) return;
    recuperar();
    document.execCommand('styleWithCSS', false, false); document.execCommand('fontSize', false, '7');
    papel.current.querySelectorAll('font[size="7"]').forEach((f) => {
      const s = document.createElement('span'); s.style.fontSize = `${pt}pt`; if (f.face) s.style.fontFamily = f.face;
      s.append(...f.childNodes); s.querySelectorAll('span').forEach((x) => { x.style.fontSize = ''; }); f.replaceWith(s);
    });
    hecho();
  };
  const titulo = (et) => {
    bloques().forEach((b) => { if (!/^(P|H[1-3])$/.test(b.tagName) || b.tagName === et) return; const n = document.createElement(et); n.style.cssText = b.style.cssText; n.append(...b.childNodes); b.replaceWith(n); });
    rango.current = null; hecho();
  };
  const conocidos = [...campos.flatMap((g) => g.nombres), ...firmas.map((f) => f.valor)];
  /** `x` = [[Campo]]. Entra como una pieza, con la letra de donde está el cursor, y el cursor queda detrás. */
  const insertarTexto = (x) => {
    const nombre = x?.match(/^\[\[(.+)\]\]$/)?.[1]; if (!nombre) return;
    const s = recuperar(); const dentroDe = piezaDelCursor(); if (dentroDe) cursorTras(dentroDe);
    let r = s.getRangeAt(0); r.deleteContents(); reparar(papel.current, conocidos); r = s.getRangeAt(0);
    const borde = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('span.campo');
    if (borde) { cursorTras(borde); r = s.getRangeAt(0); }
    if (r.startContainer === papel.current) { const b = papel.current.childNodes[Math.max(0, r.startOffset - 1)]; const en = b?.nodeType === 1 && /^(P|H[1-3])$/.test(b.tagName) ? b : papel.current.appendChild(document.createElement('p')); r.selectNodeContents(en); r.collapse(false); }
    const p = crearPieza(nombre); r.insertNode(p); if (p.nextSibling?.nodeName === 'BR' && !p.nextSibling.nextSibling) p.nextSibling.remove();
    repintar(); cursorTras(p); hecho();
  };
  useImperativeHandle(ref, () => ({
    html: () => { clearTimeout(temporizador.current); return limpio(); }, poner,
    /** Pone un texto donde estaba el cursor. Devuelve false si aún no se ha puesto el cursor. */
    insertar: (x) => { if (!rango.current || !dentro(rango.current.commonAncestorContainer)) return false; insertarTexto(x); return true; },
    aLaAltura: (parte) => { const c = papel.current.parentElement; c.scrollTop = parte * (c.scrollHeight - c.clientHeight); },
    /** Cambio de nombre de un campo, en el texto y en lo que se puede deshacer: «Deshacer» no trae el nombre viejo. */
    cambiarTodo: (fn) => {
      clearTimeout(temporizador.current); const p = pasos.current; const h = limpio();
      if (p.lista[p.i] !== h) { p.lista = [...p.lista.slice(0, p.i + 1), h]; p.i = p.lista.length - 1; }
      p.lista = p.lista.map(fn);
      if (p.lista[p.i] !== h) { papel.current.innerHTML = aPiezas(p.lista[p.i]); rango.current = null; setImagen(null); repintar(); }
    },
  }));
  /** Campo arrastrado desde la tabla: entra donde se suelta. El navegador ya enseña el cursor mientras se arrastra. */
  const soltar = (e) => {
    const x = arrastre && e.dataTransfer.getData(arrastre); if (!x) return;
    e.preventDefault();
    let r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (!r) { const c = document.caretPositionFromPoint?.(e.clientX, e.clientY); if (c) { r = document.createRange(); r.setStart(c.offsetNode, c.offset); } }
    if (r && dentro(r.startContainer)) { r.collapse(true); rango.current = r; }
    insertarTexto(x);
  };
  const trasElBloque = (nodo) => { const b = bloques().pop(); if (b) b.after(nodo); else papel.current.append(nodo); return nodo; };
  const salto = () => { const hr = trasElBloque(document.createElement('hr')); if (!hr.nextElementSibling) hr.insertAdjacentHTML('afterend', '<p><br></p>'); hecho(); };
  const tabla = () => { const x = document.createElement('table'); x.innerHTML = `<tbody>${'<tr><td><br></td><td><br></td></tr>'.repeat(3)}</tbody>`; trasElBloque(x); if (!x.nextElementSibling) x.insertAdjacentHTML('afterend', '<p><br></p>'); hecho(); };
  const filaMas = () => { const s = recuperar(); const fila = (s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement)?.closest('tr'); if (!fila) return; const n = fila.cloneNode(true); n.querySelectorAll('td').forEach((c) => { c.innerHTML = '<br>'; }); fila.after(n); hecho(); };

  const mover = (d) => {
    clearTimeout(temporizador.current); if (d < 0) apuntar();
    const p = pasos.current; const i = p.i + d;
    if (i < 0 || i >= p.lista.length) return;
    p.i = i; papel.current.innerHTML = aPiezas(p.lista[i]); rango.current = null; setImagen(null); repintar(); onCambio?.(p.lista[i]);
  };

  // ── Imágenes ──
  const elegir = (img) => {
    papel.current.querySelectorAll('[data-elegida]').forEach((n) => n.removeAttribute('data-elegida'));
    if (img) img.setAttribute('data-elegida', '');
    setImagen(img ? { nodo: img, ancho: Math.round((img.getBoundingClientRect().width / CM) * 10) / 10 } : null);
  };
  const subirImagen = async (f) => {
    const { datos, ancho } = await leerImagen(f);
    const img = document.createElement('img'); img.src = datos; img.style.width = `${Math.round(ancho * 10) / 10}cm`;
    const s = recuperar(); const r = s.getRangeAt(0); r.collapse(false);
    if (bloqueDe(r.startContainer) && bloqueDe(r.startContainer).tagName !== 'HR') r.insertNode(img); else { const p = document.createElement('p'); p.append(img); trasElBloque(p); }
    hecho();
  };

  // ── Buscar y reemplazar (dentro de cada trozo de texto con el mismo formato) ──
  const textos = (soloLibre = false) => { const l = []; const w = document.createTreeWalker(papel.current, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (!soloLibre || !w.currentNode.parentElement.closest('span.campo')) l.push(w.currentNode); return l; };
  const buscarSiguiente = () => {
    const q = buscar.que.toLowerCase(); if (!q) return;
    const l = textos(); const r0 = rango.current;
    const desde = r0 && dentro(r0.endContainer) ? l.indexOf(r0.endContainer) : -1;
    const orden2 = desde < 0 ? l.map((n) => [n, 0]) : [[l[desde], r0.endOffset], ...l.slice(desde + 1).map((n) => [n, 0]), ...l.slice(0, desde + 1).map((n) => [n, 0])];
    const sitio = orden2.map(([n, d]) => [n, n.data.toLowerCase().indexOf(q, d)]).find(([, i]) => i >= 0);
    if (!sitio) { setBuscar({ ...buscar, aviso: t('no_encontrado', 'No se ha encontrado.') }); return; }
    const r = document.createRange(); r.setStart(sitio[0], sitio[1]); r.setEnd(sitio[0], sitio[1] + buscar.que.length);
    rango.current = r; const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    sitio[0].parentElement.scrollIntoView({ block: 'center' }); setBuscar({ ...buscar, aviso: '' });
  };
  const reemplazarTodo = () => {
    if (!buscar.que) return;
    const re = new RegExp(buscar.que.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); let n = 0;
    textos(true).forEach((x) => { const nuevo = x.data.replace(re, () => { n += 1; return buscar.por; }); if (nuevo !== x.data) x.data = nuevo; });
    setBuscar({ ...buscar, aviso: `${n} ${t('cambios', 'cambios')}` }); rango.current = null; apuntar();
  };

  const nivel = distancia ? Math.round(estado.sangria / distancia) : 0;
  const sel = 'input-base px-2 py-1.5 text-sm h-10';

  return (
    <div className="rounded-2xl border border-border bg-surface2">
      <style>{ESTILO_PAPEL}</style>
      <div role="toolbar" aria-label={t('barra', 'Barra de formato')} className="sticky top-0 z-20 flex flex-wrap items-center gap-1 rounded-t-2xl border-b border-border bg-surface2 p-2">
        <Grupo>
          <Boton texto={t('deshacer', 'Deshacer')} onClick={() => mover(-1)}><Undo2 size={18} /></Boton>
          <Boton texto={t('rehacer', 'Rehacer')} onClick={() => mover(1)}><Redo2 size={18} /></Boton>
          <Boton texto={t('buscar_reemplazar', 'Buscar y reemplazar')} activo={Boolean(buscar)} onClick={() => setBuscar(buscar ? null : { que: String(window.getSelection() || '').slice(0, 80), por: '', aviso: '' })}><Replace size={18} /></Boton>
        </Grupo>
        <Grupo>
          <select aria-label={t('estilo', 'Estilo')} className={sel} value={/^H[1-3]$/.test(estado.bloque) ? estado.bloque : 'P'} onChange={(e) => titulo(e.target.value)}>
            <option value="P">{t('normal', 'Normal')}</option><option value="H1">{t('titulo_1', 'Título 1')}</option><option value="H2">{t('titulo_2', 'Título 2')}</option><option value="H3">{t('titulo_3', 'Título 3')}</option>
          </select>
          <select aria-label={t('tipo_letra', 'Tipo de letra')} className={sel} value={estado.letra} onChange={(e) => orden('fontName', e.target.value)}>
            {!estado.letra && <option value="">{t('letra', 'Letra')}</option>}
            {LETRAS.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <select aria-label={t('tamano_letra', 'Tamaño de letra')} className={sel} value={estado.tamano} onChange={(e) => tamano(Number(e.target.value))}>
            {!TAMANOS.includes(estado.tamano) && <option value={estado.tamano}>{estado.tamano || t('tamano', 'Tamaño')}</option>}
            {TAMANOS.map((x) => <option key={x} value={x}>{String(x).replace('.', ',')}</option>)}
          </select>
          <Boton texto={t('negrita', 'Negrita')} activo={estado.b} onClick={() => orden('bold', null, false)}><Bold size={18} /></Boton>
          <Boton texto={t('cursiva', 'Cursiva')} activo={estado.i} onClick={() => orden('italic', null, false)}><Italic size={18} /></Boton>
          <Boton texto={t('subrayado', 'Subrayado')} activo={estado.u} onClick={() => orden('underline', null, false)}><Underline size={18} /></Boton>
          <Boton texto={t('quitar_formato', 'Quitar el formato del texto')} onClick={() => orden('removeFormat')}><RemoveFormatting size={18} /></Boton>
        </Grupo>
        <Grupo>
          <Boton texto={t('izquierda', 'Alinear a la izquierda')} activo={estado.alinea === 'left'} onClick={() => estilo({ textAlign: 'left' })}><AlignLeft size={18} /></Boton>
          <Boton texto={t('centrar', 'Centrar')} activo={estado.alinea === 'center'} onClick={() => estilo({ textAlign: 'center' })}><AlignCenter size={18} /></Boton>
          <Boton texto={t('derecha', 'Alinear a la derecha')} activo={estado.alinea === 'right'} onClick={() => estilo({ textAlign: 'right' })}><AlignRight size={18} /></Boton>
          <Boton texto={t('justificar', 'Justificar')} activo={estado.alinea === 'justify'} onClick={() => estilo({ textAlign: 'justify' })}><AlignJustify size={18} /></Boton>
        </Grupo>
        <Grupo>
          <Boton texto={t('menos_sangria', 'Disminuir sangría')} onClick={() => sangrar(-1)}><IndentDecrease size={18} /></Boton>
          <Boton texto={t('mas_sangria', 'Aumentar sangría')} onClick={() => sangrar(1)}><IndentIncrease size={18} /></Boton>
          <select aria-label={t('sangrias', 'Número de sangrías')} className={sel} value={nivel} onChange={(e) => sangriaA(Number(e.target.value))}>
            {[0, 1, 2, 3, 4, 5, ...(nivel > 5 ? [nivel] : [])].map((n) => <option key={n} value={n}>{t('sangria', 'Sangría')} {n}</option>)}
          </select>
          <Numero etiqueta={t('distancia', 'Distancia')} unidad="cm" valor={distancia} onValor={(v) => setDistancia(v || 1)} paso={0.25} min={0.25} max={4} />
          <select aria-label={t('signo', 'Signo de la sangría')} className={sel} value={/^\d/.test(estado.signo) ? '1.' : /^[a-z]\)/.test(estado.signo) ? 'a)' : estado.signo} onChange={(e) => ponerSigno(e.target.value)}>
            {SIGNOS.map(([v, x]) => <option key={v} value={v}>{v ? x : t('sin_signo', 'Sin signo')}</option>)}
          </select>
        </Grupo>
        <Grupo>
          <Numero etiqueta={t('antes', 'Antes')} unidad="pt" valor={estado.antes} onValor={(v) => estilo({ marginTop: `${v}pt` })} max={72} />
          <Numero etiqueta={t('despues', 'Después')} unidad="pt" valor={estado.despues} onValor={(v) => estilo({ marginBottom: `${v}pt` })} max={72} />
          <Numero etiqueta={t('interlineado', 'Interlineado')} valor={estado.linea} onValor={(v) => estilo({ lineHeight: String(v) })} paso={0.1} min={0.8} max={3} />
        </Grupo>
        <Grupo>
          {traerValores && <Boton texto={t('marcar_campos', 'Marcar campos')} activo={marcar} onClick={() => setMarcar((v) => !v)}>«C»</Boton>}
          {campos.length > 0 && (
            <label className="flex items-center gap-1 text-on-surface2">
              <select aria-label={t('insertar_campo', 'Insertar campo')} className={`${sel} w-52`} value="" onChange={(e) => insertarTexto(e.target.value)}>
                <option value="">{t('insertar_campo', 'Insertar campo')}</option>
                {campos.map((g) => <optgroup key={g.grupo} label={g.grupo}>{g.nombres.map((n) => <option key={n} value={`[[${n}]]`}>{visible(n)}</option>)}</optgroup>)}
              </select>
            </label>
          )}
          {firmas.length > 0 && (
            <label className="flex items-center gap-1 text-on-surface2"><Signature size={18} aria-hidden="true" />
              <select aria-label={t('insertar_firma', 'Rectángulo de firma')} className={`${sel} w-52`} value="" onChange={(e) => insertarTexto(e.target.value)}>
                <option value="">{t('insertar_firma', 'Rectángulo de firma')}</option>
                {firmas.map((f) => <option key={f.valor} value={`[[${f.valor}]]`}>{f.texto}</option>)}
              </select>
            </label>
          )}
        </Grupo>
        <Grupo>
          <Boton texto={t('anadir_imagen', 'Añadir imagen')} onClick={() => { recuperar(); setCargarImagen(true); }}><ImagePlus size={18} /></Boton>
          <Boton texto={t('quitar_imagen', 'Quitar la imagen marcada')} disabled={!imagen} onClick={() => { imagen.nodo.remove(); setImagen(null); apuntar(); }}><ImageMinus size={18} /></Boton>
          {imagen && <Numero etiqueta={t('ancho', 'Ancho')} unidad="cm" valor={imagen.ancho} paso={0.5} min={0.5} max={17} onValor={(v) => { imagen.nodo.style.width = `${v}cm`; setImagen({ ...imagen, ancho: v }); apuntar(); }} />}
          <Boton texto={t('tabla', 'Insertar tabla')} onClick={tabla}><Table size={18} /></Boton>
          <Boton texto={t('fila', 'Añadir una fila a la tabla')} onClick={filaMas}><TableRowsSplit size={18} /></Boton>
          <Boton texto={t('salto', 'Salto de página')} onClick={salto}><SeparatorHorizontal size={18} /></Boton>
        </Grupo>
      </div>
      {buscar && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-2 text-sm font-bold text-on-surface2">
          <input autoFocus aria-label={t('buscar', 'Buscar')} placeholder={t('buscar', 'Buscar')} className="input-base px-2 py-1.5" value={buscar.que} onChange={(e) => setBuscar({ ...buscar, que: e.target.value, aviso: '' })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscarSiguiente(); } }} />
          <input aria-label={t('reemplazar_por', 'Reemplazar por')} placeholder={t('reemplazar_por', 'Reemplazar por')} className="input-base px-2 py-1.5" value={buscar.por} onChange={(e) => setBuscar({ ...buscar, por: e.target.value })} />
          <Boton texto={t('siguiente', 'Buscar siguiente')} onClick={buscarSiguiente}>{t('siguiente', 'Buscar siguiente')}</Boton>
          <Boton texto={t('reemplazar_todo', 'Reemplazar todo')} onClick={reemplazarTodo}>{t('reemplazar_todo', 'Reemplazar todo')}</Boton>
          <span role="status" className="select-text">{buscar.aviso}</span>
        </div>
      )}
      <div className="custom-scrollbar overflow-y-auto p-4" style={{ height: alto }}>
        <div ref={papel} className={`papel-firma ${resaltar || marcar ? 'resaltar' : ''} mx-auto min-h-full max-w-[17.5cm] p-8 shadow-lg`} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={etiqueta} spellCheck lang="es"
          onDrop={soltar} onInput={(e) => { if (!e.nativeEvent.isComposing) { reparar(papel.current, conocidos); repintar(); } clearTimeout(temporizador.current); temporizador.current = setTimeout(apuntar, 400); }}
          onClick={(e) => { elegir(e.target.tagName === 'IMG' ? e.target : null); const c = e.target.closest('span.campo'); if (c && window.getSelection().isCollapsed) elegirPieza(c); }}
          onKeyDown={(e) => {
            if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { const c = piezaDelCursor(); if (c) cursorTras(c); }      // dentro de un campo no se escribe
            if (e.key === 'Tab') { e.preventDefault(); sangrar(e.shiftKey ? -1 : 1); return; }
            if (!(e.ctrlKey || e.metaKey)) return;
            const k = e.key.toLowerCase();
            if (k === 'z') { e.preventDefault(); mover(e.shiftKey ? 1 : -1); } else if (k === 'y') { e.preventDefault(); mover(1); }
            else if ({ b: 1, i: 1, u: 1 }[k]) { e.preventDefault(); orden({ b: 'bold', i: 'italic', u: 'underline' }[k], null, false); }
          }} />
      </div>
      {cargarImagen && <VentanaCarga titulo={t('anadir_imagen', 'Añadir imagen')} accept=".jpg,.jpeg,.png,.webp" explicacion={t('imagen_ayuda', 'JPG, PNG o WEBP. Se pone donde está el cursor.')} onCargar={subirImagen} onCerrar={() => setCargarImagen(false)} />}
    </div>
  );
});

export default EditorTexto;
