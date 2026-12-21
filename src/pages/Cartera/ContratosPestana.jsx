/**
 * ContratosPestana — pestaña «Contratos» de la ficha de la propiedad
 * (05/10/2026, sustituye a la pestaña Unidades: ya no hay UF).
 *
 * Un contrato alquila la propiedad entera (sin espacios marcados) o unos
 * espacios (una habitación, o piso + parking). Lleva la modalidad, quién
 * cobra (los titulares por su % o una entidad) y el inquilino. Los recibos se
 * generan en Cartera → Recibos.
 *
 * `preseleccion`: [ids de espacio] cuando se llega desde «Alquilar» en Espacios.
 *
 * Dos vistas (16/10/2026): «Datos» (los contratos, lo de siempre) y
 * «Documentos» (`documentos`: los PDF del grupo CONTRATOS, por años, como la
 * pestaña Facturas). `version` recarga la lista tras leer un contrato.
 *
 * API: /propiedades/:id/contratos[/:contrato] · /recibos/catalogos ·
 *      /terceros?papel=inquilino · /companies/mine
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParamUrl } from '../../hooks/useParamUrl';
import { Link } from 'react-router-dom';
import { Ban, Receipt, Pencil } from 'lucide-react';
import Button from '../../components/UI/Button';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte } from '../../utils/format';
import {
  Campo, Casilla, AvisoError, Ayuda, SinDato, CLASE_INPUT, Recuadro, TablaTema, claseFila, TD, BotonFila, BotonAnadir, FilaVacia, VentanaModal,
} from '../../components/UI/TemaPagina';
import CampoFecha from '../../components/UI/CampoFecha';
import PagosDistintos from './PagosDistintos';

const hoy = () => new Date().toISOString().slice(0, 10);
const euros = (v) => (v == null || v === '' ? null : formatImporte(v, ''));
const fechaEs = (f) => (f ? f.split('-').reverse().join('/') : null);
// Fecha de nacimiento del inquilino (15/12/2026): «AAAA-MM-DD» o la fecha completa que manda el servidor (hora local).
const fechaNac = (f) => {
  if (!f) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(f))) return fechaEs(String(f));
  const d = new Date(f);
  return Number.isNaN(d.getTime()) ? null : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};
const VACIO = {
  espacios: [], eleccion: '', modalidad_id: '', explotacion: 'TITULARES', arrendador_id: '', tipo_id: '', fecha_inicio: hoy(), fecha_fin: '',
  renta_mensual: '', dia_pago: 1, forma_pago: 'TRANSFERENCIA', fianza_importe: '', fianza_depositada_en: '', fianza_devuelta: '', fianza_liquidada_anio: '', tercero_id: '',
  estado: 'VIGENTE', es_vivienda_habitual_inquilino: false, finalizado: false, notas: '', suministros: '',
};
const VIGENTES = ['VIGENTE', 'PRORROGADO'];
// Suministros del contrato (15/12/2026, petición del usuario).
const SUMINISTROS = [['INCLUIDOS', 'Incluidos en el alquiler'], ['INQUILINO', 'Inquilino (los paga aparte)'], ['SIN_INFO', 'Sin info (no aparece en el contrato)']];
// Código corto del espacio en el recuadro (15/12/2026): «MR-H1» → «H1».
const corto = (codigo) => String(codigo || '').replace(/^[A-Z0-9]+-(?=.)/i, '');
// «Finalizado» Sí/No (04/11/2026, petición del usuario): manda en el color, el orden y en quién
// sale como inquilino actual. Un contrato está en curso si no está finalizado.
// 15/12/2026 (norma del usuario): manda en_curso, que calcula el backend: el último contrato de cada
// espacio por fecha de inicio es vigente mientras no tenga fecha de salida (fin de contrato).
const enCurso = (c) => (c.en_curso !== undefined ? Number(c.en_curso) === 1 : Number(c.finalizado) !== 1);

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : (b.message || `Error ${r.status}`));
  return b;
}
// Documento con su tipo delante (18/10/2026): «DNI 49323544K», «NIE Y4600173A». El NIF de una persona física se ve como DNI.
const docConTipo = (x) => {
  if (!x?.documento) return null;
  const tipo = x.tipo_documento === 'NIF' ? (x.tipo_persona === 'JURIDICA' ? 'NIF' : 'DNI') : (x.tipo_documento === 'PASAPORTE' ? 'Pasaporte' : (x.tipo_documento === 'OTRO' ? '' : x.tipo_documento));
  return `${tipo ? `${tipo} ` : ''}${x.documento}`;
};
const nombreTercero = (p) => p.razon_social || [p.nombre, p.apellidos].filter(Boolean).join(' ');

export default function ContratosPestana({ propiedadId, propiedadNombre = '', espacios = [], puedeEscribir, preseleccion = null, onPreseleccionUsada, onCambio, documentos = null, version = 0, abrirContratoId = null }) {
  const { t } = useTmTr('Contratos');
  const [vista, setVista] = useParamUrl('sub_contratos', 'datos', ['datos', 'documentos']);   // en la dirección: F5 vuelve a ella (08/12/2026)
  const [contratos, setContratos] = useState(null);
  const [cat, setCat] = useState({ modalidades: [], tipos: [] });
  const [inquilinos, setInquilinos] = useState([]);
  const [entidades, setEntidades] = useState([]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    setError('');
    try { setContratos((await pedir(`/propiedades/${propiedadId}/contratos`)).data || []); }
    catch (e) { setError(e.message); setContratos([]); }
  }, [propiedadId]);
  useEffect(() => { cargar(); }, [cargar, version]);
  useEffect(() => {
    pedir('/recibos/catalogos').then((b) => setCat(b.data || { modalidades: [], tipos: [] })).catch(() => {});
    pedir('/terceros?papel=inquilino').then((b) => setInquilinos(b.data || [])).catch(() => {});
    pedir('/companies/mine').then((b) => setEntidades((b.data || []).filter((e) => ['PROPIETARIO', 'ADMINISTRADOR'].includes(e.rol)))).catch(() => {});
  }, []);

  const alquilables = espacios.filter((e) => !Number(e.es_comun) && Number(e.activo ?? 1));
  // Valor del desplegable «Espacio»: '' sin elegir, 'entera', el id del espacio o 'varios'.
  const eleccionDe = (ids) => (ids.length > 1 ? 'varios' : (ids.length ? String(ids[0]) : ''));
  const modalidadHabitacion = () => cat.modalidades.find((m) => m.codigo === 'HABITACION')?.id || '';
  const nuevo = (ids = []) => {
    setError('');
    const espacio = alquilables.find((e) => e.id === ids[0]);
    setForm({ ...VACIO, espacios: ids, eleccion: eleccionDe(ids), modalidad_id: ids.length ? modalidadHabitacion() : '', renta_mensual: espacio?.renta_objetivo || '' });
  };
  // Desde «Alquilar» en la pestaña Espacios.
  useEffect(() => {
    if (preseleccion && contratos && cat.modalidades.length && puedeEscribir) { setVista('datos'); nuevo(preseleccion); onPreseleccionUsada?.(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preseleccion, contratos, cat.modalidades.length]);

  // Al editar (o crear) desde una fila de abajo, el formulario sale arriba de la lista: se lleva
  // a la vista para que se vea que el lápiz ha hecho algo (04/11/2026, petición del usuario).
  const refFormulario = useRef(null);
  useEffect(() => {
    if (form) window.setTimeout(() => refFormulario.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }, [form?.id, Boolean(form)]); // eslint-disable-line react-hooks/exhaustive-deps

  const editar = (c) => {
    setError('');
    const titular = c.partes.find((p) => p.rol === 'TITULAR');
    setForm({
      id: c.id, recibos: Number(c.recibos), espacios: c.espacios.map((e) => e.espacio_id),
      eleccion: c.espacios.length ? eleccionDe(c.espacios.map((e) => e.espacio_id)) : 'entera', modalidad_id: c.modalidad_id, explotacion: c.explotacion,
      arrendador_id: c.explotacion === 'ENTIDAD' ? c.arrendador_id : '', tipo_id: c.tipo_id, fecha_inicio: c.fecha_inicio, fecha_fin: c.fecha_fin || '',
      renta_mensual: c.renta_mensual, dia_pago: c.dia_pago, forma_pago: c.forma_pago, fianza_importe: c.fianza_importe ?? '',
      fianza_depositada_en: c.fianza_depositada_en || '', tercero_id: titular?.tercero_id || '', estado: c.estado,
      fianza_devuelta: c.fianza_devuelta ?? '', fianza_liquidada_anio: c.fianza_liquidada_anio ?? '',
      es_vivienda_habitual_inquilino: Boolean(Number(c.es_vivienda_habitual_inquilino)), finalizado: Boolean(Number(c.finalizado)), notas: c.notas || '',
      suministros: c.suministros || '',
      // Resto de partes (cotitulares, ocupantes, avalistas): se conservan al guardar (18/10/2026).
      info_partes: c.partes, fecha_rescision: c.fecha_rescision || '',
      otras_partes: c.partes.filter((p) => p.rol !== 'TITULAR').map((p) => ({ tercero_id: p.tercero_id || undefined, entidad_id: p.entidad_id || undefined, rol: p.rol })),
    });
  };

  // Abrir un contrato al llegar (17/12/2026): enlace ⚠ de la hoja de Cálculos del IRPF (…&contrato=ID).
  const abierto = useRef(null);
  useEffect(() => {
    if (!abrirContratoId || !contratos || abierto.current === abrirContratoId) return;
    const c = contratos.find((x) => Number(x.id) === Number(abrirContratoId));
    if (!c) return;
    abierto.current = abrirContratoId;
    setVista('datos');
    editar(c);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirContratoId, contratos]);

  // Pagos distintos (17/12/2026): si se ha escrito un mes en «Pagos distintos» sin pulsar «Añadir», «Guardar»
  // lo añade también (antes se perdía y parecía que no guardaba).
  const refPagos = useRef(null);

  const ejecutar = async (fn) => {
    setOcupado(true); setError('');
    try { await fn(); await cargar(); onCambio?.(); } catch (e) { setError(e.message); } finally { setOcupado(false); }
  };

  const guardar = (ev) => {
    ev.preventDefault();
    ejecutar(async () => {
      const { id, recibos, tercero_id, eleccion, otras_partes = [], info_partes, fecha_rescision, ...resto } = form;
      // Fecha salida y Finalizado (04/11/2026, petición del usuario): al editar, marcar «Finalizado»
      // hace lo mismo que el botón Finalizar (estado Rescindido + fecha salida); quitarlo lo reabre.
      if (id) {
        resto.fecha_rescision = form.finalizado ? (fecha_rescision || hoy()) : null;
        if (form.finalizado) resto.estado = 'RESCINDIDO';
        else if (['RESCINDIDO', 'FINALIZADO'].includes(resto.estado)) resto.estado = 'VIGENTE';
      }
      const cuerpo = { ...resto, partes: [...(tercero_id ? [{ tercero_id: Number(tercero_id), rol: 'TITULAR' }] : []), ...otras_partes.filter((x) => Number(x.tercero_id) !== Number(tercero_id))] };
      if (cuerpo.explotacion !== 'ENTIDAD') delete cuerpo.arrendador_id;
      if (recibos) { delete cuerpo.renta_mensual; delete cuerpo.fecha_inicio; }
      await pedir(`/propiedades/${propiedadId}/contratos${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(cuerpo) });
      if (id && refPagos.current) await refPagos.current.guardarPendiente();
      setForm(null);
    });
  };
  // Finalizar (antes «Rescindir»; 04/11/2026, petición del usuario): ventana propia con la fecha
  // salida (fecha real de terminación). Pone el contrato en Rescindido y Finalizado = Sí.
  const [finalizando, setFinalizando] = useState(null);   // { c, fecha }
  const rescindir = (c) => setFinalizando({ c, fecha: hoy() });
  const confirmarFinalizar = (ev) => {
    ev.preventDefault();
    const { c, fecha } = finalizando;
    if (!fecha) return;
    setFinalizando(null);
    ejecutar(() => pedir(`/propiedades/${propiedadId}/contratos/${c.id}`, { method: 'PUT', body: JSON.stringify({ estado: 'RESCINDIDO', fecha_rescision: fecha, finalizado: true }) }));
  };
  // Sin botón de borrar (05/11/2026, petición del usuario): los contratos solo se borran desde Documentos.
  const elegirTipo = (tipoId) => {
    const tipo = cat.tipos.find((x) => String(x.id) === String(tipoId));
    setForm((s) => ({ ...s, tipo_id: tipoId, fianza_importe: s.fianza_importe || (tipo?.fianza_meses_defecto && s.renta_mensual ? String(Math.round(Number(tipo.fianza_meses_defecto) * Number(s.renta_mensual) * 100) / 100) : s.fianza_importe) }));
  };
  const fc = (k) => ({ value: form?.[k] ?? '', onChange: (e) => setForm((s) => ({ ...s, [k]: e.target.value })) });
  // Columna «Qué se alquila»: el nombre del espacio (o espacios) del contrato.
  const queSeAlquila = (c) => (c.espacios.length ? c.espacios.map((e) => e.nombre || e.codigo).join(' + ') : t('entera', 'Propiedad entera'));
  // Orden (04/11/2026, petición del usuario): primero los vigentes y luego los demás; dentro de
  // cada grupo, por lo que se alquila (Habitación 1, Habitación 2…).
  const contratosOrdenados = [...(contratos || [])].sort((a, b) => (enCurso(b) - enCurso(a))
    || queSeAlquila(a).localeCompare(queSeAlquila(b), 'es', { numeric: true, sensitivity: 'base' }));
  // El campo «Espacio» solo sale si la propiedad tiene espacios alquilables (16/10/2026).
  const hayEspacios = alquilables.length > 0 || (form?.espacios.length ?? 0) > 0;

  // Inquilinos por espacio (16/10/2026). Cambio 04/11/2026 (petición del usuario): los inquilinos de
  // TODOS los contratos, en el mismo orden que la lista de contratos (primero los no finalizados por
  // habitación y luego los finalizados). Cada fila lleva su espacio, en recuadro verde (no finalizado)
  // o rojo (finalizado). Los espacios sin contrato en curso salen como «Libre» tras los no finalizados.
  const vigentes = (contratos || []).filter(enCurso);
  const nombreEspacio = (x) => {
    const e = alquilables.find((a) => Number(a.id) === Number(x.espacio_id)) || x;
    return [e.codigo, e.nombre].filter(Boolean).join(' · ');
  };
  const espacioDe = (c) => (c.espacios.length ? c.espacios.map(nombreEspacio).join(' + ')
    : `${propiedadNombre ? `${propiedadNombre} · ` : ''}${t('entera', 'Propiedad entera')}`);
  const personasDe = (c) => c.partes.filter((p) => ['TITULAR', 'COTITULAR', 'OCUPANTE'].includes(p.rol))
    .map((p) => ({ ...p, salida: c.fecha_rescision || c.fecha_fin || '' }));
  const filaDe = (c) => {
    const personas = personasDe(c);
    return (personas.length ? personas : [null]).map((p, j) => ({ clave: `${c.id}-${j}`, contrato: c, espacio: espacioDe(c), p }));
  };
  const libres = alquilables.filter((e) => !vigentes.some((c) => c.espacios.some((x) => Number(x.espacio_id) === Number(e.id))))
    .map((e) => ({ clave: `libre-${e.id}`, contrato: null, espacio: `${e.codigo} · ${e.nombre}`, p: null }));
  const filasInquilinos = [
    ...contratosOrdenados.filter(enCurso).flatMap(filaDe),
    ...(contratosOrdenados.length || alquilables.length ? libres : []),
    ...contratosOrdenados.filter((c) => !enCurso(c)).flatMap(filaDe),
  ];

  if (!contratos) return <p className="text-xs font-bold uppercase tracking-widest">{t('cargando', 'Cargando…')}</p>;

  // Botones de las dos vistas (16/10/2026).
  const selectorVista = documentos && (
    <div role="group" aria-label={t('vistas', 'Vista de contratos')} className="flex gap-2">
      {[['datos', t('vista_datos', 'Datos')], ['documentos', t('vista_documentos', 'Documentos')]].map(([v, texto]) => (
        <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)}
          className={`rounded-lg border-2 px-4 py-1.5 text-sm font-black transition-colors ${vista === v ? 'border-primary bg-primary text-on-primary' : 'border-border text-on-surface1 hover:bg-surface-hover hover:text-on-surface-hover'}`}>
          {texto}
        </button>
      ))}
    </div>
  );
  if (vista === 'documentos' && documentos) return <div className="space-y-5">{selectorVista}{documentos}</div>;

  return (
    <div className="space-y-5">
      {selectorVista}
      <AvisoError>{error}</AvisoError>
      {finalizando && (
        <VentanaModal titulo={`${t('finalizar', 'Finalizar')} · ${queSeAlquila(finalizando.c)}`} ancho="max-w-md" onCerrar={() => setFinalizando(null)}>
          <form onSubmit={confirmarFinalizar} className="space-y-4 p-5">
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setFinalizando(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" disabled={!finalizando.fecha}>{t('finalizar', 'Finalizar')}</Button>
            </div>
            <Campo etiqueta={t('fecha_salida', 'Fecha salida')}>
              <CampoFecha required autoFocus value={finalizando.fecha} onChange={(e) => setFinalizando((f) => ({ ...f, fecha: e.target.value }))} className={CLASE_INPUT} />
            </Campo>
            <Ayuda>{t('finalizar_ayuda', 'Fecha real en que termina el contrato. El contrato pasa a Finalizado = Sí y no se hacen recibos después de esa fecha.')}</Ayuda>
          </form>
        </VentanaModal>
      )}
      <div className="flex items-center gap-3">
        {puedeEscribir && !form && <BotonAnadir texto={t('nuevo', 'Nuevo contrato')} onClick={() => nuevo()} pequeno />}
        <p className="flex-1 text-sm font-bold">{t('ayuda', 'Un contrato alquila la propiedad entera o unos espacios (una habitación, o piso + parking). Los recibos se generan en Cartera → Recibos.')}</p>
      </div>

      {form && (
        <div ref={refFormulario} className="scroll-mt-4">
        <Recuadro as="form" onSubmit={guardar} className="grid gap-3 rejilla-campos">
          <h3 className="font-black tracking-tight text-on-surface2 sm:col-span-full">{form.id ? t('editar', 'Editar contrato') : t('nuevo', 'Nuevo contrato')}</h3>
          {/* Espacio: primer campo y obligatorio cuando la propiedad tiene espacios;
              si no tiene, el campo no sale y el contrato es de la propiedad entera
              (16/10/2026, petición del usuario). */}
          {hayEspacios && (
            <Campo etiqueta={t('espacio', 'Espacio')} ancho="sm:col-span-2">
              <select required value={form.eleccion}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'varios') return;
                  const esp = alquilables.find((x) => String(x.id) === v);
                  setForm((f) => ({ ...f, eleccion: v, espacios: esp ? [Number(v)] : [], renta_mensual: f.renta_mensual || esp?.renta_objetivo || '' }));
                }} className={CLASE_INPUT}>
                <option value="">{t('elige_espacio', '— Elige el espacio —')}</option>
                {alquilables.map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nombre}</option>)}
                <option value="entera">{propiedadNombre ? `${propiedadNombre} · ` : ''}{t('entera', 'Propiedad entera')}</option>
                {form.espacios.length > 1 && <option value="varios">{form.espacios.map((id) => alquilables.find((x) => x.id === id)?.nombre || id).join(' + ')}</option>}
              </select>
            </Campo>
          )}
          {!(form.info_partes || []).length && <Campo etiqueta={t('inquilino', 'Inquilino')} ancho="sm:col-span-2">
            <select required={VIGENTES.includes(form.estado)} {...fc('tercero_id')} className={CLASE_INPUT}>
              <option value="">—</option>
              {inquilinos.map((p) => <option key={p.id} value={p.id}>{nombreTercero(p)}{p.documento ? ` · ${p.documento}` : ''}</option>)}
            </select>
          </Campo>}
          {(() => {
            // Datos de cada inquilino a la vista (18/10/2026): el titular elegido y el resto de partes del contrato.
            const sel = inquilinos.find((x) => String(x.id) === String(form.tercero_id));
            const salida = form.fecha_rescision || form.fecha_fin || '';
            const filas = (form.info_partes || []).length
              ? form.info_partes.map((x) => ({ id: `p${x.id}`, rol: x.rol, nombre: x.nombre, documento: docConTipo(x), nacimiento: fechaNac(x.fecha_nacimiento), telefono: x.telefono, email: x.email, salida }))
              : (sel ? [{ id: `t${sel.id}`, rol: 'TITULAR', nombre: nombreTercero(sel), documento: docConTipo(sel), nacimiento: fechaNac(sel.fecha_nacimiento), telefono: sel.telefono, email: sel.email, salida }] : []);
            return filas.length > 0 && (
              <div className="sm:col-span-full">
                <TablaTema columnas={[
                  { texto: t('rol', 'Rol') }, { texto: t('nombre_apellidos', 'Nombre y apellidos') },
                  { texto: t('nro_doc', 'Nro doc.') }, { texto: t('f_nacim', 'F. nacim.') }, { texto: t('telefono', 'Teléfono') }, { texto: t('email', 'Email') }, { texto: t('fin_salida', 'Fin contrato/Salida') },
                ]}>
                  {filas.map((x, i) => (
                    <tr key={x.id} className={claseFila(i)}>
                      <td className={`${TD} text-xs font-black uppercase tracking-widest`}>{x.rol}</td>
                      <td className={TD}>{x.nombre || <SinDato />}</td>
                      <td className={`${TD} font-mono`}>{x.documento || <SinDato />}</td>
                      <td className={`${TD} font-mono`}>{x.nacimiento || <SinDato />}</td>
                      <td className={`${TD} font-mono`}>{x.telefono || <SinDato />}</td>
                      <td className={TD}>{x.email || <SinDato />}</td>
                      <td className={`${TD} font-mono`}>{fechaEs(x.salida) || <SinDato />}</td>
                    </tr>
                  ))}
                </TablaTema>
              </div>
            );
          })()}
          <Campo etiqueta={t('modalidad', 'Modalidad')}>
            <select required {...fc('modalidad_id')} className={CLASE_INPUT}>
              <option value="">—</option>
              {cat.modalidades.map((m) => <option key={m.id} value={m.id}>{t(`mod_${m.codigo.toLowerCase()}`, m.nombre)}</option>)}
            </select>
          </Campo>
          <Campo etiqueta={t('tipo_contrato', 'Tipo de contrato')}>
            <select required value={form.tipo_id} onChange={(e) => elegirTipo(e.target.value)} className={CLASE_INPUT}>
              <option value="">—</option>
              {cat.tipos.map((x) => <option key={x.id} value={x.id}>{t(`tipo_${x.codigo.toLowerCase()}`, x.nombre)}</option>)}
            </select>
          </Campo>
          <Campo etiqueta={t('inicio', 'Inicio')}><CampoFecha required disabled={Boolean(form.recibos)} {...fc('fecha_inicio')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('fecha_fin_contrato', 'Fecha fin de contrato')}><CampoFecha required {...fc('fecha_fin')} className={CLASE_INPUT} /></Campo>
          {/* Fecha salida (04/11/2026): fecha real de terminación; se rellena al finalizar. */}
          {form.id && <Campo etiqueta={t('fecha_salida', 'Fecha salida')}><CampoFecha disabled={!form.finalizado} {...fc('fecha_rescision')} className={CLASE_INPUT} /></Campo>}
          <Campo etiqueta={t('renta', 'Renta mensual (€)')}><input required type="number" step="0.01" min="0.01" disabled={Boolean(form.recibos)} {...fc('renta_mensual')} className={`${CLASE_INPUT} font-mono`} /></Campo>
          <Campo etiqueta={t('dia_pago', 'Día de pago')}><input type="number" min="1" max="28" {...fc('dia_pago')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('forma_pago', 'Forma de pago')}>
            <select {...fc('forma_pago')} className={CLASE_INPUT}>
              <option value="TRANSFERENCIA">{t('fp_transferencia', 'Transferencia')}</option>
              <option value="DOMICILIACION">{t('fp_domiciliacion', 'Domiciliación')}</option>
              <option value="EFECTIVO">{t('fp_efectivo', 'Efectivo')}</option>
            </select>
          </Campo>
          <Campo etiqueta={t('fianza', 'Fianza (€)')}><input type="number" step="0.01" min="0" {...fc('fianza_importe')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('fianza_en', 'Fianza depositada en')}><input maxLength={100} {...fc('fianza_depositada_en')} className={CLASE_INPUT} placeholder="INCASOL" /></Campo>
          {/* Liquidación de la fianza a mano (17/12/2026, petición del usuario): lo devuelto y el año; si hay una «Fianza
              devuelta» conciliada, manda la conciliación. Lo retenido es ingreso en la renta de ese año. */}
          <Campo etiqueta={t('fianza_devuelta_campo', 'Fianza devuelta (€)')}><input type="number" step="0.01" min="0" {...fc('fianza_devuelta')} className={`${CLASE_INPUT} w-[12ch]`} /></Campo>
          <Campo etiqueta={t('fianza_liquidada_anio', 'Año de liquidación de la fianza')}><input type="number" min="2000" max="2100" step="1" {...fc('fianza_liquidada_anio')} className={`${CLASE_INPUT} w-[8ch]`} /></Campo>
          <Ayuda className="sm:col-span-full">{t('fianza_liquidacion_ayuda', 'Si en Conciliaciones hay una «Fianza devuelta» de este contrato, se toma de ahí. Si no, pon aquí lo devuelto (0 si no se devolvió) y el año: lo retenido cuenta como ingreso en la renta de ese año.')}</Ayuda>
          <Campo etiqueta={t('explotacion', 'Quién cobra')}>
            <select {...fc('explotacion')} className={CLASE_INPUT}>
              <option value="TITULARES">{t('expl_titulares', 'Los titulares, por su %')}</option>
              <option value="ENTIDAD">{t('expl_entidad', 'Una entidad concreta')}</option>
            </select>
          </Campo>
          {form.explotacion === 'ENTIDAD' && (
            <Campo etiqueta={t('entidad', 'Entidad')}>
              <select required {...fc('arrendador_id')} className={CLASE_INPUT}>
                <option value="">—</option>
                {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </Campo>
          )}
          {/* Interruptor Sí/No, como «vivienda habitual» (04/11/2026, petición del usuario). */}
          <div className="flex items-end pb-1"><Casilla etiqueta={t('finalizado', 'Finalizado')} checked={form.finalizado} onChange={(v) => setForm((s) => ({ ...s, finalizado: v, fecha_rescision: v ? (s.fecha_rescision || hoy()) : '' }))} /></div>
          <div className="flex items-end pb-1 sm:col-span-2"><Casilla etiqueta={t('vivienda_habitual', 'Es la vivienda habitual del inquilino')} checked={form.es_vivienda_habitual_inquilino} onChange={(v) => setForm((s) => ({ ...s, es_vivienda_habitual_inquilino: v }))} /></div>
          {/* Suministros (15/12/2026, petición del usuario): qué dice el contrato de luz, agua, gas e internet. */}
          <Campo etiqueta={t('suministros', 'Suministros')}>
            <select {...fc('suministros')} className={CLASE_INPUT}>
              <option value="">{t('suministros_sin_revisar', '— Sin revisar —')}</option>
              {SUMINISTROS.map(([v, txt]) => <option key={v} value={v}>{t(`suministros_${v.toLowerCase()}`, txt)}</option>)}
            </select>
          </Campo>
          {/* Pagos distintos de la mensualidad (14/12/2026): solo con el contrato ya guardado. */}
          {form.id && <PagosDistintos ref={refPagos} propiedadId={propiedadId} contratoId={form.id} puedeEscribir={puedeEscribir} />}
          <Ayuda className="sm:col-span-full">{t('ayuda_contrato', 'El IVA y la retención salen de la modalidad. Si el inquilino no está en la lista, créalo en Gestión → Contactos.')}</Ayuda>
          <div className="flex justify-end gap-2 sm:col-span-full">
            <Button type="button" variant="secondary" onClick={() => setForm(null)}>{t('cancelar', 'Cancelar')}</Button>
            <Button type="submit" loading={ocupado}>{t('guardar', 'Guardar')}</Button>
          </div>
        </Recuadro>
        </div>
      )}

      {/* Columnas (15/12/2026, petición del usuario): recuadro de 3 líneas (espacio, inicio, renta), inquilinos y
          fecha fin (la real: la fecha en que terminó; vacía si sigue). Modalidad y recibos, al editar o en Recibos. */}
      <TablaTema columnas={[
        { texto: '' }, { texto: t('col_contrato', 'Contrato') }, { texto: t('inquilinos', 'Inquilinos') }, { texto: t('fecha_fin_real', 'Fecha fin') },
      ]}>
        {!contratos.length && <FilaVacia columnas={4}>{t('vacio', 'Esta propiedad todavía no tiene contratos.')}</FilaVacia>}
        {contratosOrdenados.map((c, i) => (
          <tr key={c.id} className={claseFila(i)}>
            <td className={`${TD} whitespace-nowrap`}>
              {puedeEscribir && <BotonFila icono={<Pencil size={15} />} titulo={t('editar', 'Editar contrato')} onClick={() => editar(c)} />}
              <Link to={`/cartera/recibos?contrato=${c.id}`} title={t('ver_recibos', 'Ver recibos')} aria-label={t('ver_recibos', 'Ver recibos')} className="inline-flex rounded-md p-1 transition-all hover:bg-surface-hover hover:text-on-surface-hover"><Receipt size={15} /></Link>
              {puedeEscribir && enCurso(c) && <BotonFila icono={<Ban size={15} />} titulo={`${t('finalizar', 'Finalizar')} ${queSeAlquila(c)}`} onClick={() => rescindir(c)} />}
            </td>
            {/* Recuadro verde si no está finalizado y rojo si lo está (colores del tema). Tres líneas: espacio, inicio y renta. */}
            <td className={TD}>
              <div title={`${c.codigo} · ${queSeAlquila(c)} · ${t('finalizado', 'Finalizado')}: ${enCurso(c) ? t('no', 'No') : t('si', 'Sí')}`}
                className={`inline-block rounded-lg border-2 px-3 py-1.5 select-text ${enCurso(c) ? 'border-success bg-success text-on-success' : 'border-destructive bg-destructive text-on-destructive'}`}>
                <div className="font-black">{c.espacios.length ? c.espacios.map((e) => corto(e.codigo) || e.nombre).join(' + ') : t('entera', 'Propiedad entera')}</div>
                <div className="font-mono text-xs">{fechaEs(c.fecha_inicio)}</div>
                <div className="font-mono text-xs">{c.renta_mensual == null || c.renta_mensual === '' ? '' : Math.round(Number(c.renta_mensual)).toLocaleString('es-ES')} €</div>
              </div>
            </td>
            <td className={TD}>
              {c.partes.length ? c.partes.map((p) => (
                <div key={p.id} className="mb-1 last:mb-0">
                  <div className="font-black tracking-tight">{p.nombre}{p.rol !== 'TITULAR' && <span className="ml-1 text-xs font-bold uppercase tracking-widest">· {p.rol}</span>}</div>
                  <div className="font-mono text-xs">{[docConTipo(p), fechaNac(p.fecha_nacimiento) && `${t('f_nacim', 'F. nacim.')} ${fechaNac(p.fecha_nacimiento)}`, p.telefono, p.email].filter(Boolean).join(' · ') || <SinDato />}</div>
                </div>
              )) : <SinDato />}
            </td>
            <td className={`${TD} font-mono`}>{fechaEs(c.fecha_rescision) || <SinDato />}</td>
          </tr>
        ))}
      </TablaTema>

      {/* Inquilinos por espacio (16/10/2026, petición del usuario). */}
      <h3 className="font-black tracking-tight text-on-surface2">{t('inquilinos_espacio', 'Inquilinos por espacio')}</h3>
      <TablaTema columnas={[
        { texto: t('espacio', 'Espacio') }, { texto: t('nombre_apellidos', 'Nombre y apellidos') },
        { texto: t('nro_doc', 'Nro doc.') }, { texto: t('telefono', 'Teléfono') }, { texto: t('email', 'Email') }, { texto: t('fin_salida', 'Fin contrato/Salida') },
      ]}>
        {filasInquilinos.map((f, i) => {
          const { p, contrato: c } = f;
          return (
            <tr key={f.clave} className={claseFila(i)}>
              <td className={TD}>
                {c ? (
                  <div title={`${t('finalizado', 'Finalizado')}: ${enCurso(c) ? t('no', 'No') : t('si', 'Sí')}`}
                    className={`inline-block rounded-lg border-2 px-3 py-1.5 font-black ${enCurso(c) ? 'border-success bg-success text-on-success' : 'border-destructive bg-destructive text-on-destructive'}`}>
                    {f.espacio}
                  </div>
                ) : <span className="font-black">{f.espacio}</span>}
              </td>
              {p ? (
                <>
                  <td className={TD}>{p.nombre}</td>
                  <td className={`${TD} font-mono`}>{docConTipo(p) || <SinDato />}</td>
                  <td className={`${TD} font-mono`}>{p.telefono || <SinDato />}</td>
                  <td className={TD}>{p.email || <SinDato />}</td>
                  <td className={`${TD} font-mono`}>{fechaEs(p.salida) || <SinDato />}</td>
                </>
              ) : <td colSpan={5} className={`${TD} text-xs font-black uppercase tracking-widest`}>{c ? <SinDato /> : t('libre', 'Libre: sin contrato vigente')}</td>}
            </tr>
          );
        })}
      </TablaTema>
    </div>
  );
}
