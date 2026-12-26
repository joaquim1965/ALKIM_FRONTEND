/**
 * VisorFactura — ver y corregir una factura con sus datos para Hacienda (27-28/10/2026, petición del usuario).
 *
 * Pantalla casi completa, como el visor de archivos:
 *   - arriba a la IZQUIERDA, la X para cerrar (también Esc).
 *   - columna izquierda: los datos para Hacienda EDITABLES (tipo, fecha, año, emisor, NIF, nº,
 *     dirección, concepto, base, % IVA, IVA, total) + «Guardar», «Leer datos (PDF / IA)» y «Descargar».
 *   - parte central, grande: la factura (PDF, foto, Word/Excel).
 * Si se ha cambiado algo y se cierra: «Se han modificado datos del documento. ¿Guardar cambios?»
 * con Aceptar (elegido: Intro guarda y sale) y Cancelar (sale sin guardar).
 *
 * API: GET /propiedades/:id/facturas · PUT /propiedades/:id/facturas/:archivo · GET /files/:id/contenido
 */
import React, { useEffect, useRef, useState } from 'react';
import { importeATexto, textoAImporte } from '../../utils/format';
import { createPortal } from 'react-dom';
import { useTituloConRastro } from '../../contexts/RastroFicha';
import { X, Download, ScanText, FileText, Check, FolderInput, ArrowLeftRight } from 'lucide-react';
import Button from '../UI/Button';
import CampoFecha from '../UI/CampoFecha';
import { VistaOffice, esOffice } from './VisorOffice';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { MICRO, CLASE_INPUT, AvisoError } from '../UI/TemaPagina';
import CampoCasillaIrpf from './CampoCasillaIrpf';
import Confirmar from './Confirmar';
import ExploradorDocumentos from './ExploradorDocumentos';
import { useLadosCambiados } from '../../hooks/useLadosCambiados';
import { useStore } from '../../hooks/useStore';

// Nombre del archivo sin la extensión (28/10/2026): se edita aquí; la extensión no.
const sinExt = (n) => String(n || '').replace(/\.[^.]+$/, '');
const extDe = (a) => String(a.extension || (/\.([^.]+)$/.exec(a.nombre_original || '') || [])[1] || '').toLowerCase();
const esImagen = (a) => /^image\//.test(a.tipo_mime || '');
const esPdf = (a) => String(a.extension || '').toLowerCase() === 'pdf' || a.tipo_mime === 'application/pdf';
const VACIO = { nombre: '', tipo_hacienda: '', fecha: '', ejercicio: '', emisor_nombre: '', emisor_nif: '', numero_factura: '', direccion: '', concepto: '', base: '', tipo_iva: '', iva: '', total: '', intereses: '', capital: '', comisiones: '', casilla_irpf: '' };
// Hipoteca (10/12/2026): intereses, capital y comisiones (total pagado = intereses + capital + comisiones).
const IMPORTES = ['base', 'iva', 'total', 'intereses', 'capital', 'comisiones'];
/** Base + IVA − total (28/10/2026): null si falta alguno; si pasa de 2 céntimos, la factura no cuadra. */
export const descuadreDe = (base, iva, total) => (base == null || iva == null || total == null ? null : Math.round((base + iva - total) * 100) / 100);
const fmt = (n) => Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });

// Importes con coma y punto de millares (utils/format.js, 09/12/2026): BBDD → campo y campo → servidor.
const aTexto = (k, v) => (v == null ? '' : IMPORTES.includes(k) ? importeATexto(v) : k === 'tipo_iva' ? String(v).replace('.', ',') : String(v));
const aNumero = (v) => textoAImporte(v);

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), 'Content-Type': 'application/json' } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : (b.message || `Error ${r.status}`));
  return b;
}

/** Etiqueta + campo. Fuera del componente: si no, cada tecla volvería a crear el campo y se perdería el foco. */
function Fila({ etiqueta, children }) {
  return (
    <label className="block space-y-1">
      <span className={`block ${MICRO}`}>{etiqueta}</span>
      {children}
    </label>
  );
}

// Confirmar está en ./Confirmar.jsx (11/12/2026); se vuelve a exportar desde aquí para quien ya lo importaba.
export { Confirmar };

export default function VisorFactura({ archivo, propiedadId, tiposHacienda = [], nombreHacienda, onCerrar, onDatos, onDescargar, onGuardado, soloLectura = false, casillaCarpeta = '' }) {
  const { t } = useTmTr('FacturaHacienda');
  const { t: td } = useTmTr('Documentos');
  const [original, setOriginal] = useState(null);  // valores al abrir (o tras guardar)
  const [form, setForm] = useState(null);
  const [fichero, setFichero] = useState(null);    // { url, blob } | { error }
  const [preguntar, setPreguntar] = useState(false);
  // Casilla IRPF propia (11/12/2026): está en el documento (s_files.casilla_irpf), no en los datos para Hacienda.
  const casillaDoc = archivo.factura_casilla_irpf || archivo.casilla_irpf || '';
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [forzar, setForzar] = useState(false);
  const [titulo, setTitulo] = useState(archivo.nombre_original);   // cambia si se renombra
  const tituloConRastro = useTituloConRastro(titulo);   // propiedad › pestaña › nombre (01/12/2026)
  // Intercambiar datos y documento de lado (24/12/2026, petición del usuario): se recuerda por usuario.
  const [cambiados, alternarLados] = useLadosCambiados('visor-factura');
  // Asistente (24/12/2026): con el visor abierto, «este documento» es este.
  const setFilaAsistente = useStore((x) => x.setFilaAsistente);
  useEffect(() => {
    const antes = useStore.getState().filaAsistente;   // al cerrar, vuelve la fila de la pantalla de debajo
    setFilaAsistente({ tipo: 'documento', id: archivo.id, texto: `Documento ${archivo.nombre_original || ''} (archivo_id ${archivo.id})` });
    return () => setFilaAsistente(antes);
  }, [archivo.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // «Mover» a otro piso o entidad (24/12/2026, petición del usuario): explorador → aviso → mover.
  const [moviendo, setMoviendo] = useState(null);   // null | { paso: 'elegir' } | { paso: 'confirmar', destino, aviso } | { paso: 'hecho', texto }
  const origen = String(propiedadId || '').startsWith('entidad/') ? { tabla: 'm_company', id: Number(String(propiedadId).split('/')[1]) } : { tabla: 'im_property', id: Number(propiedadId) };
  const elegirDestino = async (destino) => {
    try {
      const r = await apiFetch(`/files/${archivo.id}/mover?tabla=${destino.tabla}&objeto_id=${destino.id}`, { headers: authHeaders() });
      const aviso = await r.json().catch(() => ({}));
      if (!r.ok || aviso.success === false) throw new Error(aviso.message || `Error ${r.status}`);
      setMoviendo({ paso: 'confirmar', destino, aviso });
    } catch (e) { setError(e.message); setMoviendo(null); }
  };
  const moverYa = async () => {
    const { destino } = moviendo;
    try {
      const r = await apiFetch(`/files/${archivo.id}/mover`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ tabla: destino.tabla, objeto_id: destino.id, categoria_id: destino.carpeta }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || b.success === false) throw new Error(b.message || `Error ${r.status}`);
      setMoviendo(null);
      onCerrar();   // la lista de donde estaba se vuelve a cargar al cerrar
    } catch (e) { setError(e.message); setMoviendo(null); }
  };

  const cambiado = Boolean(form && original && Object.keys(VACIO).some((k) => String(form[k] ?? '') !== String(original[k] ?? '')));

  useEffect(() => {
    let vivo = true;
    apiFetch(`/propiedades/${propiedadId}/facturas`, { headers: authHeaders() }).then((r) => r.json())
      .then((b) => {
        if (!vivo) return;
        const d = (b.data || []).find((x) => Number(x.archivo_id) === Number(archivo.id)) || {};
        const v = { ...VACIO, ...Object.fromEntries(Object.keys(VACIO).map((k) => [k, aTexto(k, d[k])])), tipo_hacienda: archivo.tipo_hacienda || '', nombre: sinExt(archivo.nombre_original), casilla_irpf: casillaDoc };
        setOriginal(v); setForm(v);
      })
      .catch(() => { if (vivo) { const v = { ...VACIO, tipo_hacienda: archivo.tipo_hacienda || '', nombre: sinExt(archivo.nombre_original), casilla_irpf: casillaDoc }; setOriginal(v); setForm(v); } });
    let url = null;
    (async () => {
      try {
        const r = await apiFetch(`/files/${archivo.id}/contenido${esImagen(archivo) ? '' : '?para=compartir'}`, { headers: authHeaders() });
        if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message || `Error ${r.status}`); }
        const blob = await r.blob();
        url = URL.createObjectURL(blob);
        if (vivo) setFichero({ url, blob });
      } catch (e) { if (vivo) setFichero({ error: e.message }); }
    })();
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [archivo.id, propiedadId]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Gastos de la hipoteca» (10/12/2026, petición del usuario): sin base ni IVA; desglose de lo pagado.
  const esHipoteca = archivo.categoria_codigo === 'FACT_HIPOTECA' || Boolean(original && (original.intereses !== '' || original.capital !== ''));
  const partesHip = form ? [form.intereses, form.capital, form.comisiones].map(aNumero) : [];
  const sumaHip = Math.round(partesHip.reduce((a, x) => a + (x || 0), 0) * 100) / 100;
  const dif = !form ? null : esHipoteca
    ? (partesHip.some((x) => x != null) && aNumero(form.total) != null ? Math.round((sumaHip - aNumero(form.total)) * 100) / 100 : null)
    : descuadreDe(aNumero(form.base), aNumero(form.iva), aNumero(form.total));
  const descuadra = dif != null && Math.abs(dif) > 0.02;
  // ¿Solo ha cambiado el nombre o la casilla IRPF (datos del documento)? Entonces solo se guarda eso, sin pedir total ni tipo.
  const soloNombre = Boolean(form && original) && Object.keys(VACIO).filter((k) => !['nombre', 'casilla_irpf'].includes(k)).every((k) => String(form[k] ?? '') === String(original[k] ?? ''));
  // Datos del documento (nombre y casilla IRPF) con PATCH /files/:id, si han cambiado.
  const guardarDocumento = async () => {
    const cuerpoDoc = {};
    const nombre = String(form.nombre || '').trim();
    if (nombre && nombre !== original.nombre) cuerpoDoc.nombre = nombre;
    if (String(form.casilla_irpf || '') !== String(original.casilla_irpf || '')) cuerpoDoc.casilla_irpf = form.casilla_irpf || null;
    if (!Object.keys(cuerpoDoc).length) return;
    await pedir(`/files/${archivo.id}`, { method: 'PATCH', body: JSON.stringify(cuerpoDoc) });
    if (cuerpoDoc.nombre) setTitulo(`${nombre}${extDe(archivo) ? `.${extDe(archivo)}` : ''}`);
  };
  const guardar = async (igualmente = false) => {
    if (soloNombre) {
      setGuardando(true); setError(''); setAviso('');
      try {
        await guardarDocumento();
        setOriginal(form); setAviso(t('fh_guardado', 'Datos guardados.')); onGuardado?.();
        return true;
      } catch (e) { setError(e.message); return false; }
      finally { setGuardando(false); }
    }
    if (aNumero(form.total) == null) { setError(t('fh_falta_total_visor', 'Falta el importe total.')); return false; }
    // Comprobación (28/10/2026): base imponible + IVA = importe total.
    if (descuadra && !igualmente) { setForzar(true); setError(''); return false; }
    setGuardando(true); setError(''); setAviso('');
    try {
      const cuerpo = {
        ...form, base: aNumero(form.base), iva: aNumero(form.iva), total: aNumero(form.total), tipo_iva: aNumero(form.tipo_iva),
        intereses: aNumero(form.intereses), capital: aNumero(form.capital), comisiones: aNumero(form.comisiones),
        // El ejercicio es un dato independiente de la fecha. Si el usuario lo
        // borra debe guardarse como null y no reconstruirse al volver a abrir.
        ejercicio: form.ejercicio ? Number(form.ejercicio) : null,
      };
      // Nombre del archivo (28/10/2026) y casilla IRPF (11/12/2026): datos del documento, si han cambiado.
      await guardarDocumento();
      delete cuerpo.nombre; delete cuerpo.casilla_irpf;
      await pedir(`/propiedades/${propiedadId}/facturas/${archivo.id}`, { method: 'PUT', body: JSON.stringify(cuerpo) });
      setOriginal(form); setForzar(false);
      setAviso(t('fh_guardado', 'Datos guardados.'));
      onGuardado?.();
      return true;
    } catch (e) { setError(e.message); return false; }
    finally { setGuardando(false); }
  };

  // Cerrar: si hay cambios, se pregunta antes.
  const pedirCierre = () => { if (cambiado && !soloLectura) setPreguntar(true); else onCerrar(); };
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape' && !preguntar) { e.preventDefault(); pedirCierre(); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  const f = (k) => ({
    value: form?.[k] ?? '', onChange: (e) => setForm((x) => ({ ...x, [k]: e.target.value })), disabled: soloLectura || guardando,
    // Al salir de un importe se deja con coma y punto de millares («1.234,56»); si no es un número, se deja como está.
    ...(IMPORTES.includes(k) ? { onBlur: () => setForm((x) => (textoAImporte(x?.[k]) == null ? x : { ...x, [k]: importeATexto(textoAImporte(x[k])) })) } : {}),
  });

  let centro;
  if (!fichero) centro = <p className={MICRO}>{t('fh_leyendo', 'Cargando…')}</p>;
  else if (fichero.error) centro = <p className="text-base font-bold">{fichero.error}</p>;
  else if (esImagen(archivo)) centro = <img src={fichero.url} alt={archivo.nombre_original} className="max-h-full max-w-full rounded-xl object-contain" />;
  else if (esPdf(archivo)) centro = <iframe src={fichero.url} title={archivo.nombre_original} className="h-full w-full rounded-xl border border-border bg-surface1" />;
  else if (esOffice(archivo)) {
    centro = (
      <div className="custom-scrollbar h-full w-full overflow-y-auto rounded-xl border border-border bg-surface1 p-6 text-on-surface1">
        <VistaOffice blob={fichero.blob} extension={archivo.extension} t={td} />
      </div>
    );
  } else {
    centro = (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface1 p-8 text-on-surface1">
        <FileText size={48} />
        <Button type="button" leftIcon={<Download size={16} />} onClick={() => onDescargar(archivo)}>{td('descargar', 'Descargar')}</Button>
      </div>
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col bg-modal-backdrop text-on-background" role="dialog" aria-modal="true" aria-label={archivo.nombre_original}>
      {/* Cabecera: la X arriba a la IZQUIERDA (28/10/2026). */}
      <div className="flex items-center gap-3 border-b border-border bg-surface2 px-4 py-3 text-on-surface2">
        <button type="button" onClick={pedirCierre} title={`${td('cerrar', 'Cerrar')} (Esc)`} aria-label={td('cerrar', 'Cerrar')}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 border-border bg-surface1 text-on-surface1 transition-colors hover:bg-surface-hover hover:text-on-surface-hover"><X size={24} /></button>
        <span className="min-w-0 flex-1 truncate text-lg font-black">{tituloConRastro}</span>
        <button type="button" onClick={alternarLados} title={td('cambiar_lados', 'Intercambiar los lados')} aria-label={td('cambiar_lados', 'Intercambiar los lados')}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-border bg-surface1 text-on-surface1 transition-colors hover:bg-surface-hover hover:text-on-surface-hover"><ArrowLeftRight size={20} /></button>
      </div>
      <div className={`flex min-h-0 flex-1 flex-col gap-3 p-3 ${cambiados ? 'md:flex-row-reverse' : 'md:flex-row'}`}>
        {/* Izquierda: los datos, editables */}
        <aside className="custom-scrollbar w-full shrink-0 space-y-3 overflow-y-auto rounded-2xl border border-border bg-surface1 p-4 text-on-surface1 md:w-96">
          {/* X arriba a la derecha del recuadro de datos (04/11/2026, petición del usuario): cierra la
              vista y vuelve a la pantalla anterior (si hay cambios sin guardar, lo pregunta). */}
          <div className="sticky top-0 z-10 -mb-2 flex justify-end">
            <button type="button" onClick={pedirCierre} title={`${td('cerrar', 'Cerrar')} (Esc)`} aria-label={td('cerrar', 'Cerrar')}
              className="grid h-9 w-9 place-items-center rounded-full border-2 border-border bg-surface1 text-on-surface1 transition-colors hover:bg-surface-hover hover:text-on-surface-hover"><X size={18} /></button>
          </div>
          {!form ? <p className={MICRO}>{t('fh_leyendo', 'Cargando…')}</p> : (<>
            <Fila etiqueta={td('nombre_archivo', 'Nombre del archivo')}>
              <div className="flex items-center gap-2">
                <input maxLength={190} {...f('nombre')} className={CLASE_INPUT} />
                {extDe(archivo) && <span className="shrink-0 select-none rounded-lg border border-border bg-surface2 px-3 py-2 font-mono text-sm font-bold text-on-surface2">.{extDe(archivo)}</span>}
              </div>
            </Fila>
            {/* El tipo lo define la carpeta del documento (09/12/2026): solo se muestra. */}
            <Fila etiqueta={td('tipo_hacienda', 'Tipo para Hacienda')}>
              <p className="select-text px-1 py-2 font-bold">{form.tipo_hacienda ? nombreHacienda(form.tipo_hacienda) : td('hacienda_por_carpeta', 'Lo define la carpeta del documento.')}</p>
            </Fila>
            {/* Casilla IRPF (11/12/2026, petición del usuario): por defecto, la de su carpeta (más suave); si se elige
                una, manda sobre la de la carpeta. Solo en gastos corrientes. Cada cambio se confirma; se guarda con «Guardar». */}
            {form.tipo_hacienda === 'GASTO_CORRIENTE' && (
              <Fila etiqueta={t('casilla_irpf', 'Casilla IRPF')}>
                <CampoCasillaIrpf valor={form.casilla_irpf || ''} carpeta={casillaCarpeta} disabled={soloLectura || guardando} t={td}
                  onCambiar={(v) => setForm((x) => ({ ...x, casilla_irpf: v }))} />
              </Fila>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Fila etiqueta={t('fh_fecha', 'Fecha')}>
                <CampoFecha value={form.fecha} disabled={soloLectura || guardando}
                  onChange={(e) => { const v = e.target.value; setForm((x) => ({ ...x, fecha: v, ejercicio: x.ejercicio && x.ejercicio === String(x.fecha || '').slice(0, 4) && v ? v.slice(0, 4) : x.ejercicio })); }}
                  className={CLASE_INPUT} />
              </Fila>
              <Fila etiqueta={t('fh_ejercicio', 'Año (ejercicio)')}><input type="number" min="1990" max="2100" {...f('ejercicio')} className={`${CLASE_INPUT} font-mono`} /></Fila>
            </div>
            <Fila etiqueta={t('fh_emisor', 'Emisor (nombre)')}><input maxLength={200} {...f('emisor_nombre')} className={CLASE_INPUT} /></Fila>
            <div className="grid grid-cols-2 gap-3">
              <Fila etiqueta={t('fh_nif', 'NIF del emisor')}><input maxLength={20} {...f('emisor_nif')} className={`${CLASE_INPUT} font-mono`} /></Fila>
              <Fila etiqueta={t('fh_numero', 'Nº de factura')}><input maxLength={60} {...f('numero_factura')} className={`${CLASE_INPUT} font-mono`} /></Fila>
            </div>
            <Fila etiqueta={t('fh_direccion', 'Dirección')}><input maxLength={255} {...f('direccion')} className={CLASE_INPUT} /></Fila>
            <Fila etiqueta={t('fh_concepto', 'Concepto')}><input maxLength={255} {...f('concepto')} className={CLASE_INPUT} /></Fila>
            {esHipoteca ? (
            <div className="grid grid-cols-2 gap-3">
              <Fila etiqueta={t('fh_intereses', 'Intereses')}><input inputMode="decimal" {...f('intereses')} className={`${CLASE_INPUT} text-right font-mono`} /></Fila>
              <Fila etiqueta={t('fh_capital', 'Capital amortizado')}><input inputMode="decimal" {...f('capital')} className={`${CLASE_INPUT} text-right font-mono`} /></Fila>
              <Fila etiqueta={t('fh_comisiones', 'Comisiones y gastos')}><input inputMode="decimal" {...f('comisiones')} className={`${CLASE_INPUT} text-right font-mono`} /></Fila>
              <Fila etiqueta={`${t('fh_total_pagado', 'Total pagado')} *`}><input inputMode="decimal" {...f('total')} className={`${CLASE_INPUT} text-right font-mono font-black`} /></Fila>
            </div>
            ) : (
            <div className="grid grid-cols-2 gap-3">
              <Fila etiqueta={t('fh_base', 'Base imponible')}><input inputMode="decimal" {...f('base')} className={`${CLASE_INPUT} text-right font-mono`} /></Fila>
              <Fila etiqueta={t('fh_tipo_iva', 'IVA aplicado (%)')}><input inputMode="decimal" {...f('tipo_iva')} className={`${CLASE_INPUT} text-right font-mono`} /></Fila>
              <Fila etiqueta={t('fh_iva', 'IVA (€)')}><input inputMode="decimal" {...f('iva')} className={`${CLASE_INPUT} text-right font-mono`} /></Fila>
              <Fila etiqueta={`${t('fh_total', 'Importe total')} *`}><input inputMode="decimal" {...f('total')} className={`${CLASE_INPUT} text-right font-mono font-black`} /></Fila>
            </div>
            )}
            {esHipoteca && <p className="text-xs font-bold select-text">{t('fh_ayuda_hipoteca', 'Hipoteca: total pagado = intereses + capital + comisiones. A Hacienda (casilla 0105) van los intereses y las comisiones; el capital no es deducible.')}</p>}
            {descuadra && (
              <AvisoError>
                <span>{esHipoteca
                  ? t('fh_descuadre_hipoteca', 'Intereses + capital + comisiones ({s}) no coincide con el total pagado ({t}). Diferencia: {d}.')
                    .replace('{s}', fmt(sumaHip)).replace('{t}', fmt(aNumero(form.total))).replace('{d}', fmt(dif))
                  : t('fh_descuadre', 'Base imponible + IVA ({s}) no coincide con el importe total ({t}). Diferencia: {d}.')
                    .replace('{s}', fmt(aNumero(form.base) + aNumero(form.iva))).replace('{t}', fmt(aNumero(form.total))).replace('{d}', fmt(dif))}</span>
                {forzar && !soloLectura && (
                  <span className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => guardar(true)} className={`rounded-lg border border-current px-3 py-1 ${MICRO}`}>{t('fh_guardar_igual', 'Guardar igualmente')}</button>
                  </span>
                )}
              </AvisoError>
            )}
            <AvisoError>{error}</AvisoError>
            {aviso && <p className="text-sm font-black text-success" role="status">{aviso}</p>}
            <div className="flex flex-col gap-2 pt-1">
              {!soloLectura && <Button type="button" leftIcon={<Check size={16} />} loading={guardando} disabled={!cambiado || guardando} onClick={() => guardar()}>{t('fh_guardar', 'Guardar')}</Button>}
              {onDatos && !soloLectura && <Button type="button" variant="secondary" leftIcon={<ScanText size={16} />} onClick={() => onDatos(archivo)}>{t('fh_leer_otra_vez', 'Leer datos (PDF / IA)')}</Button>}
              {/* «Mover» a otro piso o entidad, encima de Descargar y en gris (24/12/2026, petición del usuario). */}
              {!soloLectura && <Button type="button" variant="secondary" leftIcon={<FolderInput size={16} />} onClick={() => setMoviendo({ paso: 'elegir' })}>{td('mover', 'Mover')}</Button>}
              <Button type="button" variant="secondary" leftIcon={<Download size={16} />} onClick={() => onDescargar(archivo)}>{td('descargar', 'Descargar')}</Button>
            </div>
          </>)}
        </aside>
        {/* Centro: la factura */}
        <div className="flex min-h-[50vh] min-w-0 flex-1 items-center justify-center">{centro}</div>
      </div>
      {moviendo && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-modal-backdrop p-4" role="dialog" aria-modal="true" aria-label={td('mover', 'Mover')}>
          <div className="custom-scrollbar max-h-[90vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border border-white bg-surface1 p-4 text-on-surface1">
            <div className="flex items-center justify-between gap-2">
              <p className="select-text text-lg font-black">{td('mover_titulo', 'Mover «{n}» a…').replace('{n}', archivo.nombre_original || '')}</p>
              <button type="button" onClick={() => setMoviendo(null)} aria-label={td('cerrar', 'Cerrar')} title={td('cerrar', 'Cerrar')}
                className="grid h-9 w-9 place-items-center rounded-full border-2 border-border hover:bg-surface-hover"><X size={18} /></button>
            </div>
            {moviendo.paso === 'elegir' && (
              <ExploradorDocumentos t={td} inicio={{ tabla: origen.tabla, id: origen.id, carpeta: archivo.categoria_id }} onCarpeta={elegirDestino}
                textoCarpeta={td('mover_aqui', 'Mover aquí: {c}')} />
            )}
            {moviendo.paso === 'confirmar' && (
              <div className="space-y-3">
                <p className="select-text">{td('mover_a', 'Se moverá a: {r}').replace('{r}', moviendo.destino.ruta)}</p>
                {moviendo.aviso?.conciliado && <p className="select-text text-sm">{td('mover_conciliado', 'Está conciliado con el banco: la conciliación sigue enlazada.')}</p>}
                {moviendo.aviso?.presentadas?.length > 0 && (
                  <p className="select-text font-bold">⚠ {td('mover_presentada', 'Ya está guardada como presentada la declaración de {l}. Si después se vuelve a hacer la declaración de ese año, quedará incoherente con la presentada.')
                    .replace('{l}', moviendo.aviso.presentadas.map((x) => `${x.piso} ${x.anio}`).join(', '))}</p>
                )}
                <div className="flex gap-2">
                  <Button type="button" onClick={moverYa}>{td('mover_confirmar', 'Mover')}</Button>
                  <Button type="button" variant="secondary" onClick={() => setMoviendo({ paso: 'elegir' })}>{td('elegir_otra', 'Elegir otra carpeta')}</Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {preguntar && (
        <Confirmar t={t} texto={t('fh_guardar_cambios', 'Se han modificado datos del documento. ¿Guardar cambios?')}
          onAceptar={async () => { setPreguntar(false); if (await guardar()) onCerrar(); }}
          onCancelar={() => { setPreguntar(false); onCerrar(); }} />
      )}
    </div>,
    document.body
  );
}
