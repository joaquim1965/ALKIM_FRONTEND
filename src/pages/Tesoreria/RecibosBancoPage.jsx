/**
 * Tesorería ▸ Recibos a descargar (23/12/2026, petición del usuario).
 *
 * Los movimientos marcados en Conciliaciones («Ver recibos») de los que hay que sacar el recibo del banco (IBI, tasas…),
 * agrupados por banco y cuenta. Por banco, «Descargar los de este banco» (su robot); por recibo, «Subir PDF» si el
 * banco no deja. Con el PDF: dónde se guarda (piso o entidad y carpeta de Facturas, ya propuesto) y «Guardar y
 * conciliar», que lo sube, lee sus datos y concilia el movimiento con él. Lógica: BACKEND services/recibosBanco.js.
 * Textos: s_dictionary, contexto «RecibosBanco» (migración 2026.12.23d).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileDown, Upload, Eye, Trash2, Download } from 'lucide-react';
import { Button, Spinner } from '../../components/UI';
import Toggle from '../../components/UI/Toggle';
import { CabeceraPagina, AvisoError, Ayuda, Recuadro, BotonFila } from '../../components/UI/TemaPagina';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte, formatFechaCorta } from '../../utils/format';

const pedir = async (ruta, opciones = {}) => {
  const conJson = typeof opciones.body === 'string';
  const r = await apiFetch(ruta, { ...opciones, headers: { ...authHeaders(), ...(conJson ? { 'Content-Type': 'application/json' } : {}) } });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok || datos.success === false) throw Object.assign(new Error(datos.message || 'No se pudo completar la operación.'), { code: datos.code });
  return datos;
};

export default function RecibosBancoPage() {
  const { t } = useTmTr('RecibosBanco');
  const [recibos, setRecibos] = useState(null);
  const [todos, setTodos] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [pisos, setPisos] = useState([]);
  const [entidades, setEntidades] = useState([]);
  const [carpetas, setCarpetas] = useState({ im_property: [], m_company: [] });
  const [robots, setRobots] = useState({});   // banco_id → estado de la descarga
  // «Ver descarga» Sí/No (26/12/2026, petición del usuario): Sí = el navegador del banco a la vista mientras baja los
  // recibos; No = solo el popup de descargas. Por defecto No; se recuerda en este navegador.
  const [verDescarga, setVerDescarga] = useState(() => { try { return localStorage.getItem('recibos.verDescarga') === '1'; } catch { return false; } });
  const cambiarVerDescarga = (v) => { setVerDescarga(v); try { localStorage.setItem('recibos.verDescarga', v ? '1' : '0'); } catch { /* sin almacenamiento */ } };

  const cargar = useCallback(() => {
    pedir(`/recibos-banco${todos ? '?todos=1' : ''}`).then((r) => setRecibos(r.recibos || [])).catch((e) => { setError(e.message); setRecibos([]); });
  }, [todos]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    pedir('/beneficio/opciones').then((r) => setPisos(r.propiedades || [])).catch(() => setPisos([]));
    pedir('/companies/mine').then((r) => setEntidades((r.data || []).filter((e) => e.tipo !== 'PERSONAL'))).catch(() => setEntidades([]));
    Promise.all(['im_property', 'm_company'].map((tabla) => pedir(`/recibos-banco/carpetas?tabla=${tabla}`).then((r) => [tabla, r.carpetas || []]).catch(() => [tabla, []])))
      .then((pares) => setCarpetas(Object.fromEntries(pares)));
  }, []);

  // Por banco y cuenta.
  const grupos = useMemo(() => {
    const m = new Map();
    for (const r of recibos || []) {
      const k = r.banco_id || 0;
      if (!m.has(k)) m.set(k, { banco_id: r.banco_id, banco: r.banco || '—', items: [] });
      m.get(k).items.push(r);
    }
    return [...m.values()];
  }, [recibos]);

  // Descarga en marcha: se mira cada 3 s.
  useEffect(() => {
    const vivos = Object.entries(robots).filter(([, e]) => e && !e.terminado);
    if (!vivos.length) return undefined;
    const reloj = setTimeout(async () => {
      for (const [banco] of vivos) {
        try { const r = await pedir(`/recibos-banco/banco/${banco}/estado`); setRobots((x) => ({ ...x, [banco]: r })); if (r.terminado) cargar(); } catch { /* sigue */ } // eslint-disable-line no-await-in-loop
      }
    }, 3000);
    return () => clearTimeout(reloj);
  }, [robots, cargar]);

  const accion = async (fn, ok) => {
    setError(''); setAviso('');
    try { await fn(); if (ok) setAviso(ok); cargar(); } catch (e) { setError(e.message); }
  };
  const descargarBanco = (bancoId) => accion(async () => {
    const r = await pedir(`/recibos-banco/banco/${bancoId}/descargar`, { method: 'POST', body: JSON.stringify({ ver: verDescarga }) });
    setRobots((x) => ({ ...x, [bancoId]: r }));
  });
  // Papelera (25/12/2026): quita el recibo de la lista, borra su PDF descargado y desmarca el movimiento en
  // Conciliaciones. Se dice qué ha pasado (antes no se veía nada y parecía que no hacía nada).
  const quitar = (r) => accion(() => pedir(`/recibos-banco/movimiento/${r.movimiento_id}`, { method: 'PUT', body: JSON.stringify({ marcado: false }) }),
    t('quitado', 'Quitado de la lista: se borra el PDF descargado y el movimiento deja de estar marcado.'));
  const subir = (r, fichero) => accion(async () => {
    const fd = new FormData(); fd.append('pdf', fichero);
    await pedir(`/recibos-banco/${r.id}/pdf`, { method: 'POST', body: fd });
  });
  const verPdf = async (r) => {
    const ventana = window.open('', '_blank');
    try {
      const res = await apiFetch(`/recibos-banco/${r.id}/pdf`, { headers: authHeaders() });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'No se pudo abrir el PDF.');
      const url = URL.createObjectURL(await res.blob());
      if (ventana) ventana.location.href = url; else window.open(url, '_blank', 'noopener');
    } catch (e) { if (ventana) ventana.close(); setError(e.message); }
  };
  const cambiarDestino = (r, cambios) => accion(() => pedir(`/recibos-banco/${r.id}/destino`, {
    method: 'PATCH', body: JSON.stringify({ destino_tabla: r.destino_tabla, destino_id: r.destino_id, categoria_id: r.categoria_id, ...cambios }),
  }));
  const guardar = (r) => accion(() => pedir(`/recibos-banco/${r.id}/guardar`, { method: 'POST' }), t('guardado', 'Guardado y conciliado.'));

  const verGuardados = <Toggle label={t('ver_guardados', 'Ver también los guardados')} checked={todos} onChange={setTodos} />;
  return (
    <div className="space-y-3 p-6 text-on-background">
      <CabeceraPagina icono={<FileDown size={22} />} titulo={t('titulo', 'Recibos a descargar')} subtitulo={t('subtitulo', 'Recibos del banco (IBI, tasas…) de los movimientos marcados')} />
      {/* 24/12/2026 (petición del usuario): el interruptor va en la fila del primer banco, tras su botón; solo si no hay
          ningún banco va suelto. */}
      {!grupos.length && <div className="flex">{verGuardados}</div>}
      <AvisoError>{error}</AvisoError>
      {aviso && <p role="status" className="select-text font-bold">{aviso}</p>}
      {recibos == null && <Spinner />}
      {recibos && !recibos.length && <p className="select-text font-bold">{t('vacio', 'No hay recibos en la lista. Márcalos en Conciliaciones con «Ver recibos».')}</p>}
      {grupos.map((g, i) => (
        <section key={g.banco_id || 'x'} className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="select-text text-lg font-black">{g.banco} ({g.items.length})</h2>
            {g.banco_id && (
              <Button size="sm" variant="primary" leftIcon={<Download size={14} />} onClick={() => descargarBanco(g.banco_id)}
                disabled={robots[g.banco_id] && !robots[g.banco_id].terminado}>
                {t('descargar_banco', 'Descargar los de este banco')}
              </Button>
            )}
            {g.banco_id && <Toggle label={t('ver_descarga', 'Ver descarga')} checked={verDescarga} onChange={cambiarVerDescarga} />}
            {robots[g.banco_id]?.mensaje && (
              <span className="flex items-center gap-2 select-text text-sm font-bold">{!robots[g.banco_id].terminado && <Spinner />}{robots[g.banco_id].mensaje}</span>
            )}
            {i === 0 && verGuardados}
          </div>
          {g.items.map((r) => (
            <Recibo key={r.id} r={r} t={t} pisos={pisos} entidades={entidades} carpetas={carpetas}
              onQuitar={() => quitar(r)} onSubir={(f) => subir(r, f)} onVer={() => verPdf(r)} onDestino={(c) => cambiarDestino(r, c)} onGuardar={() => guardar(r)} />
          ))}
        </section>
      ))}
    </div>
  );
}

function Recibo({ r, t, pisos, entidades, carpetas, onQuitar, onSubir, onVer, onDestino, onGuardar }) {
  const entrada = useRef(null);
  const [encima, setEncima] = useState(false);   // arrastrando un archivo sobre el recuadro
  const guardado = r.estado === 'GUARDADO';
  // Soltar un PDF en el recuadro (23/12/2026, petición del usuario): se sube como al elegirlo.
  const soltar = (e) => {
    e.preventDefault(); setEncima(false);
    const f = [...(e.dataTransfer?.files || [])].find((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name));
    if (f) onSubir(f);
  };
  const lista = carpetas[r.destino_tabla] || [];
  return (
    <Recuadro className="w-fit max-w-full space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="select-text text-sm">
          <p className="font-black">
            {formatFechaCorta(r.fecha)} · <span className="font-mono">{formatImporte(r.importe)}</span> · {r.cuenta_alias}
          </p>
          <p>{r.concepto_bancario}</p>
          <p className="mt-1 font-bold">
            {r.estado === 'ERROR' ? '⚠ ' : ''}{t(`est_${r.estado}`, r.estado)}{r.error ? `: ${r.error}` : ''}{r.nombre_pdf ? ` · ${r.nombre_pdf}` : ''}
          </p>
        </div>
      </div>
      {/* Una sola fila (23/12/2026, petición del usuario): Ver PDF · Subir o arrastrar · recuadro para soltar el PDF
          (alto, casi el doble de una línea; también se pulsa para elegirlo) · quitar de la lista.
          24/12/2026: el recuadro ocupa 1/3 del ancho, no todo lo que sobra. */}
      {!guardado && (
        <div className="flex flex-wrap items-center gap-2">
          {r.tiene_pdf && <BotonFila icono={<Eye size={14} />} texto={t('ver_pdf', 'Ver el PDF')} onClick={onVer} />}
          <BotonFila icono={<Upload size={14} />} texto={t('subir_arrastrar_pdf', 'Subir o arrastrar PDF')} onClick={() => entrada.current?.click()} />
          <input ref={entrada} type="file" accept="application/pdf,.pdf" className="hidden" aria-label={t('subir_pdf', 'Subir PDF')}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onSubir(f); }} />
          <div role="button" tabIndex={0} onClick={() => entrada.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); entrada.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)} onDrop={soltar}
            aria-label={t('soltar_pdf', 'Arrastra aquí el PDF del recibo o pulsa para elegirlo')}
            className={`flex min-h-[3.25rem] w-[26rem] max-w-full flex-none cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-white px-4 text-sm font-bold ${encima ? 'bg-surface-hover' : ''}`}>
            <Upload size={16} aria-hidden="true" />
            <span className="select-text">{r.tiene_pdf ? t('soltar_pdf_otro', 'Arrastra aquí otro PDF para cambiarlo, o pulsa para elegirlo') : t('soltar_pdf', 'Arrastra aquí el PDF del recibo o pulsa para elegirlo')}</span>
          </div>
          <BotonFila icono={<Trash2 size={14} />} titulo={t('quitar2', 'Quitar de la lista (borra el PDF descargado y desmarca el movimiento)')} onClick={onQuitar} />
        </div>
      )}
      {!guardado && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('destino', 'Se guarda en')}</span>
            <select className="input-base w-auto py-1.5 text-sm" value={`${r.destino_tabla}:${r.destino_id}`}
              onChange={(e) => { const [tabla, id] = e.target.value.split(':'); onDestino({ destino_tabla: tabla, destino_id: Number(id), categoria_id: null }); }}>
              <optgroup label={t('piso', 'Piso')}>
                {pisos.map((p) => <option key={`p${p.id}`} value={`im_property:${p.id}`}>{p.nombre}</option>)}
              </optgroup>
              <optgroup label={t('entidad', 'Entidad')}>
                {entidades.map((e) => <option key={`e${e.id}`} value={`m_company:${e.id}`}>{e.nombre}</option>)}
              </optgroup>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('carpeta', 'Carpeta')}</span>
            <select className="input-base w-auto py-1.5 text-sm" value={r.categoria_id || ''} onChange={(e) => onDestino({ categoria_id: Number(e.target.value) || null })}>
              <option value="">—</option>
              {lista.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
          {/* Activo (azul) solo con el PDF puesto o descargado y la carpeta; si no, apagado en gris del tema (26/12/2026). */}
          <Button size="sm" variant={r.tiene_pdf && r.categoria_id ? 'primary' : 'secondary'} disabled={!r.tiene_pdf || !r.categoria_id} onClick={onGuardar}>{t('guardar', 'Guardar y conciliar')}</Button>
          {/* Por qué no se puede guardar (23/12/2026: el botón apagado no decía nada). */}
          {r.tiene_pdf && !r.categoria_id && <span className="select-text pb-1 text-sm font-bold">⚠ {t('falta_carpeta', 'Elige la carpeta donde se guarda.')}</span>}
        </div>
      )}
      {!r.tiene_pdf && !guardado && <Ayuda className="select-text">{t('sin_pdf', 'Falta el PDF: descárgalo con el robot del banco o súbelo.')}</Ayuda>}
    </Recuadro>
  );
}
