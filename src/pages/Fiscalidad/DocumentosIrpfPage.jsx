/**
 * DocumentosIrpfPage — Fiscalidad ▸ Documentos IRPF (05/12/2026, petición del usuario).
 *
 * Se elige un piso y un año (por defecto, el anterior al actual). Tres pestañas (05/12/2026):
 *   Datos (información del inmueble en el año: usos…; 07/12/2026), Resultado (antes «Formulario»: casillas
 *   del bloque «Inmueble» de la Renta rellenadas con los datos; IrpfInmueble.jsx),
 *   Cálculos (de dónde sale cada dato y la fórmula de cada casilla calculada) y
 *   Documentos: los de soporte de la Renta, por si los pide Hacienda, agrupados por tipo:
 *   1. Extractos bancarios del año de las cuentas del piso (botón para bajarlo de R2).
 *   2. Facturas, agrupadas como en el catálogo de tipos de documento (Gastos del año ▸
 *      Suministros, Reforma ▸ Ampliación y mejora…). Incluye las mejoras y muebles de años
 *      anteriores que se amortizan ese año.
 * API: GET /fiscal/documentos-irpf?propiedad_id=&anio= · GET /fiscal/extractos/fichero?clave=
 *      · GET /files/:id/descarga · GET /propiedades · GET /fiscal/documentos-irpf/zip (Descargar todo)
 * Textos: s_dictionary, contexto «DocumentosIrpf» (migración 2026.12.05b).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Download, Eye, ChevronDown, ChevronRight, Landmark, Receipt, FileArchive, FileText, Calculator, ClipboardList, Hash } from 'lucide-react';
import Button from '../../components/UI/Button';
import Tabs from '../../components/UI/Tabs';
import IrpfInmueble from './IrpfInmueble';
import AyudaIrpf from './AyudaIrpf';
import SelectLista from '../../components/UI/SelectLista';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { conEspera } from '../../utils/cursorEspera';
import VisorOffice, { esOffice } from '../../components/Documentos/VisorOffice';
import { formatTamano, formatImporte, formatFechaDocumento } from '../../utils/format';
import {
  CabeceraPagina, Panel, CabeceraPanel, AvisoError, SinDato, CLASE_INPUT, TablaTema, claseFila, TD, BotonFila, FilaVacia,
} from '../../components/UI/TemaPagina';

const fechaEs = formatFechaDocumento;
const ANIO_ACTUAL = new Date().getFullYear();
// Las declaraciones empiezan en 2023 (08/12/2026, petición del usuario: el primer piso, MR, se compró en 2023).
const PRIMER_ANIO = 2023;
const ANIOS = Array.from({ length: ANIO_ACTUAL - PRIMER_ANIO + 1 }, (_, i) => ANIO_ACTUAL - i);   // del actual a 2023

async function pedir(ruta) {
  const r = await apiFetch(ruta, { headers: authHeaders() });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
  return b;
}

export default function DocumentosIrpfPage() {
  const { t } = useTmTr('DocumentosIrpf');
  const [pisos, setPisos] = useState([]);
  const [piso, setPiso] = useState(() => { try { return localStorage.getItem('irpf.piso') || ''; } catch { return ''; } });
  // Año (08/12/2026, petición del usuario): se recuerda el de la última vez; si no hay, el anterior al actual.
  const [anio, setAnio] = useState(() => {
    try { const a = Number(localStorage.getItem('irpf.anio')); return ANIOS.includes(a) ? a : ANIO_ACTUAL - 1; } catch { return ANIO_ACTUAL - 1; }
  });
  const cambiarAnio = (v) => { setAnio(Number(v)); try { localStorage.setItem('irpf.anio', String(v)); } catch { /* sin almacenamiento */ } };
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [bajando, setBajando] = useState('');
  const [zipeando, setZipeando] = useState(false);
  const [zipSeccion, setZipSeccion] = useState(null);
  const [visorOffice, setVisorOffice] = useState(null);   // Word/Excel abierto en el visor de la app (12/12/2026)
  const [plegados, setPlegados] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('irpf.docs.plegados') || '[]')); } catch { return new Set(); }
  });   // apartado cuyo ZIP se está preparando (12/12/2026)
  const [pestana] = useState(() => { try { const x = localStorage.getItem('irpf.pestana') || 'documentos'; return x === 'formulario' ? 'resultado' : x; } catch { return 'documentos'; } });
  const guardarPestana = (id) => { try { localStorage.setItem('irpf.pestana', id); } catch { /* sin almacenamiento */ } };

  // Pisos por su nombre, con orden numérico (1.MIQUEL ROMEU, 2.SEVERO OCHOA…).
  useEffect(() => {
    pedir('/propiedades').then((b) => {
      const lista = (b.data || []).slice().sort((a, c) => String(a.nombre).localeCompare(String(c.nombre), 'es', { numeric: true }));
      setPisos(lista);
      setPiso((p) => (lista.some((x) => String(x.id) === String(p)) ? p : String(lista[0]?.id || '')));
    }).catch((e) => setError(e.message));
  }, []);

  const cargar = useCallback(async () => {
    if (!piso) return;
    setCargando(true); setError('');
    try {
      const b = await pedir(`/fiscal/documentos-irpf?propiedad_id=${piso}&anio=${anio}`);
      setDatos(b.data);
    } catch (e) { setDatos(null); setError(e.message); }
    finally { setCargando(false); }
  }, [piso, anio]);
  useEffect(() => { cargar(); }, [cargar]);

  const cambiarPiso = (v) => { setPiso(String(v)); try { localStorage.setItem('irpf.piso', String(v)); } catch { /* sin almacenamiento */ } };

  // Extracto: se baja de R2 a través del servidor y se guarda con su nombre.
  const bajarExtracto = (x) => conEspera(async () => {
      setBajando(x.clave); setError('');
      try {
        const r = await apiFetch(`/fiscal/extractos/fichero?clave=${encodeURIComponent(x.clave)}`, { headers: authHeaders() });
        if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message || `Error ${r.status}`); }
        const url = URL.createObjectURL(await r.blob());
        const a = document.createElement('a'); a.href = url; a.download = x.nombre;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } catch (e) { setError(e.message); }
      finally { setBajando(''); }
  });
  // Ver (12/12/2026, petición del usuario): se abre en otra pestaña del navegador, sin descargar.
  const abrirEnPestana = (url) => {
    const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  };
  const verExtracto = (x) => conEspera(async () => {
      setBajando(`v${x.clave}`); setError('');
      try {
        const r = await apiFetch(`/fiscal/extractos/fichero?clave=${encodeURIComponent(x.clave)}`, { headers: authHeaders() });
        if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message || `Error ${r.status}`); }
        const url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/pdf' }));
        abrirEnPestana(url);
        setTimeout(() => URL.revokeObjectURL(url), 120000);
      } catch (e) { setError(e.message); }
      finally { setBajando(''); }
  });
  // Word y Excel (12/12/2026, petición del usuario): el navegador no los muestra (los descarga): se abren en el visor de
  // la app, como en los documentos del piso.
  const extDe = (f) => String(f.extension || (String(f.nombre || '').match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();
  const verFactura = (f) => (esOffice({ extension: extDe(f) })
    ? setVisorOffice({ id: f.archivo_id, extension: extDe(f), nombre_original: f.nombre })
    : verFacturaPdf(f));
  const verFacturaPdf = (f) => conEspera(async () => {
      setBajando(`v${f.archivo_id}`); setError('');
      try {
        const { data } = await pedir(`/files/${f.archivo_id}/descarga?modo=ver`);
        abrirEnPestana(data.url);
      } catch (e) { setError(e.message); }
      finally { setBajando(''); }
  });
  // Factura: enlace de descarga de R2 (como en la pestaña Documentos).
  const bajarFactura = (f) => conEspera(async () => {
      setBajando(`f${f.archivo_id}`); setError('');
      try {
        const { data } = await pedir(`/files/${f.archivo_id}/descarga`);
        const a = document.createElement('a'); a.href = data.url; a.rel = 'noopener';
        document.body.appendChild(a); a.click(); a.remove();
      } catch (e) { setError(e.message); }
      finally { setBajando(''); }
  });

  // ZIP de un apartado (12/12/2026, petición del usuario): botón junto a cada título; siempre en ZIP, y las facturas
  // con una subcarpeta por grupo y tipo. El nombre lo da el servidor (Content-Disposition).
  const bajarSeccion = (n, texto) => conEspera(async () => {
      setZipSeccion(n); setError('');
      try {
        const r = await apiFetch(`/fiscal/documentos-irpf/zip?propiedad_id=${piso}&anio=${anio}&seccion=${n}`, { headers: authHeaders() });
        if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message || `Error ${r.status}`); }
        const cd = r.headers.get('Content-Disposition') || '';
        const m = cd.match(/filename\*=UTF-8''([^;]+)/);
        const nombre = m ? decodeURIComponent(m[1]) : `IRPF_${anio}_${datos?.propiedad?.codigo || piso}_${String(texto || n).replace(/[\\/:*?"<>|]+/g, '-').replace(/\.\s*/, '_').replace(/\s+/g, '_')}.zip`;
        const url = URL.createObjectURL(await r.blob());
        const a = document.createElement('a'); a.href = url; a.download = nombre;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } catch (e) { setError(e.message); }
      finally { setZipSeccion(null); }
  });
  // Plegar títulos y subtítulos (12/12/2026, petición del usuario): flecha a la izquierda (abajo = abierto, derecha =
  // plegado), como en los documentos del piso. Se recuerda en este navegador.
  const plegado = (k) => plegados.has(k);
  const alternarPlegado = (k) => setPlegados((prev) => {
    const n = new Set(prev);
    if (n.has(k)) n.delete(k); else n.add(k);
    try { localStorage.setItem('irpf.docs.plegados', JSON.stringify([...n])); } catch { /* sin almacenamiento */ }
    return n;
  });
  const Flecha = ({ k, texto }) => (
    <button type="button" onClick={() => alternarPlegado(k)} aria-expanded={!plegado(k)}
      title={`${plegado(k) ? t('desplegar', 'Mostrar') : t('plegar', 'Ocultar')}: ${texto}`}
      className="inline-flex shrink-0 items-center rounded-md p-0.5 hover:bg-surface-hover hover:text-on-surface-hover">
      {plegado(k) ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
    </button>
  );
  // Título de apartado con su botón de descarga en ZIP justo detrás.
  const tituloZip = (texto, n, vacio) => (
    <span className="inline-flex flex-wrap items-center gap-3">
      <Flecha k={`s${n}`} texto={texto} />
      {texto}
      <BotonFila icono={<FileArchive size={15} />} titulo={`${t('descargar_zip_apartado', 'Descargar en ZIP los documentos de este apartado')}: ${texto}`}
        onClick={() => bajarSeccion(n, texto)} disabled={vacio || zipSeccion != null} />
    </span>
  );

  // «Descargar todo»: el servidor junta en un ZIP todos los documentos de la lista.
  const bajarTodo = () => conEspera(async () => {
      setZipeando(true); setError('');
      try {
        const r = await apiFetch(`/fiscal/documentos-irpf/zip?propiedad_id=${piso}&anio=${anio}`, { headers: authHeaders() });
        if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message || `Error ${r.status}`); }
        const nombre = `IRPF_${anio}_${datos?.propiedad?.codigo || piso}.zip`;
        const url = URL.createObjectURL(await r.blob());
        const a = document.createElement('a'); a.href = url; a.download = nombre;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } catch (e) { setError(e.message); }
      finally { setZipeando(false); }
  });

  const colsExtractos = [
    { texto: '' }, { texto: t('col_fichero', 'Fichero') }, { texto: t('col_cuenta', 'Cuenta') }, { texto: t('col_periodo', 'Periodo') },
    { texto: t('col_tipo', 'Tipo') }, { texto: 'KB', derecha: true },
  ];
  const colsFacturas = [
    { texto: '' }, { texto: t('col_fecha', 'Fecha') }, { texto: t('col_emisor', 'Emisor') }, { texto: t('col_concepto', 'Concepto') },
    { texto: t('col_fichero', 'Fichero') }, { texto: t('col_total', 'Total'), derecha: true },
  ];

  // Documentos por tema (12/12/2026): cuenta de documentos de una lista de tipos y su bloque (un subtítulo por tipo;
  // con facturas de varios años, agrupadas por año del más reciente al más antiguo).
  const cuenta = (tipos) => (tipos || []).reduce((n, x) => n + x.filas.length, 0);
  const bloqueTipos = (tipos, vacio, sec = '') => {
    if (!(tipos || []).length) return vacio ? <p className="p-4 text-center text-sm font-bold">{vacio}</p> : null;
    return tipos.map((tp) => (
      <div key={tp.tipo || '-'} className="space-y-1">
        <h3 className="flex items-center gap-1 text-sm font-black uppercase tracking-widest"><Flecha k={`${sec}|${tp.tipo}`} texto={tp.tipo} />{tp.tipo} · {tp.filas.length}</h3>
          {!plegado(`${sec}|${tp.tipo}`) && (() => {
            const anyos = [...new Set(tp.filas.map((f) => f.anyo ?? null))].sort((x, y) => Number(y || 0) - Number(x || 0));
            const tabla = (lista) => (
              <TablaTema columnas={colsFacturas}>
                {lista.map((f, i) => (
                  <tr key={f.archivo_id} className={claseFila(i)}>
                    <td className={`${TD} whitespace-nowrap`}><BotonFila icono={<Download size={15} />} titulo={`${t('descargar', 'Descargar y guardar en el disco')}: ${f.nombre}`} onClick={() => bajarFactura(f)} disabled={bajando === `f${f.archivo_id}`} /> <BotonFila icono={<Eye size={15} />} titulo={`${t('ver', 'Ver')}: ${f.nombre}`} onClick={() => verFactura(f)} disabled={Number(f.cifrado) === 1 || bajando === `v${f.archivo_id}`} /></td>
                    <td className={`${TD} font-mono`}>{fechaEs(f.fecha) || <SinDato />}</td>
                    <td className={`${TD} select-text`}>{f.emisor || <SinDato />}</td>
                    <td className={`${TD} select-text`}>
                      {f.concepto || (!f.con_datos ? t('sin_datos', 'Sin datos para Hacienda') : <SinDato />)}
                      {f.de_otro_anyo && (
                        <span className="block text-xs font-bold">
                          {t('amortiza', 'De {a}: se amortiza este año ({i})').replace('{a}', f.anyo || '').replace('{i}', formatImporte(f.amortizacion_anyo))}
                        </span>
                      )}
                    </td>
                    <td className={`${TD} font-black select-text break-all`}>{f.nombre}</td>
                    <td className={`${TD} text-right font-mono`}>{f.total != null ? formatImporte(f.total) : <SinDato />}</td>
                  </tr>
                ))}
              </TablaTema>
            );
            if (anyos.length < 2) return tabla(tp.filas);
            return anyos.map((y) => {
              const lista = tp.filas.filter((f) => (f.anyo ?? null) === y);
              return (
                <div key={y ?? 'sin'} className="space-y-1 pl-3">
                  <h5 className="flex items-center gap-1 text-xs font-black tracking-widest select-text"><Flecha k={`${sec}|${tp.tipo}|${y}`} texto={String(y ?? '')} />{y ?? t('sin_anyo', 'Sin año')} · {lista.length}</h5>
                  {!plegado(`${sec}|${tp.tipo}|${y}`) && tabla(lista)}
                </div>
              );
            });
          })()}
      </div>
    ));
  };

  // Pestaña «Documentos».
  const documentos = (
    <div className="space-y-6 pt-4">
      {cargando && <p className="py-10 text-center text-xs font-bold uppercase tracking-widest">{t('cargando', 'Cargando…')}</p>}
      {!cargando && datos && (
        <>
          {/* Cabecera como en las otras pestañas (07/12/2026): piso y año, del mismo tamaño */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xl font-black select-text">{datos.propiedad.codigo} · {datos.propiedad.nombre} · {datos.anio}</span>
            <Button onClick={bajarTodo} loading={zipeando} leftIcon={<FileArchive size={16} />}
              disabled={!datos.extractos.length && !cuenta(datos.hipoteca) && !cuenta(datos.reforma) && !cuenta(datos.gastos) && !(datos.contratos || []).some((c) => c.archivo_id) && !(datos.compra || []).some((g) => g.filas.length)}>
              {t('descargar_todo', 'Descargar todo (ZIP)')}
            </Button>
          </div>
          {/* Apartados por tema (12/12/2026, petición del usuario): 1. Hipoteca - Extractos · 2. Documentos compra ·
              3. Documentos reforma · 4. Gastos · 5. Contratos alquiler. Solo el año elegido, salvo la compra y la reforma (todos). */}
          {/* 1. Hipoteca - Extractos: extractos bancarios del año y facturas de la hipoteca (casilla 0105) */}
          <Panel className="overflow-hidden">
            <CabeceraPanel icono={<Landmark size={20} />} titulo={tituloZip(t('tipo_hipoteca', '1. Hipoteca - Extractos'), 1, !datos.extractos.length && !cuenta(datos.hipoteca))}
              contador={`${datos.extractos.length + cuenta(datos.hipoteca)} ${t('documentos', 'documentos')}`} />
            {!plegado('s1') && (
              <>
            <div className="space-y-5 p-3">
              <div className="space-y-1">
                <h3 className="flex items-center gap-1 text-sm font-black uppercase tracking-widest"><Flecha k="s1|extractos" texto={t('sub_extractos', 'Extractos bancarios')} />{t('sub_extractos', 'Extractos bancarios')} · {datos.extractos.length}</h3>
                {!plegado('s1|extractos') && <TablaTema columnas={colsExtractos}>
                  {datos.extractos.map((x, i) => (
                    <tr key={x.clave} className={claseFila(i)}>
                      <td className={`${TD} whitespace-nowrap`}><BotonFila icono={<Download size={15} />} titulo={`${t('descargar', 'Descargar y guardar en el disco')}: ${x.nombre}`} onClick={() => bajarExtracto(x)} disabled={bajando === x.clave} />
                        <BotonFila icono={<Eye size={15} />} titulo={`${t('ver', 'Ver')}: ${x.nombre}`} onClick={() => verExtracto(x)} disabled={bajando === `v${x.clave}`} /></td>
                      <td className={`${TD} font-black select-text`}>{x.nombre}</td>
                      <td className={TD}>{`${x.banco} · ${x.alias}${x.ultimos4 ? ` ·${x.ultimos4}` : ''}`}</td>
                      <td className={`${TD} font-mono`}>{x.desde && x.hasta ? `${fechaEs(x.desde)} – ${fechaEs(x.hasta)}` : <SinDato />}</td>
                      <td className={TD}>{t(`tipo_${x.tipo}`, x.tipo)}</td>
                      <td className={`${TD} text-right font-mono`}>{formatTamano(x.bytes)}</td>
                    </tr>
                  ))}
                  {!datos.extractos.length && <FilaVacia columnas={6}>{t('sin_extractos', 'No hay extractos de las cuentas de este piso para este año.')}</FilaVacia>}
                </TablaTema>}
              </div>
              {bloqueTipos(datos.hipoteca, null, 's1')}
            </div>
              </>
            )}
          </Panel>

          {/* 2. Documentos compra (08/12/2026): escrituras de compra y préstamo, facturas y justificantes de la compra; de cualquier año */}
          <Panel className="overflow-hidden">
            <CabeceraPanel icono={<FileText size={20} />} titulo={tituloZip(t('tipo_compra_2', '2. Documentos compra'), 2, !(datos.compra || []).some((g) => g.filas.length))}
              contador={`${(datos.compra || []).reduce((n, g) => n + g.filas.length, 0)} ${t('documentos', 'documentos')}`} />
            {!plegado('s2') && (
              <>
            <div className="space-y-4 p-3">
              {(datos.compra || []).map((g) => (
                <section key={g.grupo} className="space-y-1">
                  <h3 className="flex items-center gap-1 text-sm font-black uppercase tracking-widest"><Flecha k={`s2|${g.grupo}`} texto={g.grupo} />{g.grupo} · {g.filas.length}</h3>
                  {/* Nombre del documento en lugar del tipo, que ya es el subtítulo (12/12/2026, petición del usuario): en los gastos
                      de compra, los gastos que justifica (tasación, registro, gestoría, notaría, ITP…). */}
                  {!plegado(`s2|${g.grupo}`) && <TablaTema columnas={[{ texto: '' }, { texto: t('col_nombre', 'Nombre') }, { texto: t('col_fichero', 'Fichero') }]}>
                    {g.filas.map((f, i) => (
                      <tr key={f.archivo_id} className={claseFila(i)}>
                        <td className={`${TD} whitespace-nowrap`}><BotonFila icono={<Download size={15} />} titulo={`${t('descargar', 'Descargar y guardar en el disco')}: ${f.nombre}`} onClick={() => bajarFactura(f)} disabled={bajando === `f${f.archivo_id}`} /> <BotonFila icono={<Eye size={15} />} titulo={`${t('ver', 'Ver')}: ${f.nombre}`} onClick={() => verFactura(f)} disabled={Number(f.cifrado) === 1 || bajando === `v${f.archivo_id}`} /></td>
                        <td className={`${TD} font-black select-text`}>{f.titulo || f.categoria_nombre}</td>
                        <td className={`${TD} select-text break-all`}>{f.nombre}</td>
                      </tr>
                    ))}
                    {!g.filas.length && <FilaVacia columnas={3}>{t('sin_documento', 'No hay ningún documento de este tipo en el piso.')}</FilaVacia>}
                  </TablaTema>}
                </section>
              ))}
            </div>
              </>
            )}
          </Panel>

          {/* 3. Documentos reforma: assabentat y facturas de ampliación, reparación y mobiliario, de cualquier año */}
          <Panel className="overflow-hidden">
            <CabeceraPanel icono={<Receipt size={20} />} titulo={tituloZip(t('tipo_reforma', '3. Documentos reforma'), 3, !cuenta(datos.reforma))}
              contador={`${cuenta(datos.reforma)} ${t('documentos', 'documentos')}`} />
            {!plegado('s3') && (
              <>
            <div className="space-y-5 p-3">
              {bloqueTipos(datos.reforma, t('sin_reforma', 'No hay documentos de reforma de este piso.'), 's3')}
            </div>
              </>
            )}
          </Panel>

          {/* 4. Gastos del año: un subtítulo por tipo (reparación, suministros, comunidad, impuestos, seguros…) */}
          <Panel className="overflow-hidden">
            <CabeceraPanel icono={<Receipt size={20} />} titulo={tituloZip(t('tipo_gastos', '4. Gastos'), 4, !cuenta(datos.gastos))}
              contador={`${cuenta(datos.gastos)} ${t('documentos', 'documentos')}`} />
            {!plegado('s4') && (
              <>
            <div className="space-y-5 p-3">
              {bloqueTipos(datos.gastos, t('sin_gastos', 'No hay facturas de gastos de este piso para este año.'), 's4')}
            </div>
              </>
            )}
          </Panel>

          {/* 5. Contratos alquiler (05/12/2026): los vigentes algún día del año elegido, con su PDF */}
          <Panel className="overflow-hidden">
            <CabeceraPanel icono={<FileText size={20} />} titulo={tituloZip(t('tipo_contratos_alq', '5. Contratos alquiler'), 5, !(datos.contratos || []).some((c) => c.archivo_id))}
              contador={`${(datos.contratos || []).length} ${t('documentos', 'documentos')}`} />
            {!plegado('s5') && (
              <>
            <div className="p-3">
              <TablaTema columnas={[{ texto: '' }, { texto: t('col_contrato', 'Contrato') }, { texto: t('col_inquilinos', 'Inquilinos') }, { texto: t('col_periodo', 'Periodo') }, { texto: t('col_renta', 'Renta/mes'), derecha: true }, { texto: t('col_fichero', 'Fichero') }]}>
                {(datos.contratos || []).map((c, i) => (
                  <React.Fragment key={c.id}>
                  <tr className={claseFila(i)}>
                    <td className={TD}>{c.archivo_id
                      ? <span className="inline-flex items-center gap-1"><BotonFila icono={<Download size={15} />} titulo={`${t('descargar', 'Descargar y guardar en el disco')}: ${c.nombre}`} onClick={() => bajarFactura(c)} disabled={bajando === `f${c.archivo_id}`} /> <BotonFila icono={<Eye size={15} />} titulo={`${t('ver', 'Ver')}: ${c.nombre}`} onClick={() => verFactura(c)} disabled={Number(c.cifrado) === 1 || bajando === `v${c.archivo_id}`} /></span>
                      : null}</td>
                    <td className={`${TD} font-black select-text`}>{c.codigo}</td>
                    <td className={`${TD} select-text`}>{c.inquilinos.join(' · ') || <SinDato />}</td>
                    <td className={`${TD} font-mono`}>{`${fechaEs(c.desde)} – ${fechaEs(c.hasta)}`}</td>
                    <td className={`${TD} text-right font-mono`}>{c.renta_mensual != null ? formatImporte(c.renta_mensual) : <SinDato />}</td>
                    <td className={`${TD} select-text break-all`}>{c.nombre || t('sin_pdf', 'Sin PDF del contrato')}</td>
                  </tr>
                  {/* Documentos vinculados al contrato (13/12/2026): fin de contrato, novaciones… */}
                  {(c.documentos || []).map((d) => (
                    <tr key={`${c.id}-d${d.archivo_id}`} className={claseFila(i)}>
                      <td className={TD}>
                        <span className="inline-flex items-center gap-1">
                          <BotonFila icono={<Download size={15} />} titulo={`${t('descargar', 'Descargar y guardar en el disco')}: ${d.nombre}`} onClick={() => bajarFactura(d)} disabled={bajando === `f${d.archivo_id}`} />
                          <BotonFila icono={<Eye size={15} />} titulo={`${t('ver', 'Ver')}: ${d.nombre}`} onClick={() => verFactura(d)} disabled={d.cifrado || bajando === `v${d.archivo_id}`} />
                        </span>
                      </td>
                      <td className={`${TD} select-text`}>↳ {c.codigo}</td>
                      <td className={`${TD} select-text`} colSpan={3}>{d.fecha ? fechaEs(d.fecha) : ''}</td>
                      <td className={`${TD} select-text break-all`}>{d.nombre}</td>
                    </tr>
                  ))}
                  </React.Fragment>
                ))}
                {!(datos.contratos || []).length && <FilaVacia columnas={6}>{t('sin_contratos', 'No hay contratos en vigor en este año.')}</FilaVacia>}
              </TablaTema>
            </div>
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {visorOffice && <VisorOffice archivo={visorOffice} t={t} onCerrar={() => setVisorOffice(null)} onDescargar={() => bajarFactura({ archivo_id: visorOffice.id })} />}
      <CabeceraPagina icono={<FolderOpen size={24} />} titulo={t('titulo', 'Documentos IRPF')} trasTitulo={<AyudaIrpf />}
        subtitulo={t('subtitulo', 'Los documentos de soporte de la Renta de un piso y un año, por si los pide Hacienda.')} />

      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-widest">{t('piso', 'Piso')}</span>
          <SelectLista value={piso} onChange={cambiarPiso} ariaLabel={t('piso', 'Piso')} className={`${CLASE_INPUT} w-auto min-w-72 py-1.5 text-sm font-bold`}
            opciones={pisos.map((p) => ({ value: String(p.id), label: `${p.codigo} · ${p.nombre}` }))} />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-widest">{t('anio', 'Año')}</span>
          <SelectLista value={String(anio)} onChange={cambiarAnio} ariaLabel={t('anio', 'Año')} className={`${CLASE_INPUT} w-auto min-w-28 py-1.5 text-sm font-bold`}
            opciones={ANIOS.map((a) => ({ value: String(a), label: String(a) }))} />
        </label>
      </div>

      <AvisoError>{error}</AvisoError>
      {!piso && !error && <p className="py-6 text-center text-sm font-bold">{t('elige_piso', 'Elige un piso.')}</p>}

      {piso && (
        <Tabs defaultTab={pestana} onChange={guardarPestana} tabs={[
          // 07/12/2026: Datos (lo que se rellena) · Cálculos (amortizaciones…) · Resultado (antes «Formulario») · Documentos.
          { id: 'datos', label: t('tab_datos', 'Datos'), icon: <ClipboardList size={16} />, content: <IrpfInmueble piso={piso} anio={anio} vista="datos" /> },
          { id: 'calculos', label: t('tab_calculos', 'Cálculos'), icon: <Calculator size={16} />, content: <IrpfInmueble piso={piso} anio={anio} vista="calculos" onAnio={cambiarAnio} /> },
          // Casillas (11/12/2026, petición del usuario): qué documentos suman en cada casilla, para revisarlo rápido.
          { id: 'casillas', label: t('tab_casillas', 'Casillas'), icon: <Hash size={16} />, content: <IrpfInmueble piso={piso} anio={anio} vista="casillas" /> },
          { id: 'resultado', label: t('tab_resultado', 'Resultado'), icon: <FileText size={16} />, content: <IrpfInmueble piso={piso} anio={anio} vista="resultado" /> },
          { id: 'documentos', label: t('tab_documentos', 'Documentos'), icon: <FolderOpen size={16} />, content: documentos },
        ]} />
      )}

    </div>
  );
}
