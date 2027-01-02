/**
 * ComunidadPestana — pestaña «Comunidad» de la ficha de la propiedad (29/12/2026, petición del usuario).
 *
 * Cuotas y derramas aprobadas en la junta, con el acta enlazada, y sus plazos: pagado, pendiente o atrasado según lo
 * conciliado. Los plazos los calcula el servidor; se pueden corregir uno a uno. Son una previsión: en la renta y en el
 * beneficio cuenta lo pagado. Conciliaciones los usa para proponer los cargos ya partidos.
 *
 * API: /propiedades/:id/comunidad[/:acuerdo | /plazos/:plazo] — BACKEND/services/comunidadPiso.js
 * Textos: s_dictionary, contexto «Comunidad» (BACKEND/migrations/2026.12.29a - comunidad del piso.sql)
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Pencil, Trash2, ChevronDown, ChevronRight, FileText, X } from 'lucide-react';
import Button from '../../components/UI/Button';
import CampoFecha from '../../components/UI/CampoFecha';
import SelectLista from '../../components/UI/SelectLista';
import ExploradorDocumentos from '../../components/Documentos/ExploradorDocumentos';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte, formatFechaDocumento, importeATexto, textoAImporte } from '../../utils/format';
import { anchoLista, ANCHO_FECHA } from '../../utils/anchoLista';
import {
  Panel, CabeceraPanel, Campo, Casilla, AvisoError, Ayuda, VentanaModal, CLASE_INPUT, TablaTema, claseFila, TD, BotonFila, FilaVacia,
} from '../../components/UI/TemaPagina';

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0]?.message || b.message || `Error ${r.status}`);
  return b;
}

const UNICO = 'unico';
const ANCHO_IMPORTE = { width: 'calc(10ch + 1.75rem)', minWidth: 0 };
const ANCHO_NUMERO = { width: 'calc(4ch + 1.75rem)', minWidth: 0 };
const VACIO = { tipo: 'CUOTA', descripcion: '', importe: '', gastos: '', cada: '1', fecha_inicio: '', fecha_fin: '', num_plazos: '', tratamiento: 'GASTO', archivo_id: null, archivo_nombre: '', notas: '', cerrar_anterior: true };
const ESTADO = { PAGADO: ['est_pagado', 'Pagado'], PARCIAL: ['est_parcial', 'Pagado en parte'], PENDIENTE: ['est_pendiente', 'Pendiente'], ATRASADO: ['est_atrasado', 'Atrasado'], FUERA: ['est_fuera', 'Pagado por otra vía'] };

export default function ComunidadPestana({ propiedadId, puedeEscribir }) {
  const { t } = useTmTr('Comunidad');
  const { t: td } = useTmTr('Documentos');
  const base = `/propiedades/${propiedadId}/comunidad`;
  const [acuerdos, setAcuerdos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [abierto, setAbierto] = useState(null);      // id del acuerdo con los plazos a la vista
  const [modal, setModal] = useState(null);          // null | { id?: number }
  const [form, setForm] = useState(VACIO);
  const [plazo, setPlazo] = useState(null);          // plazo que se corrige
  const [eligiendoActa, setEligiendoActa] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorModal, setErrorModal] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true); setError('');
    try { setAcuerdos((await pedir(base)).data || []); } catch (e) { setError(e.message); } finally { setCargando(false); }
  }, [base]);
  useEffect(() => { cargar(); }, [cargar]);

  const textosCada = { 1: t('cada_1', 'Cada mes'), 3: t('cada_3', 'Cada trimestre'), 6: t('cada_6', 'Cada semestre'), 12: t('cada_12', 'Cada año'), [UNICO]: t('pago_unico', 'Pago único') };
  const textoRenta = (a) => (a.tipo === 'CUOTA' ? t('trat_gasto_cuota', 'Gasto · casilla 0109')
    : { GASTO: t('trat_gasto_derrama', 'Reparación · casilla 0106'), MEJORA: t('trat_mejora', 'Mejora · se amortiza'), POR_DECIDIR: t('trat_por_decidir', 'Por decidir') }[a.tratamiento]);
  const esUnico = (a) => a.tipo === 'DERRAMA' && Number(a.num_plazos) === 1;
  const textoEstado = (e) => t(...(ESTADO[e] || [e, e]));

  const verActa = async (id) => {
    const ventana = window.open('', '_blank');
    try { const { data } = await pedir(`/files/${id}/descarga?modo=ver`); ventana.opener = null; ventana.location.href = data.url; }
    catch (e) { ventana?.close(); setError(e.message); }
  };

  const abrir = (a = null) => {
    setErrorModal(''); setEligiendoActa(false);
    setForm(a ? {
      ...VACIO, tipo: a.tipo, descripcion: a.descripcion, importe: importeATexto(a.importe), gastos: a.gastos ? importeATexto(a.gastos) : '',
      cada: esUnico(a) ? UNICO : String(a.cada_meses), fecha_inicio: a.fecha_inicio, fecha_fin: a.fecha_fin || '', num_plazos: a.num_plazos ? String(a.num_plazos) : '',
      tratamiento: a.tratamiento, archivo_id: a.archivo_id, archivo_nombre: a.archivo_nombre || '', notas: a.notas || '',
    } : { ...VACIO, descripcion: t('cuota_ordinaria', 'Cuota ordinaria') });
    setModal(a ? { id: a.id } : {});
  };
  const cambiarTipo = (tipo) => setForm((s) => ({
    ...s, tipo, cada: s.cada === UNICO || (tipo === 'DERRAMA' && Number(s.cada) > 3) ? '1' : s.cada,
    descripcion: tipo === 'CUOTA' ? (s.descripcion || t('cuota_ordinaria', 'Cuota ordinaria')) : (s.descripcion === t('cuota_ordinaria', 'Cuota ordinaria') ? '' : s.descripcion),
  }));
  const guardar = async (ev) => {
    ev.preventDefault();
    const importe = textoAImporte(form.importe);
    if (!form.descripcion.trim() || !importe || !form.fecha_inicio) return setErrorModal(t('faltan_datos', 'Indica la descripción, el importe y el primer plazo.'));
    const derrama = form.tipo === 'DERRAMA';
    const unico = derrama && form.cada === UNICO;
    if (derrama && !unico && !Number(form.num_plazos)) return setErrorModal(t('falta_plazos', 'Indica cuántos plazos tiene la derrama.'));
    setGuardando(true); setErrorModal('');
    try {
      const cuerpo = {
        tipo: form.tipo, descripcion: form.descripcion.trim(), importe, gastos: textoAImporte(form.gastos) || 0, cada_meses: unico ? 1 : Number(form.cada),
        fecha_inicio: form.fecha_inicio, fecha_fin: derrama ? null : form.fecha_fin || null, num_plazos: derrama ? (unico ? 1 : Number(form.num_plazos)) : null,
        tratamiento: derrama ? form.tratamiento : 'GASTO', archivo_id: form.archivo_id, notas: form.notas, cerrar_anterior: hayAnterior && form.cerrar_anterior,
      };
      await pedir(modal.id ? `${base}/${modal.id}` : base, { method: modal.id ? 'PUT' : 'POST', body: JSON.stringify(cuerpo) });
      setModal(null);
      await cargar();
    } catch (e) { setErrorModal(e.message); } finally { setGuardando(false); }
    return undefined;
  };
  const borrar = async (a) => {
    if (!window.confirm(t('confirmar_borrar', '¿Borrar «{d}» y todos sus plazos?').replace('{d}', a.descripcion))) return;
    try { await pedir(`${base}/${a.id}`, { method: 'DELETE' }); await cargar(); } catch (e) { setError(e.message); }
  };
  const abrirPlazo = (p) => { setErrorModal(''); setPlazo({ ...p, importe: importeATexto(p.importe), gastos: p.gastos ? importeATexto(p.gastos) : '', pagado_fuera: Boolean(p.pagado_fuera) }); };
  const guardarPlazo = async (ev) => {
    ev.preventDefault();
    const importe = textoAImporte(plazo.importe);
    if (!importe || !plazo.fecha) return setErrorModal(t('faltan_datos', 'Indica la descripción, el importe y el primer plazo.'));
    setGuardando(true); setErrorModal('');
    try {
      await pedir(`${base}/plazos/${plazo.id}`, { method: 'PUT', body: JSON.stringify({ fecha: plazo.fecha, importe, gastos: textoAImporte(plazo.gastos) || 0, pagado_fuera: plazo.pagado_fuera }) });
      setPlazo(null);
      await cargar();
    } catch (e) { setErrorModal(e.message); } finally { setGuardando(false); }
    return undefined;
  };

  const f = (k) => ({ value: form[k], onChange: (e) => setForm((s) => ({ ...s, [k]: e.target.value })) });
  const derrama = form.tipo === 'DERRAMA';
  const hayAnterior = !modal?.id && form.tipo === 'CUOTA' && acuerdos.some((a) => a.tipo === 'CUOTA' && !a.fecha_fin && (!form.fecha_inicio || a.fecha_inicio < form.fecha_inicio));
  const opcionesTipo = [{ value: 'CUOTA', label: t('tipo_cuota', 'Cuota') }, { value: 'DERRAMA', label: t('tipo_derrama', 'Derrama') }];
  const opcionesCada = (derrama ? ['1', '3', UNICO] : ['1', '3', '6', '12']).map((v) => ({ value: v, label: textosCada[v] }));
  const opcionesRenta = ['GASTO', 'MEJORA', 'POR_DECIDIR'].map((v) => ({ value: v, label: textoRenta({ tipo: 'DERRAMA', tratamiento: v }) }));
  const lista = (id, valor, cambiar, opciones, etiqueta) => (
    <div style={anchoLista(opciones.map((o) => o.label))}><SelectLista id={id} value={valor} onChange={cambiar} opciones={opciones} ariaLabel={etiqueta} className={CLASE_INPUT} /></div>
  );

  const columnas = [
    { texto: '' }, { texto: t('tipo', 'Tipo') }, { texto: t('descripcion', 'Descripción') }, { texto: t('importe', 'Importe por plazo'), derecha: true }, { texto: t('cada', 'Se paga') },
    { texto: t('primer_plazo', 'Primer plazo') }, { texto: t('hasta', 'Hasta') }, { texto: t('en_renta', 'En la renta') }, { texto: t('acta', 'Acta') }, { texto: t('estado', 'Estado') },
  ];
  const columnasPlazo = [
    ...(puedeEscribir ? [{ texto: '' }] : []), { texto: 'Nº', derecha: true }, { texto: t('fecha', 'Fecha') }, { texto: t('importe_col', 'Importe'), derecha: true }, { texto: t('gastos_col', 'Gastos'), derecha: true },
    { texto: t('total', 'Total'), derecha: true }, { texto: t('estado', 'Estado') }, { texto: t('pagado_el', 'Pagado el') },
  ];

  return (
    <div className="space-y-4">
      <AvisoError>{error}</AvisoError>
      <Panel className="overflow-hidden">
        <CabeceraPanel icono={<Building2 size={20} />} titulo={t('titulo', 'Cuotas y derramas')} contador={String(acuerdos.length)}
          anadir={puedeEscribir ? { texto: t('nueva', 'Nueva cuota o derrama'), onClick: () => abrir() } : undefined} />
        <div className="space-y-3 p-4">
          <Ayuda>{t('ayuda', 'Apunta aquí lo que aprueba la junta. ALKIM calcula los plazos y los usa para proponer cómo conciliar los cargos del banco. Son una previsión: en la renta y en el beneficio solo cuenta lo pagado.')}</Ayuda>
          <TablaTema columnas={columnas} ajustada>
            {!cargando && !acuerdos.length && <FilaVacia columnas={columnas.length}>{t('vacio', 'Todavía no hay cuotas ni derramas.')}</FilaVacia>}
            {acuerdos.map((a, i) => {
              const pagados = a.plazos.filter((p) => p.estado === 'PAGADO' || p.estado === 'FUERA').length;
              const atrasados = a.plazos.filter((p) => p.estado === 'ATRASADO').length;
              const visto = abierto === a.id;
              const ultimo = a.tipo === 'DERRAMA' ? a.plazos[a.plazos.length - 1]?.fecha : a.fecha_fin;
              return (
                <React.Fragment key={a.id}>
                  <tr className={claseFila(i)}>
                    <td className={`${TD} whitespace-nowrap`}>
                      <BotonFila icono={visto ? <ChevronDown size={14} /> : <ChevronRight size={14} />} titulo={visto ? t('ocultar_plazos', 'Ocultar los plazos') : t('ver_plazos', 'Ver los plazos')} onClick={() => setAbierto(visto ? null : a.id)} />
                      {puedeEscribir && <>
                        <BotonFila icono={<Pencil size={13} />} titulo={t('editar', 'Editar')} onClick={() => abrir(a)} />
                        <BotonFila icono={<Trash2 size={13} />} titulo={t('borrar', 'Borrar')} onClick={() => borrar(a)} />
                      </>}
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>{a.tipo === 'CUOTA' ? t('tipo_cuota', 'Cuota') : t('tipo_derrama', 'Derrama')}</td>
                    <td className={`${TD} font-black`}>{a.descripcion}{a.notas && <span className="block whitespace-pre-wrap text-xs font-normal">{a.notas}</span>}</td>
                    <td className={`${TD} whitespace-nowrap text-right font-mono`}>{formatImporte(a.importe)}{a.gastos > 0 && <span className="block text-xs">+ {formatImporte(a.gastos)}</span>}</td>
                    <td className={`${TD} whitespace-nowrap`}>{esUnico(a) ? textosCada[UNICO] : textosCada[a.cada_meses]}{a.tipo === 'DERRAMA' && !esUnico(a) && ` × ${a.num_plazos}`}</td>
                    <td className={`${TD} whitespace-nowrap`}>{formatFechaDocumento(a.fecha_inicio)}</td>
                    <td className={`${TD} whitespace-nowrap`}>{formatFechaDocumento(ultimo)}</td>
                    <td className={`${TD} whitespace-nowrap`}>{textoRenta(a)}</td>
                    <td className={TD}>{a.archivo_id && <BotonFila icono={<FileText size={15} />} titulo={`${t('ver_acta', 'Ver el acta')}: ${a.archivo_nombre || ''}`} onClick={() => verActa(a.archivo_id)} />}</td>
                    <td className={`${TD} whitespace-nowrap`}>
                      {t('resumen', '{p} de {n} pagados').replace('{p}', pagados).replace('{n}', a.plazos.length)}
                      {atrasados > 0 && <span className="block font-black">⚠ {t('atrasados', '{n} atrasados').replace('{n}', atrasados)}</span>}
                    </td>
                  </tr>
                  {visto && (
                    <tr className={claseFila(i)}>
                      <td colSpan={columnas.length} className="px-4 pb-4">
                        <TablaTema columnas={columnasPlazo} ajustada compacta className="w-fit max-w-full">
                          {a.plazos.map((p, j) => (
                            <tr key={p.id} className={claseFila(j)}>
                              {puedeEscribir && <td className="px-2 py-1"><BotonFila icono={<Pencil size={13} />} titulo={t('editar_plazo', 'Corregir el plazo')} onClick={() => abrirPlazo(p)} /></td>}
                              <td className="whitespace-nowrap px-2 py-1 text-right font-mono">{a.tipo === 'DERRAMA' ? `${p.numero}/${a.num_plazos}` : p.numero}</td>
                              <td className="whitespace-nowrap px-2 py-1">{formatFechaDocumento(p.fecha)}</td>
                              <td className="whitespace-nowrap px-2 py-1 text-right font-mono">{formatImporte(p.importe)}</td>
                              <td className="whitespace-nowrap px-2 py-1 text-right font-mono">{p.gastos ? formatImporte(p.gastos) : ''}</td>
                              <td className="whitespace-nowrap px-2 py-1 text-right font-mono font-bold">{formatImporte(p.importe + p.gastos)}</td>
                              <td className={`whitespace-nowrap px-2 py-1 ${p.estado === 'ATRASADO' ? 'font-black' : ''}`}>{p.estado === 'ATRASADO' && '⚠ '}{textoEstado(p.estado)}{p.estado === 'PARCIAL' && ` · ${formatImporte(p.pagado)}`}</td>
                              <td className="whitespace-nowrap px-2 py-1">{formatFechaDocumento(p.pagado_el)}</td>
                            </tr>
                          ))}
                        </TablaTema>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </TablaTema>
        </div>
      </Panel>

      {modal && (
        <VentanaModal ancho="max-w-2xl" icono={<Building2 size={20} />} titulo={modal.id ? t('editar', 'Editar') : t('nueva', 'Nueva cuota o derrama')} onCerrar={() => !guardando && setModal(null)}>
          <form onSubmit={guardar} className="mt-4 space-y-4">
            <AvisoError>{errorModal}</AvisoError>
            <div className="flex flex-wrap items-end gap-4">
              <Campo etiqueta={t('tipo', 'Tipo')}>{lista('com-tipo', form.tipo, cambiarTipo, opcionesTipo, t('tipo', 'Tipo'))}</Campo>
              <Campo etiqueta={t('descripcion', 'Descripción')}><input maxLength={150} {...f('descripcion')} className={CLASE_INPUT} style={{ width: 'calc(30ch + 1.75rem)', maxWidth: '100%' }} /></Campo>
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <Campo etiqueta={t('importe', 'Importe por plazo')}><input inputMode="decimal" {...f('importe')} className={`${CLASE_INPUT} text-right font-mono`} style={ANCHO_IMPORTE} /></Campo>
              <Campo etiqueta={t('gastos', 'Gastos de domiciliación')}><input inputMode="decimal" {...f('gastos')} className={`${CLASE_INPUT} text-right font-mono`} style={ANCHO_IMPORTE} /></Campo>
              <Campo etiqueta={t('cada', 'Se paga')}>{lista('com-cada', form.cada, (v) => setForm((s) => ({ ...s, cada: v })), opcionesCada, t('cada', 'Se paga'))}</Campo>
              {derrama && form.cada !== UNICO && <Campo etiqueta={t('num_plazos', 'Número de plazos')}><input inputMode="numeric" maxLength={3} {...f('num_plazos')} className={`${CLASE_INPUT} text-right font-mono`} style={ANCHO_NUMERO} /></Campo>}
            </div>
            <div className="flex flex-wrap items-start gap-4">
              <Campo etiqueta={t('primer_plazo', 'Primer plazo')}><CampoFecha {...f('fecha_inicio')} className={CLASE_INPUT} style={ANCHO_FECHA} /></Campo>
              {!derrama && <Campo etiqueta={t('hasta', 'Hasta')}><CampoFecha {...f('fecha_fin')} className={CLASE_INPUT} style={ANCHO_FECHA} /><span className="block text-xs">{t('hasta_ayuda', 'Vacío mientras no cambie.')}</span></Campo>}
              {derrama && <Campo etiqueta={t('en_renta', 'En la renta')}>{lista('com-renta', form.tratamiento, (v) => setForm((s) => ({ ...s, tratamiento: v })), opcionesRenta, t('en_renta', 'En la renta'))}</Campo>}
            </div>
            {hayAnterior && <Casilla etiqueta={t('cerrar_anterior', 'Cerrar la cuota anterior el día antes')} checked={form.cerrar_anterior} onChange={(v) => setForm((s) => ({ ...s, cerrar_anterior: v }))} />}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold">{t('acta', 'Acta')}: {form.archivo_nombre}</span>
                <Button type="button" size="xs" variant="secondary" onClick={() => setEligiendoActa((v) => !v)}>{t('elegir_acta', 'Elegir el acta')}</Button>
                {form.archivo_id && <Button type="button" size="xs" variant="secondary" isIconOnly title={t('quitar_acta', 'Quitar el acta')} aria-label={t('quitar_acta', 'Quitar el acta')} onClick={() => setForm((s) => ({ ...s, archivo_id: null, archivo_nombre: '' }))}><X size={12} /></Button>}
              </div>
              {eligiendoActa && <ExploradorDocumentos t={td} inicio={{ tabla: 'im_property', id: Number(propiedadId) }} onElegir={async (id) => {
                try {
                  const x = await pedir(`/files/explorador/documentos?tabla=im_property&id=${propiedadId}`);
                  const d = (x.documentos || []).find((y) => Number(y.id) === Number(id));
                  if (!d) throw new Error(t('acta_del_piso', 'El acta tiene que ser un documento de este piso.'));
                  setForm((s) => ({ ...s, archivo_id: Number(id), archivo_nombre: d.nombre_original || d.nombre || '' })); setEligiendoActa(false); setErrorModal('');
                } catch (e) { setErrorModal(e.message); }
              }} />}
            </div>
            <Campo etiqueta={t('notas', 'Notas')}><textarea rows={2} maxLength={500} {...f('notas')} className={`${CLASE_INPUT} resize-y`} /></Campo>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setModal(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" loading={guardando}>{t('guardar', 'Guardar')}</Button>
            </div>
          </form>
        </VentanaModal>
      )}

      {plazo && (
        <VentanaModal ancho="max-w-lg" icono={<Pencil size={20} />} titulo={t('editar_plazo', 'Corregir el plazo')} onCerrar={() => !guardando && setPlazo(null)}>
          <form onSubmit={guardarPlazo} className="mt-4 space-y-4">
            <AvisoError>{errorModal}</AvisoError>
            <div className="flex flex-wrap items-end gap-4">
              <Campo etiqueta={t('fecha', 'Fecha')}><CampoFecha value={plazo.fecha} onChange={(e) => setPlazo((s) => ({ ...s, fecha: e.target.value }))} className={CLASE_INPUT} style={ANCHO_FECHA} /></Campo>
              {[['importe', t('importe_col', 'Importe')], ['gastos', t('gastos_col', 'Gastos')]].map(([k, etiqueta]) => (
                <Campo key={k} etiqueta={etiqueta}><input inputMode="decimal" value={plazo[k]} onChange={(e) => setPlazo((s) => ({ ...s, [k]: e.target.value }))} className={`${CLASE_INPUT} text-right font-mono`} style={ANCHO_IMPORTE} /></Campo>
              ))}
            </div>
            <Casilla etiqueta={t('est_fuera', 'Pagado por otra vía')} checked={plazo.pagado_fuera} disabled={plazo.pagado > 0} onChange={(v) => setPlazo((s) => ({ ...s, pagado_fuera: v }))} />
            <Ayuda>{t('fuera_ayuda', 'Ya está pagado y no se concilia aquí (p. ej. va en el recibo anual).')}</Ayuda>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setPlazo(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" loading={guardando}>{t('guardar', 'Guardar')}</Button>
            </div>
          </form>
        </VentanaModal>
      )}
    </div>
  );
}
