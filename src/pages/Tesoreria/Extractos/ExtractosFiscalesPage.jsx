/**
 * ExtractosFiscalesPage — Tesorería ▸ Extractos fiscales (04/12/2026, petición del usuario).
 *
 * Los extractos del banco en PDF para Hacienda (los mismos ficheros de R2 que enseña
 * Fiscalidad ▸ Extractos bancarios), en filas del más reciente al más antiguo:
 *   - Filtro «Piso»: Todos (agrupados por piso; después, las cuentas que no son de ningún
 *     piso, una por bloque) o un piso / una cuenta.
 *   - Delante de cada fila, el botón para bajar el fichero de R2 y guardarlo en el disco.
 *   - «+» en cada bloque (y arriba): subir un extracto en PDF de una cuenta para un periodo.
 *     Un mes entero se guarda como mensual, un trimestre entero como trimestral y otro
 *     periodo con sus fechas, como los del robot (services/extractosFiscalesService.claveSubida).
 *
 * El piso de cada cuenta: ban_account.propiedad_id (migración 2026.12.04m).
 * API: GET /fiscal/extractos/todos · GET /fiscal/extractos/fichero?clave= · POST /fiscal/extractos/subir
 * Textos: s_dictionary, contexto «ExtractosFiscales» (4 idiomas).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileCheck, Download, Upload, Landmark, Building2, FileUp, Trash2, Pencil, Check } from 'lucide-react';
import Button from '../../../components/UI/Button';
import SelectLista from '../../../components/UI/SelectLista';
import CampoFecha from '../../../components/UI/CampoFecha';
import { apiFetch, authHeaders } from '../../../services/api';
import { useTmTr } from '../../../contexts/TmTrContext';
import { formatTamano } from '../../../utils/format';
import {
  CabeceraPagina, Panel, CabeceraPanel, Campo, AvisoError, AvisoOk, Ayuda, SinDato, CLASE_INPUT,
  TablaTema, claseFila, TD, BotonFila, FilaVacia, VentanaModal,
} from '../../../components/UI/TemaPagina';

const fechaEs = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');
const periodo = (x) => (x.desde && x.hasta ? `${fechaEs(x.desde)} – ${fechaEs(x.hasta)}` : '');
// Bloque de cada fila: el piso de su cuenta o, si no es de ningún piso, su banco (05/12/2026).
const bloqueDe = (x) => (x.propiedad_id ? `p${x.propiedad_id}` : `b${x.banco}`);

export default function ExtractosFiscalesPage() {
  const { t } = useTmTr('ExtractosFiscales');
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [bajando, setBajando] = useState('');
  const [subida, setSubida] = useState(null);   // { crid, desde, hasta, fichero, bloque }
  const [subiendo, setSubiendo] = useState(false);
  const [cuentas, setCuentas] = useState([]);
  const [encima, setEncima] = useState(false);   // un fichero arrastrado sobre la zona de soltar
  const refFichero = useRef(null);
  const [aEliminar, setAEliminar] = useState(null);   // fila a quitar (08/12/2026)
  const [eliminando, setEliminando] = useState(false);
  const [leyendo, setLeyendo] = useState(false);       // leyendo el PDF elegido (09/12/2026)
  const [editar, setEditar] = useState(null);           // { fila, desde, hasta }: cambiar el periodo (09/12/2026)
  const [guardandoPer, setGuardandoPer] = useState(false);

  // El fichero, elegido con clic o arrastrado: solo PDF (05/12/2026).
  const ponerFichero = (f) => {
    if (!f) return;
    const esPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    if (!esPdf) { setError(t('solo_pdf', 'Solo se admiten ficheros PDF.')); return; }
    setError('');
    setSubida((s) => ({ ...s, fichero: f, lectura: null }));
    leerPdf(f);
  };
  // Al elegir el PDF se lee (09/12/2026, petición del usuario): periodo, cuenta y movimientos. Rellena lo que esté vacío.
  const leerPdf = async (f) => {
    setLeyendo(true);
    try {
      const fd = new FormData();
      fd.append('fichero', f);
      const r = await apiFetch('/fiscal/extractos/leer', { method: 'POST', headers: authHeaders(), body: fd });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      const d = b.data || {};
      setSubida((s) => (s && s.fichero === f ? {
        ...s,
        lectura: d,
        desde: d.desde || s.desde,
        hasta: d.hasta || s.hasta,
        crid: d.crid && (!s.bloque || s.bloque.crids.has(Number(d.crid))) ? String(d.crid) : s.crid,
      } : s));
    } catch (e) { setSubida((s) => (s ? { ...s, lectura: { error: e.message } } : s)); }
    finally { setLeyendo(false); }
  };
  const alSoltar = (e) => { e.preventDefault(); e.stopPropagation(); setEncima(false); ponerFichero(e.dataTransfer.files?.[0]); };
  const alArrastrar = (e) => { e.preventDefault(); e.stopPropagation(); if (!encima) setEncima(true); };

  const cargar = useCallback(async () => {
    setCargando(true); setError('');
    try {
      const [r, c] = await Promise.all([
        apiFetch('/fiscal/extractos/todos', { headers: authHeaders() }),
        apiFetch(`/fiscal/extractos?anio=${new Date().getFullYear()}`, { headers: authHeaders() }),
      ]);
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setFilas(b.data || []);
      // Las cuentas (para «+»): de la cobertura del año, que trae todas las cuentas del robot.
      const bc = await c.json().catch(() => ({}));
      setCuentas((bc.data?.cuentas || []).map((x) => ({ crid: x.crid, banco: x.banco, alias: x.alias, ultimos4: x.ultimos4 || '' })));
    } catch (e) { setError(e.message); }
    finally { setCargando(false); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  // Bloques: los pisos (por nombre) y después las cuentas sin piso, una por banco.
  const bloques = useMemo(() => {
    const mapa = new Map();
    for (const x of filas) {
      const id = bloqueDe(x);
      if (!mapa.has(id)) {
        mapa.set(id, {
          id,
          esPiso: Boolean(x.propiedad_id),
          titulo: x.propiedad_id ? `${x.propiedad_codigo} · ${x.propiedad_nombre}` : x.banco,
          // Pisos por su nombre («1.MIQUEL ROMEU», «2.SEVERO OCHOA»…, orden numérico) y después las cuentas sin piso, por banco.
          orden: x.propiedad_id ? (x.propiedad_nombre || x.propiedad_codigo) : x.banco,
          crids: new Set(),
          filas: [],
        });
      }
      const b = mapa.get(id);
      b.filas.push(x);
      b.crids.add(Number(x.crid));
    }
    // Primero los pisos y después las cuentas sin piso (el orden numérico no puede ir en un prefijo «0»/«1»:
    // juntaba «0» con «2.SEVERO OCHOA» y lo ponía detrás de los bancos).
    return [...mapa.values()].sort((a, b) => (Number(b.esPiso) - Number(a.esPiso)) || a.orden.localeCompare(b.orden, 'es', { numeric: true }));
  }, [filas]);

  const opcionesFiltro = [
    { value: 'todos', label: t('todos', 'Todos (agrupados por piso)') },
    ...bloques.map((b) => ({ value: b.id, label: b.esPiso ? b.titulo : `${t('sin_piso', 'Cuenta sin piso')}: ${b.titulo}` })),
  ];
  const visibles = filtro === 'todos' ? bloques : bloques.filter((b) => b.id === filtro);

  // Baja el fichero de R2 (a través del servidor) y lo guarda en el disco con su nombre.
  const descargar = async (x) => {
    setBajando(x.clave); setError('');
    try {
      const r = await apiFetch(`/fiscal/extractos/fichero?clave=${encodeURIComponent(x.clave)}`, { headers: authHeaders() });
      if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message || `Error ${r.status}`); }
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a');
      a.href = url; a.download = x.nombre;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { setError(e.message); }
    finally { setBajando(''); }
  };

  const abrirSubida = (bloque = null) => {
    setError(''); setAviso('');
    const opciones = bloque ? cuentas.filter((c) => bloque.crids.has(Number(c.crid))) : cuentas;
    setSubida({ crid: opciones.length === 1 ? String(opciones[0].crid) : '', desde: '', hasta: '', fichero: null, bloque });
  };
  const cuentasSubida = subida?.bloque ? cuentas.filter((c) => subida.bloque.crids.has(Number(c.crid))) : cuentas;

  const subir = async (ev) => {
    ev.preventDefault();
    if (!subida.crid || !subida.desde || !subida.hasta || !subida.fichero) { setError(t('faltan_datos', 'Indica la cuenta, las fechas y el fichero.')); return; }
    setSubiendo(true); setError('');
    try {
      const fd = new FormData();
      fd.append('crid', subida.crid); fd.append('desde', subida.desde); fd.append('hasta', subida.hasta); fd.append('fichero', subida.fichero);
      const r = await apiFetch('/fiscal/extractos/subir', { method: 'POST', headers: authHeaders(), body: fd });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setAviso(t('subido', 'Extracto guardado: {f}').replace('{f}', b.data?.nombre || ''));
      setSubida(null);
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setSubiendo(false); }
  };

  const tipo = (x) => t(`tipo_${x.tipo}`, x.tipo);

  // Repetidos (08/12/2026, petición del usuario): el mismo PDF (misma huella MD5) guardado más de una vez.
  const repetidos = useMemo(() => {
    const porHuella = new Map();
    for (const x of filas) if (x.huella) porHuella.set(x.huella, [...(porHuella.get(x.huella) || []), x]);
    const m = new Map();
    for (const lista of porHuella.values()) if (lista.length > 1) for (const x of lista) m.set(x.clave, lista.filter((y) => y.clave !== x.clave).map((y) => y.nombre));
    return m;
  }, [filas]);

  // Cambiar el periodo de un extracto guardado (09/12/2026): se renombra en R2 con las nuevas fechas.
  const guardarPeriodo = async (ev) => {
    ev.preventDefault();
    if (!editar.desde || !editar.hasta) { setError(t('faltan_fechas', 'Indica las dos fechas.')); return; }
    setGuardandoPer(true); setError('');
    try {
      const r = await apiFetch('/fiscal/extractos/periodo', {
        method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave: editar.fila.clave, desde: editar.desde, hasta: editar.hasta }),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setAviso(t('periodo_cambiado', 'Periodo cambiado: {f}').replace('{f}', b.data?.nombre || ''));
      setEditar(null);
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setGuardandoPer(false); }
  };

  // Quitar un extracto (08/12/2026): va a la papelera de R2 (se puede recuperar); el periodo vuelve a quedar pendiente.
  const eliminar = async () => {
    setEliminando(true); setError('');
    try {
      const r = await apiFetch(`/fiscal/extractos/fichero?clave=${encodeURIComponent(aEliminar.clave)}`, { method: 'DELETE', headers: authHeaders() });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setAviso(t('eliminado', 'Extracto eliminado (queda en la papelera de R2): {f}').replace('{f}', aEliminar.nombre));
      setAEliminar(null);
      await cargar();
    } catch (e) { setError(e.message); setAEliminar(null); }
    finally { setEliminando(false); }
  };
  const columnas = [
    { texto: '' }, { texto: t('col_fichero', 'Fichero') }, { texto: t('col_cuenta', 'Cuenta') }, { texto: t('col_periodo', 'Periodo') },
    { texto: t('col_tipo', 'Tipo') }, { texto: t('col_tamano', 'Tamaño'), derecha: true },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <CabeceraPagina icono={<FileCheck size={24} />} titulo={t('titulo', 'Extractos fiscales')}
        subtitulo={t('subtitulo', 'Los extractos del banco en PDF para Hacienda, por piso, del más reciente al más antiguo.')} />

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-widest">{t('piso', 'Piso')}</span>
          <SelectLista value={filtro} onChange={(v) => setFiltro(String(v))} ariaLabel={t('piso', 'Piso')}
            className={`${CLASE_INPUT} w-auto min-w-72 py-1.5 text-sm font-bold`} opciones={opcionesFiltro} />
        </label>
      </div>

      {!subida && <AvisoError>{error}</AvisoError>}
      <AvisoOk>{aviso}</AvisoOk>

      {cargando && <p className="py-10 text-center text-xs font-bold uppercase tracking-widest">{t('cargando', 'Cargando…')}</p>}
      {!cargando && !visibles.length && (
        <Panel className="p-5">
          <CabeceraPanel anadir={{ texto: t('anadir', 'Añadir un extracto'), onClick: () => abrirSubida(null) }} icono={<FileCheck size={20} />} titulo={t('titulo', 'Extractos fiscales')} />
          <p className="p-5 text-center text-sm font-bold">{t('vacio', 'No hay extractos guardados.')}</p>
        </Panel>
      )}

      {!cargando && visibles.map((b) => (
        <Panel key={b.id} className="overflow-hidden">
          <CabeceraPanel
            anadir={{ texto: `${t('anadir', 'Añadir un extracto')} · ${b.titulo}`, onClick: () => abrirSubida(b) }}
            icono={b.esPiso ? <Building2 size={20} /> : <Landmark size={20} />}
            titulo={b.esPiso ? b.titulo : `${t('sin_piso', 'Cuenta sin piso')}: ${b.titulo}`}
            contador={`${b.filas.length} ${t('extractos', 'extractos')}`}
          />
          <div className="p-3">
            <TablaTema columnas={columnas}>
              {b.filas.map((x, i) => (
                <tr key={x.clave} className={claseFila(i)}>
                  <td className={TD}>
                    <div className="flex items-center gap-1">
                      <BotonFila icono={<Download size={15} />} titulo={`${t('descargar', 'Descargar y guardar en el disco')}: ${x.nombre}`}
                        onClick={() => descargar(x)} disabled={bajando === x.clave} />
                      <BotonFila icono={<Pencil size={15} />} titulo={`${t('editar_periodo', 'Cambiar el periodo')}: ${x.nombre}`}
                        onClick={() => { setAviso(''); setError(''); setEditar({ fila: x, desde: x.desde || '', hasta: x.hasta || '' }); }} />
                      <BotonFila icono={<Trash2 size={15} />} titulo={`${t('eliminar', 'Eliminar')}: ${x.nombre}`} onClick={() => { setAviso(''); setAEliminar(x); }} />
                    </div>
                  </td>
                  <td className={`${TD} font-black tracking-tight select-text`}>
                    {x.nombre}
                    {repetidos.has(x.clave) && (
                      <span className="ml-2 font-bold" title={repetidos.get(x.clave).join(', ')}>
                        ⚠ {t('repetido', 'Repetido: el mismo PDF que')} {repetidos.get(x.clave).join(', ')}
                      </span>
                    )}
                  </td>
                  <td className={TD}>{`${x.banco} · ${x.alias}${x.ultimos4 ? ` ·${x.ultimos4}` : ''}`}</td>
                  <td className={`${TD} font-mono`}>{periodo(x) || <SinDato />}</td>
                  <td className={TD}>{tipo(x)}</td>
                  <td className={`${TD} text-right font-mono`}>{formatTamano(x.bytes)}</td>
                </tr>
              ))}
              {!b.filas.length && <FilaVacia columnas={6}>{t('vacio', 'No hay extractos guardados.')}</FilaVacia>}
            </TablaTema>
          </div>
        </Panel>
      ))}

      {editar && (
        <VentanaModal ancho="max-w-lg" icono={<Pencil size={20} />} titulo={t('editar_periodo', 'Cambiar el periodo')} onCerrar={() => !guardandoPer && setEditar(null)}>
          <form onSubmit={guardarPeriodo} className="mt-4 space-y-4">
            <AvisoError>{error}</AvisoError>
            <p className="text-sm select-text"><span className="font-black">{editar.fila.nombre}</span> · {editar.fila.banco} · {editar.fila.alias}</p>
            <div className="flex flex-wrap gap-4">
              <Campo etiqueta={t('desde', 'Desde')}><CampoFecha value={editar.desde} onChange={(e) => setEditar((s) => ({ ...s, desde: e.target.value }))} className={`${CLASE_INPUT} px-2 font-mono`} style={{ width: 'calc(10ch + 1.75rem)', minWidth: 0 }} /></Campo>
              <Campo etiqueta={t('hasta', 'Hasta')}><CampoFecha value={editar.hasta} onChange={(e) => setEditar((s) => ({ ...s, hasta: e.target.value }))} className={`${CLASE_INPUT} px-2 font-mono`} style={{ width: 'calc(10ch + 1.75rem)', minWidth: 0 }} /></Campo>
            </div>
            <Ayuda>{t('ayuda_periodo', 'El fichero se renombra con las nuevas fechas (mensual, trimestral o con sus fechas, como al subirlo).')}</Ayuda>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" disabled={guardandoPer} onClick={() => setEditar(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" loading={guardandoPer} leftIcon={<Check size={16} />}>{t('guardar', 'Guardar')}</Button>
            </div>
          </form>
        </VentanaModal>
      )}

      {aEliminar && (
        <VentanaModal ancho="max-w-lg" icono={<Trash2 size={20} />} titulo={t('eliminar_titulo', 'Eliminar extracto')} onCerrar={() => !eliminando && setAEliminar(null)}>
          <div className="mt-4 space-y-4">
            <p className="text-sm select-text"><span className="font-black">{aEliminar.nombre}</span> · {aEliminar.banco} · {aEliminar.alias} · {periodo(aEliminar)}</p>
            <p className="text-sm font-bold select-text">{t('eliminar_texto', 'Se mueve a la papelera de R2 (se puede recuperar) y ese periodo vuelve a salir como pendiente.')}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setAEliminar(null)} disabled={eliminando}>{t('cancelar', 'Cancelar')}</Button>
              <Button variant="danger" onClick={eliminar} disabled={eliminando} leftIcon={<Trash2 size={15} />}>{t('eliminar', 'Eliminar')}</Button>
            </div>
          </div>
        </VentanaModal>
      )}

      {subida && (
        <VentanaModal ancho="max-w-lg" icono={<Upload size={20} />} titulo={subida.bloque ? `${t('anadir', 'Añadir un extracto')} · ${subida.bloque.titulo}` : t('anadir', 'Añadir un extracto')}
          onCerrar={() => !subiendo && setSubida(null)}>
          <form onSubmit={subir} onDragOver={alArrastrar} onDrop={alSoltar} className="mt-4 space-y-4">
            <AvisoError>{error}</AvisoError>
            <Campo etiqueta={t('cuenta', 'Cuenta')}>
              <SelectLista value={subida.crid} onChange={(v) => setSubida((s) => ({ ...s, crid: String(v) }))} ariaLabel={t('cuenta', 'Cuenta')} className={CLASE_INPUT}
                opciones={[{ value: '', label: '—' }, ...cuentasSubida.map((c) => ({ value: String(c.crid), label: `${c.banco} · ${c.alias}${c.ultimos4 ? ` ·${c.ultimos4}` : ''}` }))]} />
            </Campo>
            <div className="flex flex-wrap gap-4">
              <Campo etiqueta={t('desde', 'Desde')}><CampoFecha value={subida.desde} onChange={(e) => setSubida((s) => ({ ...s, desde: e.target.value }))} className={`${CLASE_INPUT} px-2 font-mono`} style={{ width: 'calc(10ch + 1.75rem)', minWidth: 0 }} /></Campo>
              <Campo etiqueta={t('hasta', 'Hasta')}><CampoFecha value={subida.hasta} onChange={(e) => setSubida((s) => ({ ...s, hasta: e.target.value }))} className={`${CLASE_INPUT} px-2 font-mono`} style={{ width: 'calc(10ch + 1.75rem)', minWidth: 0 }} /></Campo>
            </div>
            <Campo etiqueta={t('fichero_pdf', 'Fichero PDF del extracto')}>
              <div role="button" tabIndex={0}
                onClick={() => refFichero.current?.click()}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); refFichero.current?.click(); } }}
                onDragEnter={alArrastrar} onDragOver={alArrastrar}
                onDragLeave={(e) => { e.preventDefault(); setEncima(false); }} onDrop={alSoltar}
                className={`${CLASE_INPUT} flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 border-2 border-dashed text-center ${encima ? 'border-primary bg-primary/20' : ''}`}>
                <FileUp size={28} />
                {subida.fichero ? (
                  <>
                    <span className="font-black select-text break-all">{subida.fichero.name}</span>
                    <span className="text-xs font-bold">{t('cambiar_fichero', 'Clic o arrastra otro para cambiarlo')}</span>
                  </>
                ) : (
                  <span className="text-sm font-bold">{encima ? t('soltar', 'Suelta el fichero aquí') : t('arrastrar', 'Arrastra aquí el PDF o haz clic para elegirlo')}</span>
                )}
                <input ref={refFichero} type="file" accept="application/pdf,.pdf" className="hidden"
                  onChange={(e) => { ponerFichero(e.target.files?.[0]); e.target.value = ''; }} />
              </div>
            </Campo>
            {leyendo && <p className="text-sm font-bold">{t('leyendo_pdf', 'Leyendo el PDF…')}</p>}
            {!leyendo && subida.lectura && (subida.lectura.error ? <AvisoError>{subida.lectura.error}</AvisoError> : (
              <div className="space-y-1 text-sm select-text">
                {subida.lectura.repetido && <p className="font-black">⚠ {t('ya_guardado', 'Ese PDF ya está guardado')}: {subida.lectura.repetido}</p>}
                {subida.lectura.aviso && <p className="font-bold">{subida.lectura.aviso}</p>}
                {subida.lectura.desde
                  ? <p className="font-bold">{t('periodo_leido', 'Periodo leído')}: {fechaEs(subida.lectura.desde)} – {fechaEs(subida.lectura.hasta)} ({subida.lectura.origen === 'texto' ? t('segun_extracto', 'según el extracto') : t('segun_movs', 'del primer al último movimiento: revísalo')})</p>
                  : !subida.lectura.aviso && <p className="font-bold">{t('sin_periodo', 'No se ha podido leer el periodo: ponlo a mano.')}</p>}
                {subida.lectura.cuenta ? <p>{t('cuenta_leida', 'Cuenta')}: {subida.lectura.cuenta}</p> : <p>{t('sin_cuenta', 'No se ha reconocido la cuenta (IBAN): elígela.')}</p>}
                {subida.lectura.movimientos > 0 && (
                  <p>
                    {subida.lectura.movimientos} {t('movimientos', 'movimientos')}
                    {subida.lectura.saldo_inicial != null && ` · ${t('saldo_ini', 'saldo inicial')} ${subida.lectura.saldo_inicial.toLocaleString('es-ES', { minimumFractionDigits: 2, useGrouping: 'always' })} €`}
                    {subida.lectura.saldo_final != null && ` · ${t('saldo_fin', 'saldo final')} ${subida.lectura.saldo_final.toLocaleString('es-ES', { minimumFractionDigits: 2, useGrouping: 'always' })} €`}
                    {subida.lectura.cuadra === false && <span className="ml-1 font-black">⚠ {t('no_cuadra', 'los saldos no cuadran')}</span>}
                  </p>
                )}
              </div>
            ))}
            <Ayuda>{t('ayuda_subir', 'Un mes entero se guarda como extracto mensual; un trimestre entero, como trimestral; otro periodo, con sus fechas. Así cuenta también en Fiscalidad ▸ Extractos bancarios.')}</Ayuda>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" disabled={subiendo} onClick={() => setSubida(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" loading={subiendo} leftIcon={<Upload size={16} />}>{t('subir', 'Subir')}</Button>
            </div>
          </form>
        </VentanaModal>
      )}
    </div>
  );
}
