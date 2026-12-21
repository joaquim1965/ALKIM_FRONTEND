/**
 * FirmarPage — «Leer y firmar» (`/firmar#clave`, 19/12/2026, petición del usuario).
 *
 * Es lo que abre el firmante desde el email, casi siempre en un móvil. Sin sesión, sin menú y sin
 * escribir nada: la clave va en el enlace, detrás de `#`, y no llega a ningún registro de servidor.
 * Se lee con la letra al ancho del móvil (ampliable) y se firma con el dedo en el LATERAL de cada
 * página y en cada rectángulo: la primera vez se dibuja; en las demás basta tocar «Firma aquí».
 *
 * Pasos (20/12/2026, petición del usuario): «¿Cómo funciona?» → marcar las dos casillas de abajo (sin ellas no se
 * puede firmar; el servidor también lo exige) → firmar en todas las páginas → «Enviar documento» → aviso final.
 *
 * `/firmar?prueba=ID` es «Ver como el firmante» (20/12/2026): la misma página, abierta por el usuario con su sesión
 * desde Cartera ▸ Firmas. Firmar o rechazar ahí solo cambia lo que se ve: no sale ninguna petición.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AArrowDown, AArrowUp, ArrowDown, CheckCircle2, Eraser, Eye, PenLine, Send } from 'lucide-react';
import Button from '../components/UI/Button';
import { AvisoError } from '../components/UI/TemaPagina';
import { VentanaEmergente } from '../components/UI/ZonaArchivos';
import { apiFetch, authHeaders } from '../services/api';
import { useTmTr } from '../contexts/TmTrContext';

const API = import.meta.env.VITE_API_URL || '';
async function pedir(que, cuerpo) {
  let r;
  try {
    r = await fetch(`${API}/firmas/publico/${que}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch { throw Object.assign(new Error(''), { red: true }); }
  const b = await r.json().catch(() => null);
  if (!b?.success) throw Object.assign(new Error(b?.message || ''), { code: b?.code, red: !b });
  return b.data;
}
const PRUEBA = Number(new URLSearchParams(window.location.search).get('prueba')) || 0;
async function abrirPrueba(firmante) {
  let r; try { r = await apiFetch(`/firmas/${PRUEBA}/como-firmante?firmante=${firmante}`, { headers: authHeaders() }); } catch { throw Object.assign(new Error(''), { red: true }); }
  const b = await r.json().catch(() => null);
  if (!b?.success) throw Object.assign(new Error(b?.message || ''), { red: !b });
  return b.data;
}
const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const camino = (l) => { let d = `M${l[0]} ${l[1]}`; for (let i = 2; i < l.length; i += 2) d += `L${l[i]} ${l[i + 1]}`; return l.length < 4 ? `${d}h1` : d; };
/** Firma dibujada, en vectorial: se ve igual a cualquier tamaño. */
const svg = (trazo) => `<svg viewBox="0 0 1000 500" aria-hidden="true">${trazo.map((l) => `<path d="${camino(l)}" fill="none" stroke="#000" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`;
/** Inventario y menaje van uno al lado del otro en el papel; en el móvil, uno debajo del otro para que quepan también con la letra grande. */
const enColumna = (html) => {
  if (!html.includes('class="inventario"')) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('.inventario').forEach((papel) => {
    const filas = [...papel.rows]; if (!filas.length || filas.some((f) => f.cells.length !== 4)) return;
    const menaje = papel.cloneNode(true);
    [[papel, 2], [menaje, 0]].forEach(([x, sobra]) => [...x.rows].forEach((f) => { f.deleteCell(sobra); f.deleteCell(sobra); if (!f.textContent.trim()) f.remove(); }));
    if (menaje.rows.length) papel.after(menaje); if (!papel.rows.length) papel.remove();
  });
  return doc.body.innerHTML;
};
const RE_HUECO = /(<(?:div class="trazo"|span class="zona") data-firma="([^"]+)" data-marca="([^"]+)">)<\/(div|span)>/g;

// El papel es papel (fondo blanco y tinta negra) en cualquier tema; el resto de la página sigue el tema.
const ESTILO = `
.leer-firmar { background: #fff; color: #000; display: flex; border: 1px solid #000; border-radius: 8px; overflow: hidden; }
.leer-firmar .lado { width: 72px; flex: none; border-right: 1px solid #000; display: flex; flex-direction: column; gap: 14px; padding: 10px 4px; }
.leer-firmar .lado .f { text-align: center; } .leer-firmar .lado .f > img, .leer-firmar .lado .f > svg { display: block; width: 64px; height: 36px; object-fit: contain; border-bottom: 1px solid #000; }
.leer-firmar .lado .yo { position: sticky; top: 76px; }
.leer-firmar button { background: #ff0; color: #000; border: 3px solid #000; border-radius: 10px; font: 700 14px/1.2 Arial, sans-serif; cursor: pointer; }
.leer-firmar button:focus-visible { outline: 4px solid #000; outline-offset: 3px; } .leer-firmar button:disabled { opacity: .5; }

.sin-aceptar .leer-firmar button[data-zona] { opacity: .55; }
.leer-firmar .lado button { width: 62px; min-height: 150px; padding: 6px 2px; }
.leer-firmar .cuerpo { min-width: 0; flex: 1; padding: 16px 12px; font-family: "Times New Roman", "Liberation Serif", serif; font-size: calc(17px * var(--letra)); line-height: 1.45; overflow-wrap: break-word; }
.leer-firmar .cuerpo span[style*="font-size"], .leer-firmar .cuerpo [style*="font-size"] { font-size: inherit !important; }
.leer-firmar p { margin: 0 0 .8em; text-indent: 0 !important; } .leer-firmar p[style*="justify"] { text-align: left !important; } .leer-firmar h1, .leer-firmar h2, .leer-firmar h3 { font-family: inherit; letter-spacing: normal; line-height: 1.3; text-transform: none; color: #000; } .leer-firmar h1 { font-size: 1.25em; font-weight: 700; margin: 0 0 .7em; } .leer-firmar h2 { font-size: 1.12em; font-weight: 700; margin: .8em 0 .5em; } .leer-firmar h3 { font-size: 1em; font-weight: 700; margin: .7em 0 .4em; }
.leer-firmar p.sigue { margin-bottom: .2em; } .leer-firmar strong { font-weight: 700; } .leer-firmar em { font-style: italic; }
.leer-firmar p[data-signo] { position: relative; } .leer-firmar p[data-signo]::before { content: attr(data-signo); position: absolute; left: -.9em; }
.leer-firmar ul { list-style: disc; padding-left: 1.3em; margin: 0 0 .8em; } .leer-firmar ol { list-style: decimal; padding-left: 1.5em; margin: 0 0 .8em; }
.leer-firmar .cuerpo img { max-width: 100%; height: auto; display: inline; vertical-align: middle; }
.leer-firmar table, .leer-firmar td { font-family: inherit; font-size: inherit; color: #000; background: #fff; } .leer-firmar table { border-collapse: collapse; width: 100%; margin: .3em 0 .9em; } .leer-firmar td { border: 1px solid #000; padding: 4px 6px; vertical-align: top; }
.leer-firmar .inventario td { overflow-wrap: anywhere; } .leer-firmar .fotos { table-layout: fixed; } .leer-firmar .fotos, .leer-firmar .fotos tbody, .leer-firmar .fotos tr, .leer-firmar .fotos td { display: block; width: 100%; } .leer-firmar .fotos td { border: 0; padding: 0 0 12px; text-align: center; }
.leer-firmar .firmas { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 230px), 1fr)); gap: 18px; margin-top: 18px; }
.leer-firmar .caja b { display: block; margin-top: 4px; } .leer-firmar .caja .trazo { min-height: 100px; border-bottom: 1px solid #000; display: flex; align-items: center; justify-content: center; } .leer-firmar .caja small { font-size: .85em; }
.leer-firmar .zona { display: flex; flex-direction: column; align-items: center; justify-content: center; width: min(270px, 100%); min-height: 110px; border: 1px solid #000; text-align: center; margin: 4px 0; } .leer-firmar .zona small { font-size: .7em; }
.politica p { margin: 0 0 .8em; } .politica h3 { font-size: 1.15em; font-weight: 800; letter-spacing: normal; text-transform: none; margin: 1.2em 0 .4em; } .politica ul { list-style: disc; padding-left: 1.3em; margin: 0 0 .8em; } .politica li { margin: 0 0 .4em; } .politica strong { font-weight: 800; }
.leer-firmar .trazo button, .leer-firmar .zona button { width: 94%; min-height: 84px; margin: 4px; font-size: 18px; }
.leer-firmar .cuerpo .trazo svg, .leer-firmar .cuerpo .zona svg, .leer-firmar .cuerpo .trazo img { width: 200px; height: 96px; object-fit: contain; }
`;

/** Hoja para dibujar la firma: ocupa la pantalla y trabaja en una caja de 1000 × 500. */
function Dibujar({ nombre, ocupado, error, onUsar, onCerrar }) {
  const { t } = useTmTr('Firmar');
  const [lineas, setLineas] = useState([]);
  const caja = useRef(null); const dedo = useRef(null); const titulo = useRef(null);
  useEffect(() => {
    const antes = document.body.style.overflow; document.body.style.overflow = 'hidden'; titulo.current?.focus();
    // Sin esto el navegador trata el trazo como un gesto (deslizar, ampliar) y se come el primer toque en «Firmar».
    const zona = caja.current; const parar = (e) => e.preventDefault(); const gestos = ['touchstart', 'touchmove', 'touchend'];
    gestos.forEach((g) => zona.addEventListener(g, parar, { passive: false }));
    return () => { document.body.style.overflow = antes; gestos.forEach((g) => zona.removeEventListener(g, parar)); };
  }, []);
  const punto = (e) => { const r = caja.current.getBoundingClientRect(); const en = (v) => Math.max(0, Math.min(1000, Math.round(v))); return [en(((e.clientX - r.left) / r.width) * 1000), Math.min(500, en(((e.clientY - r.top) / r.height) * 500))]; };
  const empezar = (e) => { if (dedo.current !== null || lineas.length >= 60) return; dedo.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); const p = punto(e); setLineas((l) => [...l, p]); };
  const seguir = (e) => {
    if (dedo.current !== e.pointerId) return;
    const puntos = (e.nativeEvent.getCoalescedEvents?.() || [e]).map(punto);
    setLineas((l) => {
      const u = [...l[l.length - 1]]; let total = l.reduce((a, x) => a + x.length, 0);
      for (const [x, y] of puntos) if (total < 5900 && u.length < 3990 && Math.hypot(x - u[u.length - 2], y - u[u.length - 1]) >= 5) { u.push(x, y); total += 2; }
      return [...l.slice(0, -1), u];
    });
  };
  const soltar = (e) => { if (dedo.current === e.pointerId) dedo.current = null; };
  // Un toque suelto no es una firma: hace falta un mínimo de recorrido.
  const largo = lineas.reduce((a, l) => { let s = 0; for (let i = 2; i < l.length; i += 2) s += Math.hypot(l[i] - l[i - 2], l[i + 1] - l[i - 1]); return a + s; }, 0);
  return (
    <div role="dialog" aria-modal="true" aria-label={t('dibuja', 'Dibuja tu firma')} className="fixed inset-0 z-50 flex flex-col justify-center gap-3 overflow-y-auto bg-background p-3 text-on-background">
      <div className="mx-auto w-full max-w-4xl space-y-3">
        <h2 ref={titulo} tabIndex={-1} className="select-text text-xl font-black outline-none">{t('dibuja_dedo', 'Dibuja tu firma con el dedo')}</h2>
        <p className="select-text text-base font-bold">{nombre}. {t('gira', 'Si giras el móvil tendrás más sitio.')}</p>
        <svg ref={caja} viewBox="0 0 1000 500" role="img" aria-label={t('recuadro', 'Recuadro para firmar')} className="mx-auto block w-full rounded-xl border-4 border-border"
          style={{ background: '#fff', touchAction: 'none', maxWidth: 'calc((100dvh - 15rem) * 2)', minWidth: '240px', aspectRatio: '2 / 1', cursor: 'crosshair' }}
          onPointerDown={empezar} onPointerMove={seguir} onPointerUp={soltar} onPointerCancel={soltar}>
          <line x1="80" y1="400" x2="920" y2="400" stroke="#000" strokeWidth="2" strokeDasharray="8 10" />
          {lineas.map((l, i) => <path key={i} d={camino(l)} fill="none" stroke="#000" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />)}
        </svg>
        <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>
        <div className="flex flex-wrap justify-between gap-3">
          <Button variant="secondary" size="lg" disabled={ocupado} onClick={onCerrar}>{t('volver', 'Volver')}</Button>
          <Button variant="secondary" size="lg" leftIcon={<Eraser size={20} />} disabled={ocupado || !lineas.length} onClick={() => setLineas([])}>{t('borrar', 'Borrar')}</Button>
          <Button size="lg" loading={ocupado} disabled={ocupado || largo < 250} onClick={() => onUsar(lineas)}>{t('firmar', 'Firmar')}</Button>
        </div>
      </div>
    </div>
  );
}

const Mensaje = ({ titulo, children, bien }) => (
  <main className="grid min-h-dvh place-items-center bg-background p-5 text-on-background">
    <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-surface1 p-6 text-on-surface1">
      {bien && <CheckCircle2 size={56} aria-hidden="true" />}
      <h1 className="select-text text-2xl font-black">{titulo}</h1>
      <div className="select-text space-y-3 text-lg font-bold">{children}</div>
    </div>
  </main>
);

/** Lo primero que se ve al abrir el enlace: cómo funciona, en tres pasos (20/12/2026, petición del usuario). */
function Inicio({ doc, caduca, aviso, onEmpezar }) {
  const { t } = useTmTr('Firmar'); const [antes, despues] = t('paso1_texto', 'Lee el documento entero. Si algo no está bien, no lo firmes y escribe a {email}.').split('{email}');
  const pasos = [
    [Eye, t('paso1', 'Revisa el documento'), doc.contacto ? <>{antes}<a className="break-all underline" href={`mailto:${doc.contacto}`}>{doc.contacto}</a>{despues}</> : t('paso1_sin', 'Lee el documento entero. Si algo no está bien, no lo firmes y avisa a quien te lo envió.')],
    [PenLine, t('paso2', 'Acepta y firma'), t('paso2_texto', 'Marca las dos casillas de abajo y toca «Firma aquí» en cada página. La primera vez dibujas tu firma con el dedo; después basta con tocar.')],
    [Send, t('paso3', 'Envía el documento'), t('paso3_texto', 'Cuando hayas firmado en todas las páginas, pulsa «Enviar documento». Cuando hayan firmado todos, te llegará la copia por email.')],
  ];
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-5 text-on-background">
      <div className="w-full max-w-lg space-y-6">
        {aviso}
        <header className="space-y-1"><p className="select-text text-lg font-bold">{doc.titulo}</p><p className="select-text text-lg font-bold">{doc.nombre}</p></header>
        <h1 className="select-text text-3xl font-black">{t('como_funciona', '¿Cómo funciona?')}</h1>
        <ol className="space-y-6">
          {pasos.map(([Icono, titulo, texto], i) => (
            <li key={titulo} className="flex gap-4"><Icono size={40} className="mt-1 flex-none" aria-hidden="true" />
              <div className="min-w-0 space-y-1"><h2 className="select-text text-xl font-black">{i + 1}. {titulo}</h2><p className="select-text text-lg font-bold">{texto}</p></div></li>
          ))}
        </ol>
        <p className="select-text text-base font-bold">{t('plazo', 'Puedes firmar hasta el')} {caduca}.</p>
        <div className="sticky bottom-0 -mx-5 bg-background px-5 py-3"><Button size="lg" className="w-full" onClick={onEmpezar}>{t('empezar', 'Empezar')}</Button></div>
      </div>
    </main>
  );
}

export default function FirmarPage() {
  const { t, language } = useTmTr('Firmar');
  const clave = useMemo(() => window.location.hash.slice(1), []);
  const [doc, setDoc] = useState(null); const [fallo, setFallo] = useState(null); const [error, setError] = useState('');
  const [dibujar, setDibujar] = useState(null);        // id de la zona que abrió el recuadro
  const [ocupado, setOcupado] = useState(false); const [fin, setFin] = useState(null);
  const [negar, setNegar] = useState(null);            // motivo, mientras la ventana está abierta
  const [letra, setLetra] = useState(1); const [empezado, setEmpezado] = useState(false);
  const [casillas, setCasillas] = useState([false, false]); const [listo, setListo] = useState(false);      // las dos casillas, y si ya se ha pulsado «Firmar»
  const [politica, setPolitica] = useState(false);     // la política de privacidad, abierta
  const papel = useRef(null); const enCurso = useRef(false);

  const [quien, setQuien] = useState(1);               // de prueba: a quién se imita
  const abrir = useCallback(async () => { setFallo(null); setFin(null); try { setDoc(await (PRUEBA ? abrirPrueba(quien) : pedir('abrir', { clave }))); } catch (e) { setFallo(e); } }, [clave, quien]);
  useEffect(() => { abrir(); }, [abrir]);
  useEffect(() => { document.title = t('leer_firmar', 'Leer y firmar'); document.documentElement.lang = language; }, [t, language]);
  /** El mensaje de cada error conocido, en el idioma del móvil; los demás, como los da el servidor. */
  const explicar = (e) => ({
    YA_FIRMADO: t('ya_2', 'Ya has firmado este documento. No tienes que hacer nada más.'),
    CADUCADO: t('caducado_2', 'Pide a quien te lo envió que te mande otro enlace.'),
    ENLACE_NO_VALIDO: t('no_valido', 'Este enlace ya no funciona. Pide a quien te lo envió que te mande otro.'),
  }[e.code] || (e.red ? t('sin_red', 'No hay conexión. Comprueba internet y vuelve a probar. Lo que ya has firmado está guardado.') : e.message || t('fallo', 'No se ha podido conectar. Vuelve a probar en un momento.')));
  const caduca = doc && new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }).format(new Date(doc.caduca_epoch * 1000));

  const yo = doc?.partes.find((p) => p.clave === doc.yo);
  const pendientes = doc?.zonas.filter((z) => !z.firmada) || [];
  const hecha = yo && Object.values(yo.trazos || {})[0];

  const acepta = Boolean(doc?.aceptado) || casillas.every(Boolean);
  const faltaAceptar = t('falta_aceptar', 'Antes de firmar, marca las dos casillas.');

  const irA = (id) => {
    const b = papel.current?.querySelector(`button[data-zona="${id}"]`); if (!b) return;
    const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // La firma del lateral acompaña toda la página: se va al principio de esa página para leerla.
    const pagina = b.closest('.lado') ? b.closest('article') : b;
    pagina.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: b.closest('.lado') ? 'start' : 'center' });
    b.focus({ preventScroll: true });
  };
  const firmar = async (id, trazo) => {
    if (enCurso.current) return;
    enCurso.current = true; setOcupado(true); setError('');
    try {
      const r = PRUEBA ? { quedan: pendientes.length - 1 } : await pedir('firmar', { clave, zona_id: id, acepta, ...(trazo ? { trazo } : {}) });
      setDibujar(null); setListo(true);
      const zona = doc.zonas.find((z) => z.id === id); const dibujo = trazo || hecha;
      const zonas = doc.zonas.map((z) => (z.id === id ? { ...z, firmada: true } : z));
      setDoc({ ...doc, aceptado: true, zonas, partes: doc.partes.map((p) => (p.clave === doc.yo ? { ...p, trazos: { ...p.trazos, [zona.marca]: dibujo } } : p)) });
      if (!r.quedan) return;                           // ya están todas: abajo sale «Enviar documento»
      const i = zonas.findIndex((z) => z.id === id); const sigue = [...zonas.slice(i), ...zonas.slice(0, i)].find((z) => !z.firmada);
      if (sigue) setTimeout(() => irA(sigue.id), 350);
    } catch (e) {
      // Si la última firma llegó pero la respuesta se perdió, al repetir el servidor dice «ya has firmado».
      if (e.code === 'YA_FIRMADO') { setDibujar(null); setFin({}); } else if (['ENLACE_NO_VALIDO', 'CADUCADO'].includes(e.code)) setFallo(e); else setError(explicar(e));
    } finally { enCurso.current = false; setOcupado(false); }
  };
  const enviar = async () => {
    if (enCurso.current) return;
    enCurso.current = true; setOcupado(true); setError('');
    try { setFin(PRUEBA ? {} : await pedir('terminar', { clave })); window.scrollTo(0, 0); } catch (e) {
      if (e.code === 'YA_FIRMADO') setFin({}); else if (['ENLACE_NO_VALIDO', 'CADUCADO'].includes(e.code)) setFallo(e); else setError(explicar(e));
    } finally { enCurso.current = false; setOcupado(false); }
  };
  const tocar = (id) => { if (!acepta) setError(faltaAceptar); else if (hecha) firmar(id); else { setError(''); setDibujar(id); } };
  const rechazar = async () => {
    setOcupado(true); setError('');
    try { if (!PRUEBA) await pedir('rechazar', { clave, motivo: negar.trim() }); setFin({ rechazado: true }); } catch (e) { setError(explicar(e)); } finally { setOcupado(false); }
  };

  /** Texto de cada página con las firmas puestas y, en lo mío sin firmar, el botón «Firma aquí». */
  const paginas = useMemo(() => {
    if (!doc) return [];
    const boton = (marca) => { const z = doc.zonas.find((x) => x.marca === marca); return z && !z.firmada ? `<button type="button" data-zona="${z.id}">${escapar(t('firma_aqui', 'Firma aquí'))}</button>` : ''; };
    const de = (p, marca) => (p.imagen ? `<img src="${escapar(p.imagen)}" alt="${escapar(`${t('firma_de', 'Firma de')} ${p.nombre}`)}">` : p.trazos?.[marca] ? svg(p.trazos[marca]) : p.clave === doc.yo ? boton(marca) : '');
    return doc.paginas.map((html, i) => ({
      texto: enColumna(html).replace(RE_HUECO, (_, abre, k, marca, et) => { const p = doc.partes.find((x) => x.clave === k); return `${abre}${p ? de(p, marca) : ''}${p && et === 'span' ? `<small>${escapar(p.nombre)}</small>` : ''}</${et}>`; }),
      // La hoja que lleva abajo las firmas de todos no se firma en el lateral (services/firmas/paginas.js, sinLateral).
      lado: !doc.zonas.some((z) => z.marca === `PAGINA_${i + 1}`) && doc.partes.every((p) => [...html.matchAll(RE_HUECO)].some((m) => m[2] === p.clave)) ? '' : [...doc.partes].sort((a, b) => (a.clave === doc.yo) - (b.clave === doc.yo)).map((p) => { const f = de(p, `PAGINA_${i + 1}`); return f ? `<div class="f${p.clave === doc.yo ? ' yo' : ''}">${f}</div>` : ''; }).join(''),
    }));
  }, [doc, t]);

  const aviso = PRUEBA > 0 && <p role="note" className="select-text rounded-xl border-2 border-border p-2 text-sm font-black">{t('prueba', 'Vista de prueba: no se guarda ninguna firma ni se avisa a nadie.')}</p>;
  const dudas = doc?.contacto && <p>{t('dudas', '¿Tienes dudas sobre el documento? Escribe a')} <a className="break-all underline" href={`mailto:${doc.contacto}`}>{doc.contacto}</a></p>;
  if (PRUEBA && fin) return <Mensaje bien={!fin.rechazado} titulo={fin.rechazado ? t('rechazado', 'Has dicho que no quieres firmar') : t('hecho', '¡Documento firmado correctamente!')}>{aviso}<p>{fin.rechazado ? t('rechazado_2', 'Se lo hemos comunicado a quien te envió el documento. Ya puedes cerrar esta página.') : t('hecho_2', 'Cuando hayan firmado todos recibirás por email una copia del documento.')}</p>{!fin.rechazado && dudas}<Button size="lg" onClick={() => { setNegar(null); setEmpezado(false); setCasillas([false, false]); setListo(false); abrir(); }}>{t('otra_vez', 'Empezar otra vez')}</Button></Mensaje>;
  if (fin?.rechazado) return <Mensaje titulo={t('rechazado', 'Has dicho que no quieres firmar')}><p>{t('rechazado_2', 'Se lo hemos comunicado a quien te envió el documento. Ya puedes cerrar esta página.')}</p></Mensaje>;
  if (fin) return <Mensaje bien titulo={t('hecho', '¡Documento firmado correctamente!')}><p>{t('hecho_2', 'Cuando hayan firmado todos recibirás por email una copia del documento.')}{fin.email ? ` ${t('llegara', 'Llegará a')} ${fin.email}.` : ''}</p><p>{t('cerrar', 'Ya puedes cerrar esta página.')}</p>{dudas}</Mensaje>;
  if (fallo) return <Mensaje titulo={fallo.code === 'YA_FIRMADO' ? t('ya', 'Ya está firmado') : fallo.code === 'CADUCADO' ? t('caducado', 'El plazo ha terminado') : fallo.red ? t('sin_conexion', 'Sin conexión') : t('no_abre', 'No se puede abrir')}><p>{explicar(fallo)}</p>{!['YA_FIRMADO', 'CADUCADO', 'ENLACE_NO_VALIDO'].includes(fallo.code) && <Button size="lg" onClick={abrir}>{t('reintentar', 'Volver a probar')}</Button>}</Mensaje>;
  if (!doc) return <main className="grid min-h-dvh place-items-center bg-background p-5 text-on-background"><p role="status" className="text-xl font-bold">{t('abriendo', 'Abriendo el documento…')}</p></main>;

  const total = doc.zonas.length; const van = total - pendientes.length;
  // Quien ya ha firmado algo y vuelve, sigue donde estaba.
  if (!empezado && !van) return <Inicio doc={doc} caduca={caduca} aviso={aviso} onEmpezar={() => { setEmpezado(true); window.scrollTo(0, 0); }} />;
  return (
    <div className={`min-h-dvh bg-background text-on-background ${acepta ? 'pb-32' : 'pb-96'}`}>
      <style>{ESTILO}</style>
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-surface2 px-3 py-2 text-on-surface1">
        <p className="select-text text-base font-black" aria-live="polite">{t('firmas', 'Firmas')}: {van} {t('de', 'de')} {total}</p>
        <div className="flex gap-2">
          <Button variant="secondary" isIconOnly aria-label={t('letra_menor', 'Letra más pequeña')} disabled={letra <= 0.8} onClick={() => setLetra((l) => Math.max(0.8, +(l - 0.2).toFixed(1)))}><AArrowDown size={24} /></Button>
          <Button variant="secondary" isIconOnly aria-label={t('letra_mayor', 'Letra más grande')} disabled={letra >= 2.2} onClick={() => setLetra((l) => Math.min(2.2, +(l + 0.2).toFixed(1)))}><AArrowUp size={24} /></Button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-2 py-4">
        {aviso}
        {doc.firmantes?.length > 1 && <label className="block space-y-1 px-1 text-base font-bold"><span>{t('ver_como', 'Ver como')}</span><select className="input-base w-full px-3 py-2 text-base" value={quien} onChange={(e) => { setQuien(Number(e.target.value)); window.scrollTo(0, 0); }}>{doc.firmantes.map((f) => <option key={f.orden} value={f.orden}>{f.nombre}</option>)}</select></label>}
        <section className="space-y-2 px-1">
          <h1 className="select-text text-xl font-black">{doc.titulo}</h1>
          <p className="select-text text-base font-bold">{doc.nombre}: {t('lee', 'lee el documento y firma en el lateral de cada página y, en la última, al final del texto. La primera vez dibujas tu firma; después solo tienes que tocar «Firma aquí».')}</p>
          <p className="select-text text-base font-bold">{t('plazo', 'Puedes firmar hasta el')} {caduca}.</p>
        </section>
        <div ref={papel} className={`space-y-4 ${acepta ? '' : 'sin-aceptar'}`} style={{ '--letra': letra }} onClick={(e) => { const b = e.target.closest('button[data-zona]'); if (b && !ocupado) tocar(Number(b.dataset.zona)); }}>
          {paginas.map((p, i) => (
            <article key={i} className="scroll-mt-16" aria-label={`${t('pagina', 'Página')} ${i + 1}`}>
              <p className="mb-1 select-text px-1 text-sm font-bold">{t('pagina', 'Página')} {i + 1} {t('de', 'de')} {paginas.length}</p>
              <div className="leer-firmar">
                {p.lado && <div className="lado" dangerouslySetInnerHTML={{ __html: p.lado }} />}
                <div className="cuerpo select-text" dangerouslySetInnerHTML={{ __html: p.texto }} />
              </div>
            </article>
          ))}
        </div>
        <div className="px-1 pt-2"><Button variant="secondary" size="lg" disabled={ocupado} onClick={() => { setError(''); setNegar(''); }}>{t('no_quiero', 'No quiero firmar')}</Button></div>
      </main>
      <footer className="fixed inset-x-0 bottom-0 z-20 space-y-2 border-t border-border bg-surface2 p-3">
        {!dibujar && negar === null && <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>}
        {!doc.aceptado && !listo && (
          <div className="mx-auto max-w-3xl space-y-3 text-base font-bold">
            {[<>{t('acepto', 'Acepto la')} <button type="button" className="font-black underline underline-offset-4" onClick={() => setPolitica(true)}>{t('politica', 'política de privacidad')}</button></>,
              t('acepto_firma', 'Acepto que mi firma dibujada se guarde en el documento, con la fecha, la hora y el dispositivo, para demostrar que lo he firmado')].map((texto, i) => (
              <label key={i} className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-0.5 h-6 w-6 flex-none" checked={casillas[i]} onChange={(e) => { const v = e.target.checked; setError(''); setCasillas((c) => c.map((x, n) => (n === i ? v : x))); }} /><span>{texto}</span></label>
            ))}
          </div>
        )}
        {!pendientes.length ? <Button size="lg" className="w-full" loading={ocupado} disabled={ocupado} leftIcon={<Send size={20} />} onClick={enviar}>{t('enviar', 'Enviar documento')}</Button>
          : !doc.aceptado && !listo ? <Button size="lg" className="w-full" disabled={!acepta || ocupado} leftIcon={<PenLine size={20} />} onClick={() => { setListo(true); irA(pendientes[0].id); }}>{t('firmar', 'Firmar')}</Button>
            : <Button size="lg" className="w-full" disabled={ocupado} leftIcon={<ArrowDown size={20} />} onClick={() => irA(pendientes[0].id)}>{van ? t('siguiente', 'Ir a la siguiente firma') : t('primera', 'Ir a la primera firma')}</Button>}
      </footer>
      {dibujar && <Dibujar nombre={doc.nombre} ocupado={ocupado} error={error} onCerrar={() => { setDibujar(null); setError(''); }} onUsar={(l) => firmar(dibujar, l)} />}
      {politica && (
        <VentanaEmergente titulo={t('politica_titulo', 'Política de privacidad')} onCerrar={() => setPolitica(false)}>
          {/* HTML hecho por el servidor (services/firmas/privacidad.js) */}
          <div lang="es" className="politica select-text text-lg" dangerouslySetInnerHTML={{ __html: doc.privacidad }} />
          <Button size="lg" className="mt-5 w-full" onClick={() => setPolitica(false)}>{t('volver', 'Volver')}</Button>
        </VentanaEmergente>
      )}
      {negar !== null && (
        <VentanaEmergente titulo={t('no_quiero', 'No quiero firmar')} onCerrar={() => setNegar(null)}>
          <div className="space-y-4">
            <p className="select-text text-base font-bold">{t('no_seguro', 'Se avisará a quien te lo envió y nadie más podrá firmar este documento.')}</p>
            <label className="block space-y-1 text-base font-bold"><span>{t('motivo', 'Motivo (si quieres)')}</span><textarea rows={3} maxLength={500} className="input-base w-full px-3 py-2 text-base" value={negar} onChange={(e) => setNegar(e.target.value)} /></label>
            <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>
            <div className="flex flex-wrap justify-between gap-3"><Button variant="secondary" size="lg" disabled={ocupado} onClick={() => setNegar(null)}>{t('volver', 'Volver')}</Button><Button variant="danger" size="lg" loading={ocupado} disabled={ocupado} onClick={rechazar}>{t('confirmar_no', 'No firmo')}</Button></div>
          </div>
        </VentanaEmergente>
      )}
    </div>
  );
}
