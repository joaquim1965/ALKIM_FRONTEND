/**
 * PestanaInventario — inventario de la habitación, con fotos (19/12/2026, petición del usuario).
 *
 * Es la pestaña «Inventario» de Cartera ▸ Firmas. Sale en el documento como anexo, detrás del contrato, con las
 * firmas al final. Al guardar, lo escrito queda también en la ficha de la habitación y sale en el contrato siguiente
 * (BACKEND/services/firmas/inventario.js). Las fotos se reducen aquí, en el navegador, antes de enviarlas.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ImagePlus, Images, ListPlus, Plus, Trash2 } from 'lucide-react';
import Button from '../UI/Button';
import Toggle from '../UI/Toggle';
import { AvisoAtencion, AvisoError, Campo, CLASE_INPUT, MICRO } from '../UI/TemaPagina';
import { VentanaEmergente } from '../UI/ZonaArchivos';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { claveNueva, useClavesFila } from '../../hooks/useClavesFila';

const MAX_FOTOS = 30; const LADO = 1200;
const cambiarEn = (l, i, v) => l.map((x, n) => (n === i ? { ...x, ...v } : x));
const mover = (l, i, d) => { const a = [...l]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); return a; };

/** Foto → JPG de 1200 px como mucho: se ve bien en el papel y no pesa. */
async function reducir(fichero, t) {
  let mapa;
  try { mapa = await createImageBitmap(fichero, { imageOrientation: 'from-image' }); } catch { throw new Error(`${fichero.name || ''}: ${t('foto_formato', 'el navegador no puede leer esta foto. Tiene que ser JPG, PNG o WEBP. Si es HEIC del iPhone, súbela desde el propio iPhone.')}`.replace(/^: /, '')); }
  const escala = Math.min(1, LADO / Math.max(mapa.width, mapa.height)); const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(mapa.width * escala); lienzo.height = Math.round(mapa.height * escala);
  const c = lienzo.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, lienzo.width, lienzo.height); c.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
  for (const calidad of [0.8, 0.65, 0.5]) { const d = lienzo.toDataURL('image/jpeg', calidad); if (d.length < 600000 || calidad === 0.5) return d; }
  return '';
}

/** Fuera del orden del tabulador: con Tab se va de una casilla a la siguiente. */
const Accion = ({ icono, titulo, onClick, disabled = false }) => (
  <button type="button" tabIndex={-1} onClick={onClick} disabled={disabled} title={titulo} aria-label={titulo} className="inline-flex items-center rounded-md p-1 transition-all hover:bg-surface-hover hover:text-on-surface-hover disabled:cursor-not-allowed">{icono}</button>
);

/** Una lista: elemento y cantidad (o importe). Intro en una fila añade otra debajo. */
function Lista({ titulo, valor, filas, onFilas, bloqueado, t }) {
  const raiz = useRef(null); const [foco, setFoco] = useState(null);
  useEffect(() => { if (foco === null) return; raiz.current?.querySelectorAll('input[data-nombre]')[foco]?.focus(); setFoco(null); }, [foco]);
  const [claves, setClaves] = useClavesFila(filas.length);
  const anadir = (i) => { setClaves((k) => [...k.slice(0, i), claveNueva(), ...k.slice(i)]); onFilas([...filas.slice(0, i), { nombre: '', valor: '' }, ...filas.slice(i)]); setFoco(i); };
  const cambiarSitio = (i, d) => { setClaves((k) => mover(k, i, d)); onFilas(mover(filas, i, d)); };
  const quitar = (i) => { setClaves((k) => k.filter((_, n) => n !== i)); onFilas(filas.filter((_, n) => n !== i)); };
  return (
    <div ref={raiz} className="overflow-hidden rounded-xl border border-border">
      <table className="w-full border-collapse text-left text-sm">
        <thead><tr className="bg-table-header text-on-table-header">{!bloqueado && <th className={`w-px whitespace-nowrap px-2 py-2 ${MICRO}`}><span className="flex items-center justify-between gap-1">{t('acciones', 'Acciones')}<Accion icono={<ListPlus size={18} />} titulo={`${t('inv_anadir_a', 'Añadir a')} ${titulo}`} onClick={() => anadir(filas.length)} /></span></th>}<th className={`w-full px-2 py-2 ${MICRO}`}>{titulo}</th><th className={`px-2 py-2 ${MICRO}`}>{valor}</th></tr></thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={claves[i]} className={i % 2 ? 'bg-table-row-striped text-on-table-row-striped' : 'bg-table-row text-on-table-row'}>
              {!bloqueado && <td className="whitespace-nowrap py-1 pl-2 pr-1"><span className="flex items-center [&_button]:px-px">
                <Accion icono={<ArrowUp size={16} />} titulo={`${t('subir', 'Subir')} ${f.nombre}`} disabled={i === 0} onClick={() => cambiarSitio(i, -1)} />
                <Accion icono={<ArrowDown size={16} />} titulo={`${t('bajar', 'Bajar')} ${f.nombre}`} disabled={i === filas.length - 1} onClick={() => cambiarSitio(i, 1)} />
                <Accion icono={<Plus size={16} />} titulo={`${t('inv_debajo', 'Añadir debajo de')} ${f.nombre}`} onClick={() => anadir(i + 1)} />
                <Accion icono={<Trash2 size={16} />} titulo={`${t('quitar', 'Quitar')} ${f.nombre}`} onClick={() => quitar(i)} />
              </span></td>}
              <td className="px-2 py-1"><input data-nombre="" aria-label={`${titulo}, ${i + 1}`} disabled={bloqueado} maxLength={150} autoComplete="off" className="input-base w-full px-2 py-1.5 text-sm font-bold" value={f.nombre} onChange={(e) => onFilas(cambiarEn(filas, i, { nombre: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); anadir(i + 1); } }} /></td>
              <td className="px-2 py-1"><input aria-label={`${valor}: ${f.nombre}`} disabled={bloqueado} maxLength={60} autoComplete="off" className="input-base w-36 px-2 py-1.5 text-sm" value={f.valor} onChange={(e) => onFilas(cambiarEn(filas, i, { valor: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); anadir(i + 1); } }} /></td>
            </tr>
          ))}
          {filas.length === 0 && <tr className="bg-table-row text-on-table-row"><td colSpan={3} className="select-text px-3 py-2 font-bold">{t('inv_vacia', 'Sin elementos: esta tabla no sale en el documento.')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Elegir entre las fotos que ya están en la web, carpeta a carpeta. */
function VentanaFotos({ propiedadId, api, caben, onElegidas, onCerrar, t }) {
  const { t: tc } = useTmTr('CategoriaArchivo');
  const [archivos, setArchivos] = useState(null); const [carpeta, setCarpeta] = useState(''); const [urls, setUrls] = useState({});
  const [marcadas, setMarcadas] = useState([]); const [error, setError] = useState(''); const [hechas, setHechas] = useState(null);
  useEffect(() => {
    api(`/files/objeto/im_property/${propiedadId}`).then((d) => {
      const nombre = new Map((d.categorias || []).map((c) => [Number(c.id), tc(c.codigo, c.nombre)])); const codigo = new Map((d.categorias || []).map((c) => [Number(c.id), c.codigo]));
      const l = (d.archivos || []).filter((a) => /^(jpe?g|png|webp)$/i.test(a.extension || '')).map((a) => ({ id: a.id, nombre: a.nombre || a.nombre_original, categoria: Number(a.categoria_id), carpeta: nombre.get(Number(a.categoria_id)) || t('otras', 'Otras') }));
      setArchivos(l); setCarpeta(String((l.find((a) => codigo.get(a.categoria) === 'FOTOS_INVENTARIO') || l[0])?.categoria ?? ''));
    }).catch((e) => { setError(e.message); setArchivos([]); });
  }, [propiedadId]); // eslint-disable-line react-hooks/exhaustive-deps
  const carpetas = useMemo(() => [...new Map((archivos || []).map((a) => [a.categoria, a.carpeta])).entries()].sort((x, y) => x[1].localeCompare(y[1], 'es')), [archivos]);
  const vistas = useMemo(() => (archivos || []).filter((a) => String(a.categoria) === carpeta), [archivos, carpeta]);
  useEffect(() => {
    const ids = vistas.filter((a) => !urls[a.id]).map((a) => a.id); if (!ids.length) return;
    api('/files/urls', { method: 'POST', body: { ids } }).then((d) => setUrls((u) => ({ ...u, ...d }))).catch((e) => setError(e.message));
  }, [vistas]); // eslint-disable-line react-hooks/exhaustive-deps
  const poner = async () => {
    setError(''); setHechas(0); const listas = [];
    try {
      for (const id of marcadas) {
        const r = await apiFetch(`/files/${id}/contenido`, { headers: authHeaders() });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `Error ${r.status}`);
        listas.push(await reducir(await r.blob(), t)); setHechas(listas.length);
      }
      await onElegidas(listas); onCerrar();
    } catch (e) { setError(e.message); setHechas(null); }
  };
  return (
    <VentanaEmergente titulo={t('inv_fotos_web', 'Fotos de la web')} ancho="max-w-5xl" onCerrar={hechas !== null ? () => {} : onCerrar}>
      <div className="space-y-4">
        <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>
        {archivos === null && <p role="status" className="font-bold">{t('cargando', 'Cargando…')}</p>}
        {archivos?.length === 0 && !error && <p className="select-text font-bold">{t('inv_sin_fotos', 'Esta propiedad no tiene fotos JPG, PNG ni WEBP en la web. Puedes subirlas desde el ordenador o el móvil.')}</p>}
        {archivos?.length > 0 && <>
          <Campo etiqueta={t('carpeta', 'Carpeta')}><select className="input-base px-3 py-2 text-sm" value={carpeta} onChange={(e) => setCarpeta(e.target.value)}>{carpetas.map(([id, n]) => <option key={id} value={id}>{n} ({archivos.filter((a) => a.categoria === id).length})</option>)}</select></Campo>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {vistas.map((a) => { const puesta = marcadas.includes(a.id); return (
              <label key={a.id} className={`cursor-pointer space-y-1 rounded-xl border-2 p-2 ${puesta ? 'border-primary' : 'border-border'}`}>
                {urls[a.id] ? <img src={urls[a.id]} alt={a.nombre} loading="lazy" className="h-48 w-full object-contain" /> : <span className="block h-48" />}
                <span className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={puesta} disabled={hechas !== null || (!puesta && marcadas.length >= caben)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, a.id] : m.filter((x) => x !== a.id)))} /><span className="select-text break-all">{a.nombre}</span></span>
              </label>); })}
          </div>
          <div className="flex justify-end gap-3"><Button variant="secondary" disabled={hechas !== null} onClick={onCerrar}>{t('cancelar', 'Cancelar')}</Button><Button disabled={!marcadas.length || hechas !== null} onClick={poner}>{hechas !== null ? `${t('inv_preparando', 'Preparando')} ${hechas} / ${marcadas.length}` : `${t('anadir', 'Añadir')} ${marcadas.length || ''}`}</Button></div>
        </>}
      </div>
    </VentanaEmergente>
  );
}

/** @param {{valor: object|null, incluido: boolean, imagenes: Object<number,string>}} props  `imagenes`: las fotos ya traídas */
export default function PestanaInventario({ valor, incluido, donde, propiedadId, imagenes, onImagenes, onIncluir, onCambio, bloqueado, api }) {
  const { t } = useTmTr('Firmas');
  const [ventana, setVentana] = useState(false); const [error, setError] = useState(''); const [subiendo, setSubiendo] = useState(''); const fichero = useRef(null);
  const inv = valor; const fotos = inv?.fotos || []; const caben = MAX_FOTOS - fotos.length;
  const poner = (c) => onCambio((x) => ({ ...x, ...(typeof c === 'function' ? c(x) : c) }));
  /** Guarda las fotos en la web y las pone al final, sin repetir. */
  const guardarFotos = async (listas) => {
    for (const imagen of listas) {
      const { id } = await api('/firmas/inventario/fotos', { method: 'POST', body: { propiedad_id: Number(propiedadId), imagen } });
      onImagenes({ [id]: imagen }); poner((x) => (x.fotos.some((f) => f.id === id) ? {} : { fotos: [...x.fotos, { id, texto: '' }] }));
    }
  };
  const subir = async (ficheros) => {
    setError(''); const l = [...ficheros].slice(0, caben); const fallos = [];
    for (const [i, f] of l.entries()) { setSubiendo(`${i + 1} / ${l.length}`); try { await guardarFotos([await reducir(f, t)]); } catch (e) { fallos.push(e.message); } }
    setSubiendo(''); if (ficheros.length > l.length) fallos.push(`${t('inv_max', 'Como máximo, 30 fotos.')}`); setError(fallos.join(' '));
  };
  return (
    <div className="space-y-4">
      {!propiedadId ? <AvisoAtencion><span className="select-text">{t('inv_sin_propiedad', 'Elige antes la propiedad y el espacio en la pestaña General.')}</span></AvisoAtencion> : <>
        <Toggle checked={incluido} disabled={bloqueado} label={t('inv_incluir', 'Incluir el inventario en el documento')} onChange={onIncluir} />
        <p className="select-text text-sm font-bold">{donde}. {t('inv_ayuda', 'Al guardar el documento se guarda también para el próximo contrato de este espacio.')}</p>
      </>}
      <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>
      {propiedadId && incluido && inv && <>
        <Campo etiqueta={t('inv_titulo', 'Título (vacío, el de siempre: ANEXO I – INVENTARIO HABITACIÓN Nº…)')}><input className={CLASE_INPUT} disabled={bloqueado} maxLength={200} value={inv.titulo} onChange={(e) => poner({ titulo: e.target.value })} /></Campo>
        <Lista titulo={t('inv_elementos', 'Inventario')} valor={t('inv_cantidad', 'Cantidad')} filas={inv.elementos} onFilas={(elementos) => poner({ elementos })} bloqueado={bloqueado} t={t} />
        <Lista titulo={t('inv_menaje', 'Menaje')} valor={t('inv_cantidad', 'Cantidad')} filas={inv.menaje} onFilas={(menaje) => poner({ menaje })} bloqueado={bloqueado} t={t} />
        <Campo etiqueta={t('inv_comunes', 'Electrodomésticos comunes')}><input className={CLASE_INPUT} disabled={bloqueado} maxLength={500} value={inv.comunes} onChange={(e) => poner({ comunes: e.target.value })} /></Campo>
        <Lista titulo={t('inv_referencias', 'Referencia por daños')} valor={t('importe', 'Importe')} filas={inv.referencias} onFilas={(referencias) => poner({ referencias })} bloqueado={bloqueado} t={t} />
        <Campo etiqueta={t('inv_nota', 'Texto encima de las referencias')}><textarea className={`${CLASE_INPUT} h-20`} disabled={bloqueado} maxLength={500} value={inv.nota} onChange={(e) => poner({ nota: e.target.value })} /></Campo>
        <Campo etiqueta={t('inv_observaciones', 'Observaciones')}><textarea className={`${CLASE_INPUT} h-24`} disabled={bloqueado} maxLength={2000} value={inv.observaciones} onChange={(e) => poner({ observaciones: e.target.value })} /></Campo>
        <section className="space-y-3" aria-label={t('inv_fotos', 'Fotos')}>
          <div className="flex flex-wrap items-center gap-3">
            <h3 className={`select-text ${MICRO}`}>{t('inv_fotos', 'Fotos')} ({fotos.length})</h3>
            {!bloqueado && <>
              <Button size="sm" variant="secondary" leftIcon={<Images size={16} />} disabled={caben < 1 || Boolean(subiendo)} onClick={() => setVentana(true)}>{t('inv_de_la_web', 'Elegir de la web')}</Button>
              <Button size="sm" variant="secondary" leftIcon={<ImagePlus size={16} />} disabled={caben < 1 || Boolean(subiendo)} onClick={() => fichero.current.click()}>{subiendo ? `${t('inv_preparando', 'Preparando')} ${subiendo}` : t('inv_subir', 'Subir fotos')}</Button>
              <input ref={fichero} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) subir(l); }} />
            </>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {fotos.map((f, i) => (
              <div key={f.id} className="space-y-2 rounded-xl border border-border p-2">
                {imagenes[f.id] ? <img src={imagenes[f.id]} alt={f.texto || `${t('foto', 'Foto')} ${i + 1}`} className="h-44 w-full object-contain" /> : <span className="flex h-44 items-center justify-center text-sm font-bold">{t('cargando', 'Cargando…')}</span>}
                <input aria-label={`${t('inv_texto_foto', 'Texto de la foto')} ${i + 1}`} placeholder={t('inv_texto_foto_p', 'Texto debajo (opcional)')} disabled={bloqueado} maxLength={200} className="input-base w-full px-2 py-1.5 text-sm" value={f.texto} onChange={(e) => poner({ fotos: cambiarEn(fotos, i, { texto: e.target.value }) })} />
                {!bloqueado && <span className="flex justify-between">
                  <span><Accion icono={<ArrowLeft size={18} />} titulo={`${t('inv_antes', 'Poner antes')}: ${t('foto', 'Foto')} ${i + 1}`} disabled={i === 0} onClick={() => poner({ fotos: mover(fotos, i, -1) })} /><Accion icono={<ArrowRight size={18} />} titulo={`${t('inv_despues', 'Poner después')}: ${t('foto', 'Foto')} ${i + 1}`} disabled={i === fotos.length - 1} onClick={() => poner({ fotos: mover(fotos, i, 1) })} /></span>
                  <Accion icono={<Trash2 size={18} />} titulo={`${t('quitar', 'Quitar')}: ${t('foto', 'Foto')} ${i + 1}`} onClick={() => poner({ fotos: fotos.filter((_, n) => n !== i) })} />
                </span>}
              </div>
            ))}
          </div>
        </section>
      </>}
      {ventana && <VentanaFotos propiedadId={propiedadId} api={api} caben={caben} t={t} onElegidas={guardarFotos} onCerrar={() => setVentana(false)} />}
    </div>
  );
}
