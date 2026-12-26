/**
 * PestanasDatos — tabla de datos del documento, a la izquierda (19/12/2026, petición del usuario).
 *
 * Pestañas: General · Firma 1 · Firma 2… · Inventario («+» añade, la papelera quita). Cada una es una tabla de
 * dos columnas, Campo y Valor, compatible con Word y Excel: se copia allí y se pega aquí (casa por
 * el nombre del campo), y «Copiar tabla» la deja lista para pegar en Word. También vale pegar un
 * texto «Campo: valor».
 * Los campos salen de m_signature_field. En cada fila: asa para arrastrar el campo al texto (o clic para
 * ponerlo donde está el cursor), subir, bajar, cambiar el nombre, añadir uno debajo y quitar.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ClipboardCopy, ClipboardPaste, GripVertical, ListPlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import Button from '../UI/Button';
import Tooltip from '../UI/Tooltip';
import { AvisoOk, AvisoAtencion, BotonFila, Campo, CLASE_INPUT, MICRO } from '../UI/TemaPagina';
import { VentanaEmergente } from '../UI/ZonaArchivos';
import { useTmTr } from '../../contexts/TmTrContext';
import { apiFetch, authHeaders } from '../../services/api';
import { importeATexto, textoAImporte } from '../../utils/format';

export const clave = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const DOCUMENTOS = [['DNI', 'DNI'], ['NIE', 'NIE'], ['PASAPORTE', 'Pasaporte'], ['CIF', 'CIF'], ['OTRO', 'Otro']];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const pad = (n) => String(n).padStart(2, '0');

/** Valor pegado → como lo guarda la web. */
function convertir(v, tipo) {
  const x = String(v || '').replace(/\u00a0/g, ' ').trim();
  if (tipo === 'fecha') {
    const iso = x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (iso) return `${iso[1]}-${pad(iso[2])}-${pad(iso[3])}`;
    const n = x.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); if (n) return `${n[3]}-${pad(n[2])}-${pad(n[1])}`;
    const l = x.toLowerCase().replace('setiembre', 'septiembre').match(/^(\d{1,2})\s*(?:de\s+)?(\p{L}+)\s*(?:del?\s+)?(\d{4})$/u); if (l && MESES.includes(l[2])) return `${l[3]}-${pad(MESES.indexOf(l[2]) + 1)}-${pad(l[1])}`;
    return null;
  }
  if (tipo === 'importe') { const n = textoAImporte(x.replace(/euros?/i, '')); return n == null ? null : String(n); }
  if (tipo === 'dia') { const n = x.match(/\d{1,2}/); return n && Number(n[0]) >= 1 && Number(n[0]) <= 28 ? n[0] : null; }
  if (tipo === 'documento') { const d = DOCUMENTOS.find(([a, b]) => clave(a) === clave(x) || clave(b) === clave(x)); return d ? d[0] : null; }
  if (tipo === 'tratamiento') return /^(d[ªa]\.?|do[ñn]a|sra\.?)$/i.test(x) ? 'Doña' : /^(d\.?|don|sr\.?)$/i.test(x) ? 'Don' : null;
  return x.slice(0, 500);
}
/** Tabla o texto pegado → [[campo, valor], …]. */
export function leerTabla(html, texto) {
  if (html && /<t[rd][\s>]/i.test(html)) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const filas = [...doc.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim())).filter((f) => f.length >= 2 && f[0]);
    if (filas.length) return filas.map((f) => [f[0].replace(/:$/, ''), f[1]]);
  }
  return String(texto || '').split(/\r?\n/).map((l) => { const i = l.includes('\t') ? l.indexOf('\t') : l.indexOf(':'); return i > 0 ? [l.slice(0, i).replace(/:$/, '').trim(), l.slice(i + 1).trim()] : null; }).filter(Boolean);
}

/** «3.200», y «3.200,50» solo si hay céntimos (petición del usuario). */
const enCorto = (v) => importeATexto(v).replace(/,00$/, '');
const existe = (iso) => { const f = new Date(`${iso}T00:00:00Z`); return !Number.isNaN(f.getTime()) && f.toISOString().slice(0, 10) === iso; };
const enLetra = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${Number(m[3])} de ${MESES[m[2] - 1]} de ${m[1]}` : iso || ''; };
/**
 * Fecha escrita como texto (petición del usuario): «1 de febrero de 2023», «1/2/2023»… Al salir se entiende y se
 * enseña en letra. En las fijas (inicio y fin) hace falta entenderla, porque con ellas se crea el contrato.
 */
function ValorFecha({ campo, valor, onValor, t, ...comun }) {
  const [borrador, setBorrador] = useState(null); const [mal, setMal] = useState(false);
  useEffect(() => { if (valor) { setMal(false); setBorrador(null); } }, [valor]);
  const fijar = () => {
    if (borrador === null) return;
    const x = borrador.trim(); const iso = convertir(x, 'fecha');
    if (x && (!iso || !existe(iso))) { if (campo.fijo) { setMal(true); onValor(''); return; } onValor(x.slice(0, 500)); } else onValor(iso || '');
    setMal(false); setBorrador(null);
  };
  return (
    <>
      <input {...comun} aria-invalid={mal} placeholder={t('fecha_ejemplo', '1 de febrero de 2023')} value={borrador ?? enLetra(valor)} onChange={(e) => setBorrador(e.target.value)} onBlur={fijar} onKeyDown={(e) => { if (e.key === 'Enter') fijar(); }} />
      {mal && <span role="alert" className="mt-1 block select-text font-bold">⚠ {t('fecha_mal', 'No entiendo esta fecha. Escríbela así: 1 de febrero de 2023, o 1/2/2023.')}</span>}
    </>
  );
}

function Valor({ t, campo, valor, onValor, disabled, id }) {
  const [borrador, setBorrador] = useState(null);
  const base = 'input-base w-full px-2 py-1.5 text-sm';
  const comun = { id, disabled, className: base };
  if (campo.tipo === 'fecha') return <ValorFecha {...comun} campo={campo} valor={valor} onValor={onValor} t={t} />;
  if (campo.tipo === 'documento') return <select {...comun} className="input-base px-2 py-1.5 text-sm" value={valor || ''} onChange={(e) => onValor(e.target.value)}><option value="">—</option>{DOCUMENTOS.map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select>;
  if (campo.tipo === 'tratamiento') return <select {...comun} className="input-base px-2 py-1.5 text-sm" value={valor || ''} onChange={(e) => onValor(e.target.value)}><option value="">—</option><option>Don</option><option>Doña</option></select>;
  // En el campo, siempre con decimales («1.374,00»): «1.374» se leería como 1,374 (el punto que se escribe es la coma).
  // enCorto («3.200») solo para el texto del documento. data-sin-formato: este campo se formatea solo (26/12/2026).
  if (campo.tipo === 'importe') return <input {...comun} inputMode="decimal" data-sin-formato style={{ maxWidth: 'calc(10ch + 1.2rem)' }} value={borrador ?? importeATexto(valor)} onChange={(e) => setBorrador(e.target.value)} onBlur={() => { if (borrador !== null) { const n = textoAImporte(borrador); onValor(n == null ? '' : String(n)); setBorrador(null); } }} />;
  if (campo.tipo === 'dia') return <input {...comun} type="number" min="1" max="28" style={{ width: 'calc(2ch + 2.5rem)' }} value={valor || ''} onChange={(e) => onValor(e.target.value)} />;
  return <input {...comun} type={campo.tipo === 'email' ? 'email' : 'text'} autoComplete="off" value={valor || ''} onChange={(e) => onValor(e.target.value)} />;
}

/** Busca en Contactos y rellena la pestaña. */
function Contacto({ onElegir, t }) {
  const [q, setQ] = useState(''); const [lista, setLista] = useState([]);
  useEffect(() => {
    if (q.trim().length < 3) { setLista([]); return undefined; }
    const c = setTimeout(async () => {
      const r = await apiFetch(`/terceros?buscar=${encodeURIComponent(q.trim())}`, { headers: authHeaders() }).catch(() => null);
      const b = r?.ok ? await r.json() : null; const d = b?.data?.terceros || b?.data || [];
      setLista(Array.isArray(d) ? d.slice(0, 8) : []);
    }, 350);
    return () => clearTimeout(c);
  }, [q]);
  return (
    <div className="space-y-1">
      <label className="flex items-center gap-2 text-on-surface2"><Search size={16} aria-hidden="true" />
        <input className="input-base w-full px-2 py-1.5 text-sm" placeholder={t('buscar_contacto', 'Buscar en Contactos')} aria-label={t('buscar_contacto', 'Buscar en Contactos')} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {lista.map((c) => <Button key={c.id} size="sm" variant="outline" className="w-full" onClick={() => { onElegir(c); setQ(''); }}>{[c.nombre, c.apellidos].filter(Boolean).join(' ') || c.razon_social}{c.documento ? ` · ${c.documento}` : ''}</Button>)}
    </div>
  );
}

/** Tipo propio del arrastre: el editor solo recoge esto, no cualquier texto que se suelte. */
export const ARRASTRE = 'application/x-alkim-campo';
/**
 * Mientras se arrastra un campo, solo se puede soltar en el texto de la plantilla. Si no, al soltarlo sobre una
 * casilla el navegador escribía «Campo» dentro de su valor, y en el documento salían el valor y el nombre juntos.
 */
function soloAlTexto(origen) {
  const parar = (e) => { if (e.target.closest?.('.papel-firma[contenteditable="true"]')) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'none'; };
  const fin = () => { document.removeEventListener('dragover', parar, true); document.removeEventListener('drop', parar, true); origen.removeEventListener('dragend', fin); };
  document.addEventListener('dragover', parar, true); document.addEventListener('drop', parar, true); origen.addEventListener('dragend', fin);
}

/** Botón de una fila, fuera del orden del tabulador: con Tab se va de un valor al siguiente (petición del usuario). */
const Accion = ({ icono, titulo, onClick, disabled = false }) => (
  <button type="button" tabIndex={-1} onClick={onClick} disabled={disabled} title={titulo} aria-label={titulo} className="inline-flex items-center rounded-md p-1 transition-all hover:bg-surface-hover hover:text-on-surface-hover disabled:cursor-not-allowed">{icono}</button>
);

/** Cambiar el nombre del campo en la propia fila: Intro guarda, Escape deja el que había. */
function NombreCampo({ campo, onGuardar, onCerrar, t }) {
  const [v, setV] = useState(campo.nombre); const [ocupado, setOcupado] = useState(false);
  const guardar = async () => { const n = v.trim(); if (!n || n === campo.nombre) { onCerrar(); return; } setOcupado(true); if (await onGuardar(campo, n)) onCerrar(); else setOcupado(false); };
  return (
    <span className="flex items-center gap-1">
      <input autoFocus maxLength={60} disabled={ocupado} aria-label={`${t('renombrar', 'Renombrar')} ${campo.nombre}`} className="input-base w-full min-w-0 px-2 py-1.5 text-sm" value={v}
        onFocus={(e) => e.target.select()} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardar(); } if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } }} />
      <BotonFila icono={<Check size={18} />} titulo={t('guardar', 'Guardar')} disabled={ocupado} onClick={guardar} /><BotonFila icono={<X size={18} />} titulo={t('cancelar', 'Cancelar')} disabled={ocupado} onClick={onCerrar} />
    </span>
  );
}

/** Campo nuevo: nombre, tipo y si se queda en la lista. */
export function VentanaCampo({ grupo, conDocumento, onAnadir, onCerrar }) {
  const { t } = useTmTr('Firmas');
  const [f, setF] = useState({ nombre: '', tipo: 'TEXTO', valor_defecto: '', siempre: !conDocumento });
  const [error, setError] = useState(''); const [ocupado, setOcupado] = useState(false);
  const anadir = async (e) => {
    e.preventDefault(); setOcupado(true); setError('');
    try { await onAnadir({ nombre: f.nombre.trim(), grupo, tipo: f.tipo, valor_defecto: f.siempre ? f.valor_defecto.trim() || null : null, siempre: f.siempre }); onCerrar(); } catch (x) { setError(x.message); setOcupado(false); }
  };
  return (
    <VentanaEmergente titulo={t('anadir_campo', 'Añadir campo')} onCerrar={onCerrar}>
      <form className="space-y-4" onSubmit={anadir}>
        {error && <AvisoAtencion>{error ? <span className="select-text">{error}</span> : null}</AvisoAtencion>}
        <div className="flex flex-wrap gap-3">
          <Campo etiqueta={t('nombre', 'Nombre')} ancho="min-w-56 flex-1"><input autoFocus required maxLength={60} className={CLASE_INPUT} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Campo>
          <Campo etiqueta={t('tipo', 'Tipo')}><select className="input-base px-3 py-2 text-sm" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="TEXTO">{t('texto', 'Texto')}</option><option value="FECHA">{t('fecha', 'Fecha')}</option><option value="IMPORTE">{t('importe', 'Importe')}</option><option value="EMAIL">Email</option></select></Campo>
        </div>
        {conDocumento && (
          <fieldset className="space-y-2 text-sm font-bold">
            <label className="flex items-center gap-2"><input type="radio" name="cuando" checked={!f.siempre} onChange={() => setF({ ...f, siempre: false })} />{t('solo_este', 'Solo en este contrato')}</label>
            <label className="flex items-center gap-2"><input type="radio" name="cuando" checked={f.siempre} onChange={() => setF({ ...f, siempre: true })} />{t('siempre', 'Siempre: se añade a la lista')}</label>
          </fieldset>
        )}
        {f.siempre && f.tipo === 'TEXTO' && <Campo etiqueta={t('valor_inicial', 'Valor inicial (opcional)')}><input className={CLASE_INPUT} maxLength={500} value={f.valor_defecto} onChange={(e) => setF({ ...f, valor_defecto: e.target.value })} /></Campo>}
        <p className="select-text text-sm font-bold">{t('campo_en_texto', 'Para que salga en el contrato, arrástralo al texto de la pestaña Plantilla.')}</p>
        <div className="flex justify-end gap-3"><Button variant="secondary" onClick={onCerrar}>{t('cancelar', 'Cancelar')}</Button><Button type="submit" disabled={ocupado || !f.nombre.trim()}>{t('anadir', 'Añadir')}</Button></div>
      </form>
    </VentanaEmergente>
  );
}

export default function PestanasDatos({ campos, datos, onDatos, bloqueado = false, cabeceraGeneral, inventario, onAnadirCampo, onQuitarCampo, onRenombrarCampo, onMoverCampo, onInsertar, onArrastrar }) {
  const { t } = useTmTr('Firmas');
  const [pestana, setPestana] = useState(0);        // 0 = General, n = Firma n, -1 = Inventario
  const [aviso, setAviso] = useState(null);
  const [pegar, setPegar] = useState(null);
  const [campoEn, setCampoEn] = useState(null);      // { grupo, tras }: campo que se está añadiendo
  const [renombrando, setRenombrando] = useState(null);   // id del campo
  const raiz = useRef(null);
  const personas = datos.personas;
  const actual = Math.min(pestana, personas.length);
  useEffect(() => { setAviso(null); setRenombrando(null); }, [actual]);

  const secciones = actual < 0 ? [] : actual === 0
    ? [{ titulo: null, parte: 'general', grupo: 'GENERAL', lista: campos.contrato }, { titulo: t('arrendador', 'Arrendador'), parte: 'arrendador', grupo: 'ARRENDADOR', prefijo: 'arrendador ', lista: campos.arrendador }]
    : [{ titulo: null, parte: 'persona', grupo: 'FIRMA', lista: campos.persona }];
  const leer = (parte, k) => (parte === 'persona' ? personas[actual - 1]?.[k] : datos[parte]?.[k]);
  const conCambios = (d, parte, cambios) => (parte === 'persona'
    ? { ...d, personas: d.personas.map((p, i) => (i === actual - 1 ? { ...p, ...cambios } : p)) } : { ...d, [parte]: { ...d[parte], ...cambios } });
  const cambiar = (parte, cambios) => onDatos((d) => conCambios(d, parte, cambios));

  const aplicar = (filas) => {
    const porParte = {}; const sobran = []; let n = 0;
    for (const [nombre, valor] of filas) {
      const k = clave(nombre);
      const s = secciones.find((x) => x.lista.some((c) => c.texto === k || (x.prefijo && `${x.prefijo}${c.texto}` === k)) && !(x.prefijo && secciones[0].lista.some((c) => c.texto === k)));
      const c = s?.lista.find((x) => x.texto === k || `${s.prefijo || ''}${x.texto}` === k);
      if (!c) { if (k && !['campo', 'campos'].includes(k)) sobran.push(nombre); continue; }
      const v = convertir(valor, c.tipo);
      if (v === null) { if (String(valor).trim()) sobran.push(`${nombre} («${valor}»)`); continue; }
      porParte[s.parte] = { ...porParte[s.parte], [c.clave]: v }; n += 1;
    }
    if (!n) { setAviso({ mal: true, texto: t('nada_pegado', 'No he encontrado ningún campo de esta pestaña en lo que has pegado.') }); return false; }
    onDatos((d) => Object.entries(porParte).reduce((x, [parte, cambios]) => conCambios(x, parte, cambios), d));
    setAviso({ mal: sobran.length > 0, texto: `${n} ${t('rellenados', 'campos rellenados.')}${sobran.length ? ` ${t('sin_usar', 'Sin usar')}: ${sobran.slice(0, 8).join(', ')}.` : ''}` });
    return true;
  };
  const alPegar = (e) => {
    if (bloqueado) return;
    const filas = leerTabla(e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain'));
    const conocidas = filas.filter(([n]) => secciones.some((s) => s.lista.some((c) => c.texto === clave(n) || `${s.prefijo || ''}${c.texto}` === clave(n))));
    if (!conocidas.length || (filas.length < 2 && !/<t[rd]/i.test(e.clipboardData.getData('text/html')))) return;   // un valor suelto: se pega normal
    e.preventDefault(); aplicar(filas);
  };
  const filasCopia = () => secciones.flatMap((s) => s.lista.map((c) => {
    const v = leer(s.parte, c.clave) || '';
    return [s.prefijo ? `Arrendador ${c.nombre}` : c.nombre, c.tipo === 'fecha' ? enLetra(v) : c.tipo === 'importe' ? enCorto(v) : v];
  }));
  const copiar = async () => {
    const f = filasCopia(); const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const html = `<table border="1" style="border-collapse:collapse"><tr><th>Campo</th><th>Valor</th></tr>${f.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>`;
    const texto = ['Campo\tValor', ...f.map((x) => x.join('\t'))].join('\n');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
      setAviso({ texto: t('tabla_copiada', 'Tabla copiada. Ya puedes pegarla en Word o Excel.') });
    } catch { setAviso({ mal: true, texto: t('no_copiada', 'El navegador no ha dejado copiar. Selecciona la tabla y usa Ctrl + C.') }); }
  };

  const anadir = () => { onDatos((d) => ({ ...d, personas: [...d.personas, { rol: d.personas.filter((p) => p.rol !== 'AVALISTA').length >= 4 ? 'AVALISTA' : 'INQUILINO' }] })); setPestana(personas.length + 1); };
  const quitar = () => {
    const p = personas[actual - 1];
    const lleno = Object.entries(p).some(([k, v]) => k !== 'rol' && String(v || '').trim());
    if (lleno && !window.confirm(`${t('quitar_firma', '¿Quitar la pestaña')} ${t('firma', 'Firma')} ${actual}${p.nombre ? ` (${p.nombre})` : ''}? ${t('quitar_firma_2', 'Se borran sus datos.')}`)) return;
    onDatos((d) => ({ ...d, personas: d.personas.filter((_, i) => i !== actual - 1) })); setPestana(Math.max(0, actual - 1));
  };
  const contacto = (c) => {
    const ap = String(c.apellidos || '').trim().split(/\s+/);
    const v = { nombre: c.nombre || '', apellido1: ap.length > 2 ? ap.slice(0, -1).join(' ') : ap[0] || '', apellido2: ap.length > 1 ? ap[ap.length - 1] : '', documento: c.tipo_documento === 'NIF' ? 'DNI' : c.tipo_documento || '', numero: c.documento || '', email: c.email || '', telefono: c.telefono || '' };
    const nacido = String(c.fecha_nacimiento || '').slice(0, 10);
    Object.assign(v, { domicilio: c.domicilio || '', 'fecha de nacimiento': /^\d{4}-\d{2}-\d{2}$/.test(nacido) ? nacido : '' });
    // Por el origen del campo («contacto.email»): funciona aunque se renombre.
    cambiar('persona', Object.fromEntries(campos.persona.filter((x) => x.origen?.startsWith('contacto.')).map((x) => [x.clave, v[x.origen.slice(9)]]).filter(([, x]) => x)));
  };

  return (
    <div ref={raiz} onPaste={alPegar}>
      <div className="flex items-end gap-1">
        <div role="tablist" aria-label={t('datos', 'Datos del documento')} className="tab-bar flex-1">
          {[t('general', 'General'), ...personas.map((p, i) => `${t('firma', 'Firma')} ${i + 1}`)].map((x, i) => (
            <button key={x} type="button" role="tab" aria-selected={actual === i} className={`tab-base ${actual === i ? 'tab-active' : ''}`} onClick={() => setPestana(i)}>
              {i === 0 ? t('general', 'General') : `${x}${personas[i - 1].rol === 'AVALISTA' ? ` · ${t('avalista', 'Avalista')}` : ''}`}
            </button>
          ))}
          <button type="button" role="tab" aria-selected={actual === -1} className={`tab-base ${actual === -1 ? 'tab-active' : ''}`} onClick={() => setPestana(-1)}>{t('inventario', 'Inventario')}</button>
          <Tooltip texto={t('anadir_firma', 'Añadir firma')}><button type="button" aria-label={t('anadir_firma', 'Añadir firma')} className="tab-base" disabled={bloqueado || personas.length >= 6} onClick={anadir}><Plus size={18} /></button></Tooltip>
        </div>
      </div>
      <div role="tabpanel" className="tab-content space-y-3 p-3">
        {actual === -1 ? inventario : actual === 0 ? cabeceraGeneral : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-sm font-bold">{t('firma_como', 'Firma como')}
                <select className="input-base px-2 py-1.5" disabled={bloqueado} value={personas[actual - 1].rol || 'INQUILINO'} onChange={(e) => cambiar('persona', { rol: e.target.value })}>
                  <option value="INQUILINO">{t('inquilino', 'Inquilino')}</option><option value="AVALISTA">{t('avalista', 'Avalista')}</option>
                </select>
              </label>
              <Button size="sm" variant="danger" leftIcon={<Trash2 size={16} />} disabled={bloqueado || personas.length < 2} onClick={quitar}>{t('quitar', 'Quitar')} Firma {actual}</Button>
            </div>
            {!bloqueado && <Contacto onElegir={contacto} t={t} />}
          </div>
        )}
        {secciones.map((s) => (
          <div key={s.parte} className="overflow-hidden rounded-xl border border-border">
            <table className="w-full border-collapse text-left text-sm">
              <thead><tr className="bg-table-header text-on-table-header">{!bloqueado && <th className={`w-px whitespace-nowrap px-2 py-2 ${MICRO}`}><span className="flex items-center justify-between gap-1">{t('acciones', 'Acciones')}<Accion icono={<ListPlus size={18} />} titulo={t('anadir_campo', 'Añadir campo')} onClick={() => setCampoEn({ grupo: s.grupo })} /></span></th>}<th className={`px-2 py-2 ${MICRO}`}>{s.titulo || t('campo', 'Campo')}</th><th className={`w-full px-3 py-2 ${MICRO}`}>{t('valor', 'Valor')}</th></tr></thead>
              <tbody>
                {s.lista.map((c, i) => {
                  const id = `firma-${s.parte}-${actual}-${c.clave.replace(/ /g, '-')}`;
                  return (
                    <tr key={c.clave} className={i % 2 ? 'bg-table-row-striped text-on-table-row-striped' : 'bg-table-row text-on-table-row'}>
                      {!bloqueado && <td className="whitespace-nowrap py-1.5 pl-2 pr-1"><span className="flex items-center [&_button]:px-px [&_button]:py-1">
                        <button type="button" tabIndex={-1} draggable title={t('arrastrar', 'Arrástralo al documento, o pulsa para ponerlo donde está el cursor')} aria-label={`${t('insertar_en_texto', 'Insertar en el documento')}: ${c.nombre}`}
                          className="cursor-grab rounded-md p-1 hover:bg-surface-hover hover:text-on-surface-hover active:cursor-grabbing" onMouseDown={(e) => e.stopPropagation()}
                          onDragStart={(e) => { const x = `[[${s.prefijo ? 'Arrendador ' : ''}${c.nombre}]]`; e.dataTransfer.setData(ARRASTRE, x); e.dataTransfer.setData('text/plain', x.replace('[[', '«').replace(']]', '»')); e.dataTransfer.effectAllowed = 'copy'; soloAlTexto(e.currentTarget); onArrastrar?.(); }}
                          onClick={() => onInsertar(`[[${s.prefijo ? 'Arrendador ' : ''}${c.nombre}]]`)}><GripVertical size={18} /></button>
                        <Accion icono={<ArrowUp size={16} />} titulo={`${t('subir', 'Subir')} ${c.nombre}`} disabled={i === 0} onClick={() => onMoverCampo(c, -1)} />
                        <Accion icono={<ArrowDown size={16} />} titulo={`${t('bajar', 'Bajar')} ${c.nombre}`} disabled={i === s.lista.length - 1} onClick={() => onMoverCampo(c, 1)} />
                        <Accion icono={<Pencil size={16} />} titulo={`${t('renombrar', 'Renombrar')} ${c.nombre}`} onClick={() => setRenombrando(c.id)} />
                        <Accion icono={<Plus size={16} />} titulo={`${t('anadir_debajo', 'Añadir un campo debajo de')} ${c.nombre}`} onClick={() => setCampoEn({ grupo: s.grupo, tras: c.id })} />
                        {!c.fijo && <Accion icono={<Trash2 size={16} />} titulo={`${t('quitar_campo', 'Quitar el campo')} ${c.nombre}`} onClick={() => onQuitarCampo(c)} />}
                      </span></td>}
                      <td className="min-w-28 select-text px-2 py-1.5 font-bold" colSpan={renombrando === c.id ? 2 : 1}>{renombrando === c.id ? <NombreCampo campo={c} t={t} onGuardar={onRenombrarCampo} onCerrar={() => setRenombrando(null)} /> : <label htmlFor={id}>{c.nombre}</label>}</td>
                      {renombrando !== c.id && <td className="px-2 py-1.5"><Valor t={t} key={`${actual}-${c.id}`} id={id} campo={c} valor={leer(s.parte, c.clave)} disabled={bloqueado} onValor={(v) => cambiar(s.parte, { [c.clave]: v })} /></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        {aviso && (aviso.mal ? <AvisoAtencion><span className="select-text">{aviso.texto}</span></AvisoAtencion> : <AvisoOk><span className="select-text">{aviso.texto}</span></AvisoOk>)}
        {actual >= 0 && <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" leftIcon={<ClipboardPaste size={16} />} disabled={bloqueado} onClick={() => setPegar('')}>{t('pegar_tabla', 'Pegar tabla')}</Button>
          <Button size="sm" variant="secondary" leftIcon={<ClipboardCopy size={16} />} onClick={copiar}>{t('copiar_tabla', 'Copiar tabla')}</Button>
        </div>}
      </div>
      {campoEn && <VentanaCampo grupo={campoEn.grupo} conDocumento onAnadir={(c) => onAnadirCampo({ ...c, tras: campoEn.tras || null })} onCerrar={() => setCampoEn(null)} />}
      {pegar !== null && (
        <VentanaEmergente titulo={t('pegar_tabla', 'Pegar tabla')} onCerrar={() => setPegar(null)}>
          <div className="space-y-4">
            <p className="select-text text-sm font-bold">{t('pegar_ayuda', 'Copia la tabla en Word o Excel (primera columna, el campo; segunda, el valor) y pégala aquí con Ctrl + V. También vale un texto como «Nombre: Juan», una línea por campo.')}</p>
            <textarea autoFocus className="input-base h-56 w-full p-3 text-sm" aria-label={t('pegar_tabla', 'Pegar tabla')} value={pegar} onChange={(e) => setPegar(e.target.value)}
              onPaste={(e) => { const f = leerTabla(e.clipboardData.getData('text/html'), ''); if (f.length) { e.preventDefault(); e.stopPropagation(); setPegar(f.map((x) => x.join('\t')).join('\n')); } else e.stopPropagation(); }} />
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setPegar(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button disabled={!pegar.trim()} onClick={() => { aplicar(leerTabla('', pegar)); setPegar(null); }}>{t('rellenar', 'Rellenar')}</Button>
            </div>
          </div>
        </VentanaEmergente>
      )}
    </div>
  );
}
