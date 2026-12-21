/**
 * ExploradorArchivosPage — Sistema → Explorador de archivos (fase 0c, 30/09/2026).
 *
 * Plan core inmobiliaria §8.5. Sustituye a «Documentación → Archivos».
 *
 *   Por tipos      (03/12/2026) subir y ver documentos en tres apartados: Globales (de
 *                  ninguna entidad ni propiedad), Entidades y Propiedades (eligiendo cuál).
 *                  Es la pestaña con la que se abre la página.
 *   Catálogo       s_files con filtros (entidad, tipo, ejercicio, texto, caducan)
 *   Carpetas       R2 tal cual, con lo que está indexado (solo sysadmin/superadmin)
 *   Mantenimiento  recuentos, espacio por tabla y papelera (restaurar, borrar a los 30 días)
 *   Plantillas     (08/10/2026) los tipos de documento («etiquetas») de cada apartado,
 *                  con sus subtipos; de momento «Propiedades». Es el mismo editor que
 *                  el lápiz de la pestaña Documentos de cada ficha (TiposDocumento).
 *
 * API: GET /files · GET /files/r2 · GET /files/r2/enlace · GET /files/mantenimiento ·
 *      GET /files/:id/descarga · POST /files/:id/restaurar · DELETE /files/:id/definitivo
 * Textos: s_dictionary, contexto «Explorador» y «CategoriaArchivo» (4 idiomas).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useParamUrl } from '../../hooks/useParamUrl';
import { FolderTree, Folder, FileText, Download, RotateCcw, Trash2, Search, ArrowUp, Lock } from 'lucide-react';
import Button from '../../components/UI/Button';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { useStore } from '../../hooks/useStore';
import { formatTamano } from '../../utils/format';
import {
  CabeceraPagina, Panel, Campo, AvisoError, Ayuda, SinDato, CLASE_INPUT, TablaTema, claseFila, TD, FilaVacia, BotonFila, MICRO, VentanaModal,
} from '../../components/UI/TemaPagina';
import CampoFecha from '../../components/UI/CampoFecha';
import SelectLista from '../../components/UI/SelectLista';
import { ordenArbol } from '../../components/Documentos/ordenTipos';
import TiposDocumento from '../../components/Documentos/TiposDocumento';
import DocumentosObjeto from '../../components/Documentos/DocumentosObjeto';

const PESTANAS = ['tipos', 'catalogo', 'carpetas', 'mantenimiento', 'plantillas'];
// Por tipos (03/12/2026): los tres apartados donde se suben documentos.
const APARTADOS = ['globales', 'entidades', 'propiedades'];
// Plantillas: un apartado por tabla que tiene documentos (de momento, propiedades).
// Entidades primero y, en las dos, sin la columna «Obligatorio» (09/10/2026): son
// plantillas para elegir los tipos que se deseen.
// Globales (03/12/2026): plantilla propia de los documentos que no son de nadie (objeto «global»).
const PLANTILLAS = [{ clave: 'globales', tabla: 'global', sinObligatorio: true }, { clave: 'entidades', tabla: 'm_company', sinObligatorio: true }, { clave: 'propiedades', tabla: 'im_property', sinObligatorio: true }];
const fecha = (v) => (v ? String(v).slice(0, 10) : '');
/** Fecha y hora locales «dd/mm/aaaa hh:mm» (el servidor la manda en UTC). */
const fechaHoraLocal = (v) => {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
const tamano = formatTamano;

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: authHeaders() });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0]?.message || b.message || `Error ${r.status}`);
  return b;
}

export default function ExploradorArchivosPage() {
  const { t } = useTmTr('Explorador');
  const { t: tc } = useTmTr('CategoriaArchivo');
  const { t: td } = useTmTr('Documentos');
  const { user } = useStore();
  const [plantilla, setPlantilla] = useState(PLANTILLAS[0].clave);
  const adminSistema = Number(user?.rol) >= 3;     // Carpetas de R2 y borrado definitivo
  const [pestana, setPestana] = useParamUrl('tab', 'tipos', PESTANAS);   // en la dirección: F5 vuelve a ella (08/12/2026)
  // Por tipos
  const [apartado, setApartado] = useParamUrl('apartado', APARTADOS[0], APARTADOS);
  const [entidadDoc, setEntidadDoc] = useParamUrl('entidad', '');
  const [propiedadDoc, setPropiedadDoc] = useParamUrl('propiedad', '');
  const [propiedades, setPropiedades] = useState(null);
  const [error, setError] = useState('');

  // Catálogo
  const [filtros, setFiltros] = useState({ entidad_id: '', categoria_id: '', ejercicio: '', texto: '', caduca_antes: '' });
  const [archivos, setArchivos] = useState([]);
  const [entidades, setEntidades] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [cargando, setCargando] = useState(false);

  // Carpetas
  const [prefijo, setPrefijo] = useState('');
  const [carpeta, setCarpeta] = useState(null);

  // Mantenimiento
  const [estado, setEstado] = useState(null);
  const [papelera, setPapelera] = useState([]);
  // Papelera (08/12/2026, petición del usuario): buscador por nombre o fecha de eliminación y orden.
  const [buscaPap, setBuscaPap] = useState('');
  const [ordenPap, setOrdenPap] = useState('fecha');   // fecha (último eliminado primero) · nombre · extension

  const nombreCat = (codigo, nombre) => tc(codigo || 'SIN_CLASIFICAR', nombre || codigo);

  const buscar = useCallback(async () => {
    setCargando(true); setError('');
    try {
      const qs = new URLSearchParams(Object.entries(filtros).filter(([, v]) => v !== ''));
      setArchivos((await pedir(`/files?${qs}`)).data || []);
    } catch (e) { setError(e.message); }
    finally { setCargando(false); }
  }, [filtros]);

  useEffect(() => {
    (async () => {
      try {
        setEntidades((await pedir('/companies/mine')).data || []);
        setCategorias((await pedir('/files/categorias')).data || []);
      } catch (e) { setError(e.message); }
    })();
  }, []);
  useEffect(() => {
    if (pestana !== 'tipos' || apartado !== 'propiedades' || propiedades) return;
    pedir('/propiedades').then((r) => setPropiedades(r.data || [])).catch((e) => { setPropiedades([]); setError(e.message); });
  }, [pestana, apartado, propiedades]);
  useEffect(() => { if (pestana === 'catalogo') buscar(); }, [pestana]); // eslint-disable-line react-hooks/exhaustive-deps

  const abrirCarpeta = useCallback(async (p) => {
    setError('');
    try { setCarpeta((await pedir(`/files/r2?prefix=${encodeURIComponent(p)}`)).data); setPrefijo(p); }
    catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { if (pestana === 'carpetas' && !carpeta) abrirCarpeta(''); }, [pestana, carpeta, abrirCarpeta]);

  const cargarMantenimiento = useCallback(async () => {
    setError('');
    try {
      setEstado((await pedir('/files/mantenimiento')).data);
      setPapelera((await pedir('/files?papelera=1')).data || []);
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { if (pestana === 'mantenimiento') cargarMantenimiento(); }, [pestana, cargarMantenimiento]);

  const descargar = async (a) => {
    try { window.open((await pedir(`/files/${a.id}/descarga`)).data.url, '_blank', 'noopener'); }
    catch (e) { setError(e.message); }
  };
  const enlaceR2 = async (key) => {
    try { window.open((await pedir(`/files/r2/enlace?key=${encodeURIComponent(key)}`)).data.url, '_blank', 'noopener'); }
    catch (e) { setError(e.message); }
  };
  // Restaurar (08/12/2026, petición del usuario): primero una ventana que dice dónde volverá (objeto,
  // espacio, tipo, ejercicio y sufijo) y deja cambiar tipo, ejercicio y sufijo; luego Aceptar o Cancelar.
  const [restaurando, setRestaurando] = useState(null);   // { destino, categoria_id, ejercicio, sufijo, error, ocupado }
  const restaurar = async (a) => {
    setError('');
    try {
      const { data } = await pedir(`/files/${a.id}/destino`);
      setRestaurando({ destino: data, categoria_id: String(data.categoria_id || ''), ejercicio: data.ejercicio ? String(data.ejercicio) : '', sufijo: data.sufijo || '', error: '', ocupado: false });
    } catch (e) { setError(e.message); }
  };
  const aceptarRestaurar = async () => {
    const r = restaurando;
    const d = r.destino;
    setRestaurando({ ...r, ocupado: true, error: '' });
    try {
      await pedir(`/files/${d.id}/restaurar`, { method: 'POST' });
      const cambios = {};
      if (r.categoria_id && Number(r.categoria_id) !== Number(d.categoria_id)) cambios.categoria_id = Number(r.categoria_id);
      if ((r.ejercicio || null) !== (d.ejercicio ? String(d.ejercicio) : null)) cambios.ejercicio = r.ejercicio ? Number(r.ejercicio) : null;
      if ((r.sufijo.trim() || null) !== (d.sufijo || null)) cambios.sufijo = r.sufijo.trim() || null;
      if (Object.keys(cambios).length) {
        try { await pedir(`/files/${d.id}`, { method: 'PATCH', body: JSON.stringify(cambios) }); }
        catch (e) { setError(`${t('rest_cambios_no', 'Se ha restaurado en su sitio, pero no se han podido aplicar los cambios')}: ${e.message}`); }
      }
      setRestaurando(null);
      await cargarMantenimiento();
    } catch (e) { setRestaurando({ ...r, ocupado: false, error: e.message }); }
  };
  const borrar = async (a) => {
    if (!window.confirm(t('confirmar_borrar', 'Borrar «{nombre}» para siempre (también de R2). No se puede deshacer.').replace('{nombre}', a.nombre_original))) return;
    try { await pedir(`/files/${a.id}/definitivo`, { method: 'DELETE' }); await cargarMantenimiento(); }
    catch (e) { setError(e.message); }
  };

  const subir = () => {
    const partes = prefijo.split('/').filter(Boolean);
    partes.pop();
    abrirCarpeta(partes.length ? `${partes.join('/')}/` : '');
  };

  const f = (k) => ({ value: filtros[k], onChange: (e) => setFiltros((s) => ({ ...s, [k]: e.target.value })) });
  // Filtro «Tipo de documento» en árbol (22/11/2026): la lista con sangría y, cerrado, la ruta entera
  // («Contrato de alquiler › Plantillas»), porque un mismo nombre puede estar bajo varias etiquetas.
  const rutaTipo = (c) => {
    const nombres = [];
    let x = c;
    for (let n = 0; x && n < 12; n += 1) {
      nombres.unshift(nombreCat(x.codigo, x.nombre));
      x = x.padre_id != null ? categorias.find((y) => Number(y.id) === Number(x.padre_id)) : null;
    }
    return nombres.join(' › ');
  };
  const opcionesTipo = [
    { value: '', label: t('todos', 'Todos') },
    ...ordenArbol(categorias).map((c) => ({
      value: String(c.id), label: `${c.nivel ? `${'\u00A0\u00A0\u00A0'.repeat(c.nivel)}↳ ` : ''}${nombreCat(c.codigo, c.nombre)}`, resumen: rutaTipo(c),
    })),
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <CabeceraPagina icono={<FolderTree size={24} />} titulo={t('titulo', 'Explorador de archivos')} subtitulo={t('subtitulo', 'Todos los documentos: por tipo, por entidad y tal como están guardados en R2.')} />

      {/* Pestañas del tema (styles/utilities.css, 03/10/2026). */}
      <nav role="tablist" className="tab-bar rounded-xl pb-1" aria-label={t('titulo', 'Explorador de archivos')}>
        {PESTANAS.filter((p) => p !== 'carpetas' || adminSistema).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={p === pestana} className={`tab-base rounded-lg ${p === pestana ? 'tab-active' : ''}`} onClick={() => setPestana(p)}>{t(`pestana_${p}`, p)}</button>
        ))}
      </nav>

      <AvisoError>{error}</AvisoError>

      {pestana === 'tipos' && (
        <Panel className="space-y-4 p-5">
          <nav role="tablist" className="tab-bar rounded-xl pb-1" aria-label={t('pestana_tipos', 'Por tipos')}>
            {APARTADOS.map((a) => (
              <button key={a} type="button" role="tab" aria-selected={a === apartado} className={`tab-base rounded-lg ${a === apartado ? 'tab-active' : ''}`}
                onClick={() => setApartado(a)}>{t(`tipos_${a}`, a)}</button>
            ))}
          </nav>
          {apartado === 'globales' && (
            <>
              <Ayuda>{t('tipos_globales_ayuda', 'Documentos que no son de ninguna entidad ni propiedad. Sus tipos se cambian en Plantillas ▸ Globales.')}</Ayuda>
              <DocumentosObjeto tabla="global" id={1} />
            </>
          )}
          {apartado === 'entidades' && (
            <>
              <Campo etiqueta={t('entidad', 'Entidad')}>
                <select value={entidadDoc} onChange={(e) => setEntidadDoc(e.target.value)} className={CLASE_INPUT} aria-label={t('entidad', 'Entidad')}>
                  <option value="">{t('elige_entidad', 'Elige una entidad')}</option>
                  {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
                </select>
              </Campo>
              {entidadDoc && <DocumentosObjeto key={`e${entidadDoc}`} tabla="m_company" id={Number(entidadDoc)} />}
            </>
          )}
          {apartado === 'propiedades' && (
            <>
              <Campo etiqueta={t('propiedad', 'Propiedad')}>
                <select value={propiedadDoc} onChange={(e) => setPropiedadDoc(e.target.value)} className={CLASE_INPUT} aria-label={t('propiedad', 'Propiedad')}>
                  <option value="">{propiedades ? t('elige_propiedad', 'Elige una propiedad') : t('cargando', 'Cargando…')}</option>
                  {(propiedades || []).map((p) => <option key={p.id} value={p.id}>{p.codigo ? `${p.codigo} · ${p.nombre}` : p.nombre}</option>)}
                </select>
              </Campo>
              {propiedadDoc && <DocumentosObjeto key={`p${propiedadDoc}`} tabla="im_property" id={Number(propiedadDoc)} />}
            </>
          )}
        </Panel>
      )}

      {pestana === 'catalogo' && (
        <Panel className="space-y-4 p-5">
          <form onSubmit={(e) => { e.preventDefault(); buscar(); }} className="grid gap-3 rejilla-campos">
            <Campo etiqueta={t('entidad', 'Entidad')}>
              <select {...f('entidad_id')} className={CLASE_INPUT}>
                <option value="">{t('todas', 'Todas')}</option>
                {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </Campo>
            <Campo etiqueta={t('categoria', 'Tipo de documento')}>
              <SelectLista value={String(filtros.categoria_id ?? '')} ariaLabel={t('categoria', 'Tipo de documento')} onChange={(v) => setFiltros((st) => ({ ...st, categoria_id: String(v) }))} className={CLASE_INPUT} opciones={opcionesTipo} />
            </Campo>
            <Campo etiqueta={t('ejercicio', 'Ejercicio')}><input type="number" min="1990" max="2100" {...f('ejercicio')} className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('caduca_antes', 'Caducan antes de')}><CampoFecha {...f('caduca_antes')} className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('texto', 'Nombre o descripción')}><input maxLength={100} {...f('texto')} placeholder={t('texto_ayuda', 'Texto en el nombre o la descripción')} className={CLASE_INPUT} /></Campo>
            <div className="flex items-end"><Button type="submit" leftIcon={<Search size={16} />} loading={cargando}>{t('buscar', 'Buscar')}</Button></div>
          </form>
          <p className={`${MICRO} text-on-surface2`}>{archivos.length} {t('archivos', 'archivos')}</p>
          <TablaTema columnas={[{ texto: '' }, { texto: t('col_nombre', 'Archivo') }, { texto: t('categoria', 'Tipo de documento') }, { texto: t('entidad', 'Entidad') }, { texto: t('col_objeto', 'Objeto') }, { texto: t('col_fecha', 'Fecha') }, { texto: t('col_tamano', 'Tamaño'), derecha: true }]}>
              {archivos.map((a, i) => (
                <tr key={a.id} className={claseFila(i)}>
                  <td className={TD}><BotonFila icono={<Download size={15} />} titulo={t('descargar', 'Descargar')} onClick={() => descargar(a)} /></td>
                  <td className={`${TD} font-black tracking-tight`}>{Number(a.confidencial) === 1 && <Lock size={12} className="mr-1 inline" />}{a.nombre_original}</td>
                  <td className={TD}>{nombreCat(a.categoria_codigo, a.categoria_nombre)}</td>
                  <td className={TD}>{a.entidad_nombre || <SinDato />}</td>
                  <td className={`${TD} font-mono text-xs`}>{a.origen_tabla} {a.origen_id ?? ''}</td>
                  <td className={`${TD} font-mono`}>{fecha(a.fecha_documento) || fecha(a.fecha_alta)}</td>
                  <td className={`${TD} text-right font-mono`}>{tamano(a.tamanyo_bytes)}</td>
                </tr>
              ))}
              {!archivos.length && <FilaVacia columnas={7}>{t('vacio', 'No hay archivos con estos filtros.')}</FilaVacia>}
          </TablaTema>
        </Panel>
      )}

      {pestana === 'plantillas' && (
        <Panel className="space-y-4 p-5">
          <nav role="tablist" className="tab-bar rounded-xl pb-1" aria-label={t('pestana_plantillas', 'Plantillas')}>
            {PLANTILLAS.map((p) => (
              <button key={p.clave} type="button" role="tab" aria-selected={p.clave === plantilla} className={`tab-base rounded-lg ${p.clave === plantilla ? 'tab-active' : ''}`}
                onClick={() => setPlantilla(p.clave)}>{t(`plantillas_${p.clave}`, p.clave)}</button>
            ))}
          </nav>
          {PLANTILLAS.filter((p) => p.clave === plantilla).map((p) => (
            <TiposDocumento key={p.tabla} tabla={p.tabla} enLinea sinObligatorio={Boolean(p.sinObligatorio)} t={td} nombreCat={(c) => tc(c.codigo, c.nombre)} />
          ))}
        </Panel>
      )}

      {pestana === 'carpetas' && carpeta && (
        <Panel className="space-y-3 p-5">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="outline" leftIcon={<ArrowUp size={14} />} disabled={!prefijo} onClick={subir}>{t('subir_nivel', 'Subir')}</Button>
            <p className="font-mono text-sm font-bold text-on-surface2">/{prefijo}</p>
          </div>
          <TablaTema columnas={[{ texto: '' }, { texto: t('col_nombre', 'Archivo') }, { texto: t('col_nombre_objeto', 'Nombre') }, { texto: t('col_tamano', 'Tamaño'), derecha: true }, { texto: t('col_fecha', 'Fecha') }, { texto: t('col_indexado', 'En el catálogo') }]}>
              {carpeta.carpetas.map((c, i) => (
                <tr key={c} className={claseFila(i, { clic: true })} onClick={() => abrirCarpeta(c)}>
                  <td className={TD} />
                  <td className={`${TD} font-black tracking-tight`}><Folder size={14} className="mr-2 inline" />{c.slice(prefijo.length)}</td>
                  {/* Nombre de la propiedad o entidad de la carpeta (15/10/2026). */}
                  <td className={`${TD} font-bold`} colSpan={4}>{carpeta.nombres?.[c] || ''}</td>
                </tr>
              ))}
              {carpeta.objetos.map((o, j) => (
                <tr key={o.key} className={claseFila(carpeta.carpetas.length + j)}>
                  <td className={TD}><BotonFila icono={<Download size={15} />} titulo={t('descargar', 'Descargar')} onClick={() => enlaceR2(o.key)} /></td>
                  <td className={TD}><FileText size={14} className="mr-2 inline" />{o.key.slice(prefijo.length)}</td>
                  <td className={TD} />
                  <td className={`${TD} text-right font-mono`}>{tamano(o.size)}</td>
                  <td className={`${TD} font-mono`}>{fecha(o.lastModified)}</td>
                  <td className={TD}>{o.archivo ? `${o.archivo.origen_tabla} ${o.archivo.origen_id ?? ''}${Number(o.archivo.activo) === -1 ? ` · ${t('en_papelera', 'en la papelera')}` : ''}` : t('no_indexado', 'no')}</td>
                </tr>
              ))}
              {!carpeta.carpetas.length && !carpeta.objetos.length && <FilaVacia columnas={6}>{t('carpeta_vacia', 'Carpeta vacía.')}</FilaVacia>}
          </TablaTema>
        </Panel>
      )}

      {pestana === 'mantenimiento' && estado && (
        <Panel className="space-y-5 p-5 text-on-surface2">
          {/* Una sola ficha «Datos» con las cifras en línea, para que ocupen menos (08/12/2026, petición del usuario). */}
          <section className="rounded-2xl border border-border bg-surface1 px-4 py-3 text-on-surface1">
            <h2 className={`${MICRO} mb-2`}>{t('m_datos', 'Datos')}</h2>
            <dl className="flex flex-wrap gap-x-6 gap-y-1">
              {[['activos', estado.activos], ['sin_clasificar', estado.sin_clasificar], ['caducan_60', estado.caducan_60], ['papelera', estado.papelera], ['pendientes', estado.pendientes], ['espacio', tamano(estado.bytes)]].map(([k, v]) => (
                <div key={k} className="flex items-baseline gap-2">
                  <dt className="text-xs font-bold uppercase tracking-widest">{t(`m_${k}`, k)}:</dt>
                  <dd className="font-mono text-base font-black select-text">{v ?? 0}</dd>
                </div>
              ))}
            </dl>
          </section>
          <div>
            <h2 className="mb-2 font-black tracking-tight">{t('por_tabla', 'Espacio por tipo de objeto')}</h2>
            <TablaTema columnas={[{ texto: t('col_objeto', 'Objeto') }, { texto: t('archivos', 'archivos'), derecha: true }, { texto: t('col_tamano', 'Tamaño'), derecha: true }]}>
                {estado.por_tabla.map((r, i) => (
                  <tr key={r.origen_tabla} className={claseFila(i)}>
                    <td className={`${TD} font-mono`}>{r.origen_tabla}</td><td className={`${TD} text-right font-mono`}>{r.n}</td><td className={`${TD} text-right font-mono`}>{tamano(r.bytes)}</td>
                  </tr>
                ))}
            </TablaTema>
          </div>
          <div>
            <h2 className="mb-2 font-black tracking-tight"><Trash2 size={16} className="mr-2 inline" />{t('papelera_titulo', 'Papelera')}</h2>
            <Ayuda className="mb-2">{t('papelera_ayuda', 'Se puede restaurar siempre. El borrado definitivo (también de R2) es posible a los {n} días y solo para administradores del sistema.').replace('{n}', estado.dias_papelera)}</Ayuda>
            <div className="mb-3 flex flex-wrap items-end gap-3">
              <label className="flex min-w-64 flex-1 flex-col gap-1">
                <span className={MICRO}>{t('pap_buscar', 'Buscar por nombre o fecha de eliminación')}</span>
                <span className="relative">
                  <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                  <input value={buscaPap} onChange={(e) => setBuscaPap(e.target.value)} placeholder={t('pap_buscar_ayuda', 'p. ej. contrato o 08/12/2026')}
                    className={`${CLASE_INPUT} pl-9`} aria-label={t('pap_buscar', 'Buscar por nombre o fecha de eliminación')} />
                </span>
              </label>
              <label className="flex w-64 flex-col gap-1">
                <span className={MICRO}>{t('pap_orden', 'Ordenar por')}</span>
                <SelectLista value={ordenPap} onChange={(v) => setOrdenPap(v)} ariaLabel={t('pap_orden', 'Ordenar por')} className={CLASE_INPUT}
                  opciones={[{ value: 'fecha', label: t('pap_orden_fecha', 'Último eliminado primero') }, { value: 'nombre', label: t('pap_orden_nombre', 'Nombre') }, { value: 'extension', label: t('pap_orden_ext', 'Extensión') }]} />
              </label>
            </div>
            <TablaTema columnas={[{ texto: '' }, { texto: t('col_nombre', 'Archivo') }, { texto: t('col_objeto', 'Objeto') }, { texto: t('col_borrado', 'En la papelera desde') }]}>
                {(() => {
                  const ext = (n) => (String(n || '').match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
                  const q = buscaPap.trim().toLowerCase();
                  const lista = papelera
                    .filter((a) => !q || String(a.nombre_original || '').toLowerCase().includes(q) || fechaHoraLocal(a.fecha_eliminacion).includes(q) || String(a.fecha_eliminacion || '').includes(q))
                    .sort((a, b) => (ordenPap === 'nombre' ? String(a.nombre_original).localeCompare(String(b.nombre_original), 'es', { numeric: true })
                      : ordenPap === 'extension' ? ext(a.nombre_original).localeCompare(ext(b.nombre_original)) || String(a.nombre_original).localeCompare(String(b.nombre_original), 'es')
                        : String(b.fecha_eliminacion || '').localeCompare(String(a.fecha_eliminacion || ''))));
                  return [
                    ...lista.map((a, i) => ({ a, i })),
                    ...(papelera.length && !lista.length ? [{ vacio: true }] : []),
                  ];
                })().map(({ a, i, vacio }) => (vacio
                  ? <FilaVacia key="sin" columnas={4}>{t('pap_sin_resultados', 'Ningún archivo de la papelera coincide con la búsqueda.')}</FilaVacia>
                  : (
                  <tr key={a.id} className={claseFila(i)}>
                    <td className={`${TD} whitespace-nowrap`}>
                      <BotonFila icono={<RotateCcw size={15} />} titulo={t('restaurar', 'Restaurar')} onClick={() => restaurar(a)} />
                      {adminSistema && <BotonFila icono={<Trash2 size={15} />} titulo={t('borrar_definitivo', 'Borrar para siempre')} onClick={() => borrar(a)} />}
                    </td>
                    <td className={`${TD} font-black tracking-tight`}>{a.nombre_original}</td>
                    <td className={`${TD} font-mono text-xs`}>{a.origen_tabla} {a.origen_id ?? ''}</td>
                    <td className={`${TD} font-mono whitespace-nowrap`}>{fechaHoraLocal(a.fecha_eliminacion)}</td>
                  </tr>
                )))}
                {!papelera.length && <FilaVacia columnas={4}>{t('papelera_vacia', 'La papelera está vacía.')}</FilaVacia>}
            </TablaTema>
          </div>
        </Panel>
      )}
      {restaurando && (
        <VentanaModal icono={<RotateCcw size={20} />} titulo={t('rest_titulo', 'Restaurar documento')} onCerrar={() => !restaurando.ocupado && setRestaurando(null)}>
          <div className="mt-4 space-y-4">
            <AvisoError>{restaurando.error}</AvisoError>
            <p className="text-sm font-black break-all select-text">{restaurando.destino.nombre}</p>
            <div className="space-y-1 rounded-xl border border-border p-3 text-sm select-text">
              <p className={MICRO}>{t('rest_donde', 'Se restaurará en')}</p>
              <p className="font-bold">{restaurando.destino.objeto}{restaurando.destino.espacios.length ? ` › ${t('espacio', 'espacio')} ${restaurando.destino.espacios.join(' + ')}` : ''}</p>
              <p>{(restaurando.destino.tipos.find((x) => String(x.id) === String(restaurando.destino.categoria_id)) || {}).ruta || '—'}</p>
              <p className="font-mono">{t('ejercicio', 'Ejercicio')}: {restaurando.destino.ejercicio || '—'}{restaurando.destino.sufijo ? ` · ${t('sufijo', 'Sufijo')}: ${restaurando.destino.sufijo}` : ''}</p>
            </div>
            <p className="text-sm font-bold">{t('rest_cambiar', 'Si quieres, cámbialo antes de restaurar:')}</p>
            <div className="grid gap-3 sm:grid-cols-[1fr_8rem_8rem]">
              <Campo etiqueta={t('categoria', 'Tipo de documento')}>
                <SelectLista value={restaurando.categoria_id} ariaLabel={t('categoria', 'Tipo de documento')} className={CLASE_INPUT} disabled={restaurando.ocupado}
                  onChange={(v) => setRestaurando((r) => ({ ...r, categoria_id: String(v) }))}
                  opciones={restaurando.destino.tipos.map((x) => ({ value: String(x.id), label: x.ruta }))} />
              </Campo>
              <Campo etiqueta={t('ejercicio', 'Ejercicio')}>
                <input type="number" min="1990" max="2100" value={restaurando.ejercicio} disabled={restaurando.ocupado}
                  onChange={(e) => setRestaurando((r) => ({ ...r, ejercicio: e.target.value }))} className={CLASE_INPUT} aria-label={t('ejercicio', 'Ejercicio')} />
              </Campo>
              <Campo etiqueta={t('sufijo', 'Sufijo')}>
                <input maxLength={20} value={restaurando.sufijo} disabled={restaurando.ocupado}
                  onChange={(e) => setRestaurando((r) => ({ ...r, sufijo: e.target.value.toUpperCase().replace(/\s/g, '') }))} className={`${CLASE_INPUT} font-mono`} aria-label={t('sufijo', 'Sufijo')} />
              </Campo>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRestaurando(null)} disabled={restaurando.ocupado}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="button" leftIcon={<RotateCcw size={16} />} onClick={aceptarRestaurar} loading={restaurando.ocupado}>{t('aceptar', 'Aceptar')}</Button>
            </div>
          </div>
        </VentanaModal>
      )}
    </div>
  );
}
