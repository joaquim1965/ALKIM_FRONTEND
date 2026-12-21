/**
 * CompraPestana — pestañas «Compra» y «Mejoras» de la ficha de la propiedad (05/10/2026).
 * `tipo`: 'compra' (gastos de adquisición) o 'mejoras'; `cabecera`: lo que va
 * encima (en Compra, el resumen de la compra).
 *
 * Desglose de lo que costó comprarla (notaría, registro, gestoría, inmobiliaria,
 * impuestos, tasación…): base, IVA y TOTAL. El total suma al valor de
 * adquisición y se reparte solo entre los titulares (pestaña Titulares).
 *
 * Al añadir un gasto se puede subir su factura (queda en Facturas, dentro de
 * «Valor de adquisición») y leerla: primero «Leer factura» (gratis, PDF con
 * texto) y, si falta algo, «Leer con IA» (proveedor de Auxiliares ▸ Claves de IA).
 *
 * Zona de subida siempre a la vista (08/12/2026): una factura abre el formulario; varias abren una ventana; se
 * suben todas, el lector propio rellena los campos de cada una y se ven todas en una tabla para revisarlas
 * (con «Leer con IA» en las que se quiera) antes de aceptar; al aceptar se guarda una línea por factura.
 * Las que no se aceptan (desmarcadas o al cancelar) se borran del todo: DELETE /files/:id/recien-subido.
 *
 * API: /propiedades/:id/gastos-compra[/:gasto] · /propiedades/:id/gastos-compra/leer · /files
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2, FileText, ScanText, Sparkles, Check, AlertTriangle, Files, Upload, ChevronRight } from 'lucide-react';
import Button from '../../components/UI/Button';
import ZonaArchivos from '../../components/UI/ZonaArchivos';
import { ventanaTrasError } from '../../utils/avisoVentana';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte, importeATexto, textoAImporte } from '../../utils/format';
import {
  Campo, Casilla, AvisoError, AvisoOk, SinDato, CLASE_INPUT, TablaTema, claseFila, TD, BotonFila, BotonAnadir, FilaVacia, VentanaModal,
} from '../../components/UI/TemaPagina';
import CampoFecha from '../../components/UI/CampoFecha';

async function pedir(url, opciones = {}) {
  const json = opciones.body && !(opciones.body instanceof FormData);
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), ...(json ? { 'Content-Type': 'application/json' } : {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : (b.message || `Error ${r.status}`));
  return b;
}

export const CONCEPTOS = [
  ['NOTARIA', 'Notaría'], ['REGISTRO', 'Registro de la Propiedad'], ['GESTORIA', 'Gestoría'],
  ['INMOBILIARIA', 'Inmobiliaria / intermediación'], ['IMPUESTO', 'Impuestos (ITP, IVA + AJD)'], ['TASACION', 'Tasación'], ['OTROS', 'Otros'],
];
// Mejoras (05/10/2026): la misma pantalla con otra lista de conceptos y otra ruta.
export const CONCEPTOS_MEJORA = [['OBRA', 'Obra / reforma'], ['INSTALACIONES', 'Instalaciones (luz, agua, gas, clima)'], ['EQUIPAMIENTO', 'Equipamiento fijo (cocina, baños)'], ['OTROS', 'Otros']];
const TIPOS = {
  compra: { ruta: 'gastos-compra', conceptos: null, categoria: 'FACT_VALOR_ADQUISICION', nombreCategoria: 'Valor de adquisición', conceptoInicial: 'NOTARIA' },
  mejoras: { ruta: 'mejoras', conceptos: CONCEPTOS_MEJORA, categoria: 'AMPLIACION_Y_MEJORAS', nombreCategoria: 'Ampliación y mejora', conceptoInicial: 'OBRA' },
};
// Nombre propuesto del archivo (02/12/2026, criterio del usuario): el concepto, sin «FACTURA» delante.
const NOMBRE_POR_CONCEPTO = {
  NOTARIA: 'NOTARIA', REGISTRO: 'REGISTRO DE LA PROPIEDAD', GESTORIA: 'GESTORIA', INMOBILIARIA: 'INMOBILIARIA',
  IMPUESTO: 'PAGO ITP', TASACION: 'TASACION', OTROS: 'OTROS', OBRA: 'OBRA', INSTALACIONES: 'INSTALACIONES', EQUIPAMIENTO: 'EQUIPAMIENTO',
};
const sinExtension = (n) => String(n || '').replace(/\.[^.]+$/, '');
const extensionDe = (n) => (/\.([^.]+)$/.exec(String(n || ''))?.[1] || '').toLowerCase();
const VACIO = { concepto: 'NOTARIA', descripcion: '', emisor_nombre: '', emisor_nif: '', numero_factura: '', fecha: '', base: '', iva: '', total: '', sin_justificante: false, archivo_id: null, leido_por: null, notas: '' };
const euros = (v) => (v == null || v === '' ? null : formatImporte(v, ''));
const fechaEs = (f) => (f ? f.split('-').reverse().join('/') : null);
const num = (v) => textoAImporte(v);   // coma, punto o miles (utils/format.js, 09/12/2026)
const IMPORTES = ['base', 'iva', 'total'];

export default function CompraPestana({ propiedadId, puedeEscribir, onCambio, tipo = 'compra', cabecera = null, version = 0 }) {
  const { t } = useTmTr(tipo === 'mejoras' ? 'Mejoras' : 'Compra');
  const { t: td } = useTmTr('Documentos'); // aviso de ya subidos (30/11/2026)
  const cfg = TIPOS[tipo];
  const LISTA = cfg.conceptos || CONCEPTOS;
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState(null);
  const [fichero, setFichero] = useState([]);
  const [archivoNombre, setArchivoNombre] = useState('');
  const [nombre, setNombre] = useState('');   // nombre del archivo sin extensión, editable (02/12/2026)
  const [catFactura, setCatFactura] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [avisosLectura, setAvisosLectura] = useState([]);
  const [ocupado, setOcupado] = useState(null);
  const [lote, setLote] = useState(null);   // subida de varias facturas (08/12/2026)
  // Ejercicios abiertos en la tabla (08/12/2026, como en Documentos). null = por defecto: abierto solo el más reciente.
  const [abiertosEj, setAbiertosEj] = useState(null);

  const cargar = useCallback(async () => {
    try { setDatos((await pedir(`/propiedades/${propiedadId}/${cfg.ruta}`)).data); }
    catch (e) { setError(e.message); setDatos({ lineas: [], totales: {} }); }
  }, [propiedadId, cfg.ruta]);
  useEffect(() => { cargar(); }, [cargar, version]);   // version: sube cuando se pasa una factura desde Documentos
  useEffect(() => {
    setCatFactura(null);
    pedir('/files/categorias?objeto=im_property')
      .then((b) => setCatFactura((b.data || []).find((c) => c.codigo === cfg.categoria)?.id || null)).catch(() => {});
  }, [cfg.categoria]);

  // Facturas soltadas en la zona de subida: una → formulario de una; varias → ventana de varias (08/12/2026).
  const soltarFacturas = (lista) => {
    if (!lista?.length) return;
    setError(''); setAviso('');
    if (lista.length === 1) {
      setAvisosLectura([]); setArchivoNombre(''); setForm({ ...VACIO, concepto: cfg.conceptoInicial });
      elegirFichero(lista);
    } else setLote({ ficheros: lista });
  };
  const nuevo = () => { setError(''); setAviso(''); setAvisosLectura([]); setFichero([]); setArchivoNombre(''); setNombre(''); setForm({ ...VACIO, concepto: cfg.conceptoInicial }); };
  const editar = (g) => {
    setError(''); setAviso(''); setAvisosLectura([]); setFichero([]); setArchivoNombre(g.archivo_nombre || ''); setNombre(sinExtension(g.archivo_nombre));
    // Los importes se muestran con coma y punto de millares (09/12/2026).
    setForm({ id: g.id, ...Object.fromEntries(Object.keys(VACIO).map((k) => [k, k === 'sin_justificante' ? Boolean(Number(g[k])) : IMPORTES.includes(k) ? importeATexto(g[k]) : (g[k] ?? (VACIO[k] === null ? null : ''))])) });
  };

  /** Al elegir el archivo, su nombre (sin extensión) pasa al campo «Nombre del archivo». */
  // Si ya estaba en los documentos del piso sin usar (08/12/2026), se usa ese documento en vez de subirlo otra vez.
  const elegirFichero = (lista) => {
    const ya = lista[0]?.archivoExistente;
    if (ya) { setFichero([]); setArchivoNombre(ya.nombre); setNombre(sinExtension(ya.nombre)); setForm((f) => ({ ...(f || { ...VACIO, concepto: cfg.conceptoInicial }), archivo_id: ya.id })); return; }
    setFichero(lista); if (lista[0]) setNombre(sinExtension(lista[0].name));
  };
  /** «Nombre propuesto»: el concepto (en mejoras, con la descripción). */
  const nombrePropuesto = () => {
    const base = NOMBRE_POR_CONCEPTO[form.concepto] || String(form.concepto || '').toUpperCase();
    return (tipo === 'mejoras' && form.descripcion ? `${base} ${form.descripcion}` : base).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 190);
  };
  const extActual = extensionDe(fichero[0]?.name || archivoNombre);

  // Sube la factura (si no estaba ya) y devuelve su id.
  const subirFactura = async () => {
    if (form.archivo_id) return form.archivo_id;
    if (!fichero[0]) throw new Error(t('falta_factura', 'Elige primero la factura.'));
    if (!catFactura) throw new Error(t('falta_tipo_actual', 'No está disponible el tipo documental «{tipo}».').replace('{tipo}', cfg.nombreCategoria));
    const fd = new FormData();
    fd.append('archivo', fichero[0]);
    fd.append('objeto_tabla', 'im_property');
    fd.append('objeto_id', propiedadId);
    fd.append('categoria_id', catFactura);
    fd.append('confidencial', '0');
    if (nombre.trim()) fd.append('nombre', nombre.trim());   // el nombre que se ve y con el que se descarga
    const { data } = await pedir('/files', { method: 'POST', body: fd });
    setForm((f) => ({ ...f, archivo_id: data.id }));
    setArchivoNombre(data.nombre_original || fichero[0].name);
    setNombre(sinExtension(data.nombre_original || fichero[0].name));
    setFichero([]);
    return data.id;
  };

  const leer = async (modo) => {
    setOcupado(modo); setError(''); setAvisosLectura([]);
    try {
      const archivoId = await subirFactura();
      const { data } = await pedir(`/propiedades/${propiedadId}/gastos-compra/leer`, { method: 'POST', body: JSON.stringify({ archivo_id: archivoId, modo }) });
      const d = data.datos || {};
      // Solo rellena lo que ha leído; lo que ya estaba escrito se respeta si no lo ha encontrado.
      setForm((f) => ({
        ...f, archivo_id: archivoId,
        ...Object.fromEntries(Object.entries(d).filter(([k, v]) => v != null && v !== '' && k in VACIO).map(([k, v]) => [k, String(v)])),
        leido_por: data.leido_por || f.leido_por,
      }));
      setAvisosLectura([...(data.avisos || []), ...(data.leido_por ? [`${t('leido_con', 'Leído con')}: ${data.leido_por}. ${t('revisa', 'Revisa los datos antes de guardar.')}`] : [])]);
    } catch (e) { setError(e.message); }
    finally { setOcupado(null); }
  };

  const guardar = async (ev) => {
    ev.preventDefault();
    setOcupado('guardar'); setError('');
    try {
      let archivoId = form.archivo_id;
      if (!archivoId && fichero[0]) archivoId = await subirFactura();
      // Ya estaba subido (al editar o tras «Leer factura»): si se ha cambiado el nombre, se renombra.
      else if (archivoId && nombre.trim() && nombre.trim().toLowerCase() !== sinExtension(archivoNombre).toLowerCase()) {
        await pedir(`/files/${archivoId}`, { method: 'PATCH', body: JSON.stringify({ nombre: nombre.trim() }) });
      }
      const { id, ...resto } = form;
      const cuerpo = { ...resto, archivo_id: archivoId || null, base: num(resto.base), iva: num(resto.iva), total: num(resto.total) };
      const { data } = await pedir(`/propiedades/${propiedadId}/${cfg.ruta}${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(cuerpo) });
      setForm(null); setFichero([]);
      setAviso(tipo === 'mejoras' ? t('guardada', 'Mejora guardada.') : data?.titulares
        ? t('repartido', 'Guardado. El total se ha repartido entre {n} titular(es) como gastos de adquisición.').replace('{n}', data.titulares)
        : t('guardado_sin_titulares', 'Guardado. Cuando añadas los titulares, el total se les repartirá.'));
      await cargar(); onCambio?.();
    } catch (e) { setError(e.message); }
    finally { setOcupado(null); }
  };

  const borrar = async (g) => {
    if (!window.confirm(t('confirmar_borrar', '¿Borrar el gasto «{c}»? La factura se queda en Documentos.').replace('{c}', g.emisor_nombre || g.concepto))) return;
    try { await pedir(`/propiedades/${propiedadId}/${cfg.ruta}/${g.id}`, { method: 'DELETE' }); await cargar(); onCambio?.(); } catch (e) { setError(e.message); }
  };

  const verFactura = async (archivoId) => {
    const ventana = window.open('', '_blank');
    try { const { data } = await pedir(`/files/${archivoId}/descarga?modo=ver`); ventana.opener = null; ventana.location.href = data.url; }
    catch (e) { ventanaTrasError(ventana, e); setError(e.message); }   // sin R2: aviso en la pestaña (02/12/2026)
  };

  // Base + IVA = total: si se escriben base e IVA, el total se propone solo.
  const cambiarImporte = (k, v) => setForm((f) => {
    const n = { ...f, [k]: v };
    if ((k === 'base' || k === 'iva') && num(n.base) != null && (num(n.iva) != null) && (f.total === '' || num(f.total) === Math.round(((num(f.base) || 0) + (num(f.iva) || 0)) * 100) / 100)) {
      n.total = importeATexto(Math.round((num(n.base) + num(n.iva)) * 100) / 100);
    }
    return n;
  });
  const fc = (k) => ({ value: form?.[k] ?? '', onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  // Al salir de un campo de importe, formato «1.234,56» (si lo escrito es un número).
  const alSalir = (k) => ({ onBlur: () => setForm((f) => (num(f?.[k]) == null ? f : { ...f, [k]: importeATexto(num(f[k])) })) });
  const nombreConcepto = (c) => t(`concepto_${c}`, (LISTA.find(([v]) => v === c) || [null, c])[1]);
  const descuadre = form && num(form.base) != null && num(form.iva) != null && num(form.total) != null
    && Math.abs(num(form.base) + num(form.iva) - num(form.total)) > 0.02;

  if (!datos) return <p className="text-xs font-bold uppercase tracking-widest">{t('cargando', 'Cargando…')}</p>;

  return (
    <div className="space-y-5">
      {cabecera}
      <AvisoError>{error}</AvisoError>
      <AvisoOk>{aviso}</AvisoOk>
      <div className="flex items-center gap-3">
        {puedeEscribir && !form && <BotonAnadir texto={tipo === 'mejoras' ? t('nueva', 'Añadir mejora') : t('nuevo', 'Añadir gasto de compra')} onClick={nuevo} pequeno />}
        <p className="text-sm font-bold">{tipo === 'mejoras'
          ? t('ayuda', 'Obras que aumentan el valor (no reparaciones). El TOTAL suma a la base de amortización del inmueble. La fecha de la factura decide el año.')
          : t('ayuda', 'Facturas de gastos de la compra e impuestos. El TOTAL suma al valor de adquisición y se reparte entre los titulares.')}</p>
      </div>

      {/* Zona de subida siempre a la vista (08/12/2026, petición del usuario): una factura → se abre el formulario
          con ella; varias → la ventana de varias facturas, que las sube y las lee directamente. */}
      {puedeEscribir && !form && !lote && (
        <ZonaArchivos ficheros={[]} onCambio={soltarFacturas} multiple accept=".pdf,.jpg,.jpeg,.png,.webp"
          comprobarSubidos textoYaSubidos={td('ya_subidos', 'Ya están subidos y no se cargarán:')} reutilizarEn={{ tabla: 'im_property', id: Number(propiedadId) }} textoReutilizados={td('reutilizados', 'Ya estaban subidos sin usar; se usarán los que hay:')} textoComprobando={td('comprobando_subidos', 'Comprobando si ya están subidos…')}
          textoPrincipal={t('varias_arrastra', 'Arrastra aquí las facturas (PDF o fotos)')} textoSecundario={t('o_elige_varias', 'o pulsa para elegirlas')} />
      )}

      {form && (
        <form onSubmit={guardar} className="grid gap-4 rounded-2xl border border-border p-4 rejilla-campos">
          {/* Factura y lectura */}
          <div className="space-y-2 sm:col-span-full">
            {form.archivo_id
              ? (
                <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
                  <FileText size={16} /> {archivoNombre || t('factura_subida', 'Factura subida')}
                  <BotonFila texto={t('ver', 'Ver')} onClick={() => verFactura(form.archivo_id)} />
                </div>
              )
              : !form.sin_justificante && (
                <ZonaArchivos ficheros={fichero} onCambio={elegirFichero} multiple={false} accept=".pdf,.jpg,.jpeg,.png,.webp"
                  comprobarSubidos textoYaSubidos={td('ya_subidos', 'Ya están subidos y no se cargarán:')} reutilizarEn={{ tabla: 'im_property', id: Number(propiedadId) }} textoReutilizados={td('reutilizados', 'Ya estaban subidos sin usar; se usarán los que hay:')} textoComprobando={td('comprobando_subidos', 'Comprobando si ya están subidos…')}
                  textoPrincipal={t('arrastra', 'Arrastra aquí la factura (PDF o foto)')} textoSecundario={t('o_elige', 'o pulsa para elegirla')} />
              )}
            {/* Nombre del archivo editable (02/12/2026, petición del usuario), como al subir en Documentos. */}
            {(form.archivo_id || fichero[0]) && (
              <Campo etiqueta={td('nombre_archivo', 'Nombre del archivo')}>
                <div className="flex flex-wrap items-stretch gap-2">
                  <input value={nombre} maxLength={190} onChange={(e) => setNombre(e.target.value)} disabled={Boolean(ocupado)}
                    className={`${CLASE_INPUT} min-w-0 flex-1 font-mono`} aria-label={td('nombre_archivo', 'Nombre del archivo')} />
                  {extActual && <span className="flex items-center rounded-xl border border-border px-3 font-mono text-sm font-black">.{extActual}</span>}
                  <Button type="button" variant="secondary" size="sm" disabled={Boolean(ocupado)} onClick={() => setNombre(nombrePropuesto())}>
                    {td('nombre_propuesto', 'Nombre propuesto')}
                  </Button>
                </div>
              </Campo>
            )}
            {(form.archivo_id || fichero[0]) && (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" size="sm" loading={ocupado === 'propio'} disabled={Boolean(ocupado)} leftIcon={<ScanText size={16} />} onClick={() => leer('propio')}>
                  {t('leer_factura', 'Leer factura')}
                </Button>
                <Button type="button" variant="secondary" size="sm" loading={ocupado === 'ia'} disabled={Boolean(ocupado)} leftIcon={<Sparkles size={16} />} onClick={() => leer('ia')}>
                  {t('leer_ia', 'Leer con IA')}
                </Button>
              </div>
            )}
            {avisosLectura.map((a) => <p key={a} className="flex items-start gap-2 text-sm font-bold"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{a}</p>)}
          </div>

          <Campo etiqueta={t('concepto', 'Concepto')} ancho="sm:col-span-2">
            <select {...fc('concepto')} className={CLASE_INPUT}>{LISTA.map(([v]) => <option key={v} value={v}>{nombreConcepto(v)}</option>)}</select>
          </Campo>
          <Campo etiqueta={t('emisor', 'Emisor')} ancho="sm:col-span-2"><input maxLength={200} {...fc('emisor_nombre')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('nif', 'NIF del emisor')}><input maxLength={20} {...fc('emisor_nif')} className={`${CLASE_INPUT} font-mono`} /></Campo>
          <Campo etiqueta={t('numero', 'Nº de factura')}><input maxLength={60} {...fc('numero_factura')} className={`${CLASE_INPUT} font-mono`} /></Campo>
          <Campo etiqueta={t('fecha', 'Fecha')}><CampoFecha {...fc('fecha')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('base', 'Base')}><input inputMode="decimal" value={form.base} onChange={(e) => cambiarImporte('base', e.target.value)} {...alSalir('base')} className={`${CLASE_INPUT} font-mono`} /></Campo>
          <Campo etiqueta={t('iva', 'IVA')}><input inputMode="decimal" value={form.iva} onChange={(e) => cambiarImporte('iva', e.target.value)} {...alSalir('iva')} className={`${CLASE_INPUT} font-mono`} /></Campo>
          <Campo etiqueta={t('total', 'Total')}><input required inputMode="decimal" {...fc('total')} {...alSalir('total')} className={`${CLASE_INPUT} font-mono font-black`} /></Campo>
          <Campo etiqueta={t('descripcion', 'Descripción')} ancho="sm:col-span-2"><input maxLength={200} {...fc('descripcion')} className={CLASE_INPUT} /></Campo>
          <div className="flex items-end pb-2 sm:col-span-full">
            <Casilla etiqueta={t('sin_justificante', 'Sin factura ni justificante')} checked={form.sin_justificante} onChange={(v) => setForm((f) => ({ ...f, sin_justificante: v }))} />
          </div>
          {form.sin_justificante && <p className="flex items-start gap-2 text-sm font-bold sm:col-span-full"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{t('aviso_sin_justificante', 'Sin justificante, Hacienda puede no aceptar este gasto si te lo pide.')}</p>}
          {descuadre && <p className="flex items-start gap-2 text-sm font-bold sm:col-span-full"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{t('descuadre', 'Base + IVA no coincide con el total (puede haber suplidos o retenciones).')}</p>}
          <div className="flex justify-end gap-2 sm:col-span-full">
            <Button type="button" variant="secondary" onClick={() => setForm(null)}>{t('cancelar', 'Cancelar')}</Button>
            <Button type="submit" loading={ocupado === 'guardar'} disabled={Boolean(ocupado)} leftIcon={<Check size={16} />}>{t('guardar', 'Guardar')}</Button>
          </div>
        </form>
      )}

      {lote && (
        <SubidaVarias iniciales={lote.ficheros} propiedadId={propiedadId} cfg={cfg} lista={LISTA} nombreConcepto={nombreConcepto} catFactura={catFactura} t={t} td={td}
          onCerrar={() => setLote(null)}
          onGuardadas={async (n, fallo = '') => { setLote(null); setAviso(t('varias_guardadas', '{n} factura(s) guardada(s).').replace('{n}', n)); setError(fallo); await cargar(); onCambio?.(); }} />
      )}

      <TablaTema columnas={[
        { texto: '' }, { texto: t('concepto', 'Concepto') }, { texto: t('emisor', 'Emisor') }, { texto: t('fecha', 'Fecha') },
        { texto: t('base', 'Base'), derecha: true }, { texto: t('iva', 'IVA'), derecha: true }, { texto: t('total', 'Total'), derecha: true }, { texto: t('factura', 'Factura') },
      ]}>
        {datos.lineas.length === 0 && <FilaVacia columnas={8}>{(tipo === 'mejoras' ? t('vacio', 'Todavía no hay mejoras.') : t('vacio', 'Todavía no hay gastos de compra.'))}</FilaVacia>}
        {/* Agrupadas por ejercicio (el año de la fecha), plegables como en Documentos; los totales van en la línea
            de cada ejercicio (08/12/2026, petición del usuario). */}
        {(() => {
          const grupos = gruposEjercicio(datos.lineas).reverse();   // del más reciente al más antiguo; «Sin fecha» primero → al final
          const orden = [...grupos.filter((x) => x.ejercicio), ...grupos.filter((x) => !x.ejercicio)];
          const abiertos = abiertosEj || new Set(orden.length ? [orden[0].ejercicio || 'sin'] : []);
          const plegarEj = (k) => setAbiertosEj(() => { const n = new Set(abiertos); if (n.has(k)) n.delete(k); else n.add(k); return n; });
          const suma = (items, k) => items.reduce((a, { f }) => a + (Number(f[k]) || 0), 0);
          return orden.flatMap(({ ejercicio, items }) => {
            const k = ejercicio || 'sin';
            const abierto = abiertos.has(k);
            return [
              <tr key={`ej-${k}`} className="bg-table-header text-on-table-header">
                <td className={TD} colSpan={4}>
                  <button type="button" onClick={() => plegarEj(k)} aria-expanded={abierto}
                    className="flex items-center gap-2 text-left text-sm font-black uppercase tracking-widest">
                    <ChevronRight size={16} className={`transition-transform ${abierto ? 'rotate-90' : ''}`} />
                    {ejercicio ? `${t('ejercicio', 'Ejercicio')} ${ejercicio}` : t('sin_anyo', 'Sin año')} ({items.length})
                  </button>
                </td>
                <td className={`${TD} text-right font-mono font-black`}>{euros(suma(items, 'base'))}</td>
                <td className={`${TD} text-right font-mono font-black`}>{euros(suma(items, 'iva'))}</td>
                <td className={`${TD} text-right font-mono font-black`}>{euros(suma(items, 'total'))}</td>
                <td className={TD} />
              </tr>,
              ...(abierto ? items.map(({ f: g }, i) => (
          <tr key={g.id} className={claseFila(i)}>
            <td className={`${TD} whitespace-nowrap`}>
              {puedeEscribir && <BotonFila icono={<Pencil size={15} />} titulo={t('editar', 'Editar')} onClick={() => editar(g)} />}
              {puedeEscribir && <BotonFila icono={<Trash2 size={15} />} titulo={t('borrar', 'Borrar')} onClick={() => borrar(g)} />}
            </td>
            <td className={TD}>{nombreConcepto(g.concepto)}{g.descripcion ? <div className="text-xs">{g.descripcion}</div> : null}</td>
            <td className={TD}>{g.tercero_nombre || g.emisor_nombre || <SinDato />}{g.emisor_nif ? <div className="font-mono text-xs">{g.emisor_nif}</div> : null}</td>
            <td className={TD}>{fechaEs(g.fecha) || <SinDato />}</td>
            <td className={`${TD} text-right font-mono`}>{euros(g.base) || <SinDato />}</td>
            <td className={`${TD} text-right font-mono`}>{euros(g.iva) || <SinDato />}</td>
            <td className={`${TD} text-right font-mono font-black`}>{euros(g.total)}</td>
            <td className={TD}>
              {g.archivo_id
                // Nombre del documento a la vista (02/12/2026, petición del usuario), seleccionable para el lector de pantalla.
                ? (
                  <span className="flex items-start gap-2">
                    <BotonFila icono={<FileText size={15} />} titulo={g.archivo_nombre || t('ver', 'Ver')} onClick={() => verFactura(g.archivo_id)} />
                    <span className="break-all text-xs font-bold">{g.archivo_nombre || t('factura_subida', 'Factura subida')}</span>
                  </span>
                )
                : Number(g.sin_justificante) ? <span className="text-xs font-black uppercase">{t('sin_justificante_corto', 'Sin justificante')}</span> : <SinDato />}
            </td>
          </tr>
              )) : []),
            ];
          });
        })()}
      </TablaTema>
    </div>
  );
}

/**
 * Ventana «Subir varias facturas» (08/12/2026, petición del usuario).
 * 1) Se eligen o arrastran varias facturas. 2) «Subir y leer»: se suben (quedan en Facturas, en su tipo) y el
 * lector propio rellena los campos de cada una. 3) Se revisan todas en la tabla: se pueden corregir, leer con IA
 * las que se quiera o quitar. 4) «Aceptar»: se guarda una línea (mejora o gasto de compra) por factura marcada.
 */
/** Ejercicio de una factura: el año de su fecha (AAAA-MM-DD o DD/MM/AAAA). */
const ejercicioDe = (fecha) => { const v = String(fecha || ''); return (v.match(/^(\d{4})-/) || v.match(/\/(\d{4})$/) || [])[1] || null; };
/** Las filas agrupadas por ejercicio (de menor a mayor; las que no tienen fecha, al final), cada una con su índice y por fecha. */
function gruposEjercicio(filas) {
  const mapa = new Map();
  filas.forEach((f, i) => { const e = ejercicioDe(f.fecha); if (!mapa.has(e)) mapa.set(e, []); mapa.get(e).push({ f, i }); });
  return [...mapa.entries()]
    .sort(([a], [b]) => (a == null) - (b == null) || String(a).localeCompare(String(b)))
    .map(([ejercicio, items]) => ({ ejercicio, items: items.sort((x, y) => String(x.f.fecha || '').localeCompare(String(y.f.fecha || '')) || x.i - y.i) }));
}

function SubidaVarias({ iniciales = [], propiedadId, cfg, lista, nombreConcepto, catFactura, t, td, onCerrar, onGuardadas }) {
  const [ficheros, setFicheros] = useState(iniciales);
  const [filas, setFilas] = useState(null);     // null = aún eligiendo
  const [trabajando, setTrabajando] = useState('');
  const [error, setError] = useState('');
  const [plegadosEj, setPlegadosEj] = useState(() => new Set());   // ejercicios plegados en la revisión (08/12/2026)

  const cambiar = (i, k, v) => setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, [k]: v } : f)));
  const aplicarLectura = (f, data) => {
    const d = data.datos || {};
    const nuevo = { ...f, leido_por: data.leido_por || f.leido_por, avisos: data.avisos || [] };
    for (const [k, v] of Object.entries(d)) if (v != null && v !== '' && k in VACIO) nuevo[k] = String(v);
    return nuevo;
  };
  // Las facturas subidas que no se aceptan se borran del todo de donde se subieron (R2 y Documentos) (08/12/2026).
  // Las que ya estaban en Documentos antes (reutilizadas) no se tocan. Si alguna no se puede quitar, se dice (08/12/2026).
  const quitarSubidas = async (lista) => {
    const fallidas = [];
    for (const f of lista.filter((x) => x.archivo_id && !x.reutilizada)) {
      try { await pedir(`/files/${f.archivo_id}/recien-subido`, { method: 'DELETE' }); } // eslint-disable-line no-await-in-loop
      catch (e) { fallidas.push(`${f.nombre}: ${e.message}`); }
    }
    const texto = fallidas.length ? `${t('varias_no_quitadas', 'No se han podido quitar de Documentos:')} ${fallidas.join(' · ')}` : '';
    if (texto) setError(texto);
    return texto;
  };
  const cancelar = async () => {
    if (trabajando) return;
    let fallo = '';
    if (filas?.some((f) => f.archivo_id)) { setTrabajando(t('varias_quitando', 'Quitando las facturas subidas…')); fallo = await quitarSubidas(filas); setTrabajando(''); }
    if (!fallo) onCerrar();
  };
  const leerUna = async (archivoId, modo) => (await pedir(`/propiedades/${propiedadId}/gastos-compra/leer`, { method: 'POST', body: JSON.stringify({ archivo_id: archivoId, modo }) })).data;

  // Sube todas y las lee con el lector propio (gratis); una a una para ver el avance.
  const subirYLeer = async () => {
    if (!ficheros.length) return;
    if (!catFactura) { setError(t('falta_tipo_actual', 'No está disponible el tipo documental «{tipo}».').replace('{tipo}', cfg.nombreCategoria)); return; }
    setError('');
    const res = [];
    for (let i = 0; i < ficheros.length; i += 1) {
      const fi = ficheros[i];
      setTrabajando(t('varias_leyendo', 'Subiendo y leyendo {i} de {n}: {f}').replace('{i}', i + 1).replace('{n}', ficheros.length).replace('{f}', fi.name));
      let fila = { ...VACIO, concepto: cfg.conceptoInicial, nombre: fi.name, incluir: true, avisos: [], error: '' };
      try {
        if (fi.archivoExistente) {   // ya estaba en los documentos del piso sin usar: se lee el que hay
          fila = { ...fila, archivo_id: fi.archivoExistente.id, nombre: fi.archivoExistente.nombre, reutilizada: true };
          fila = aplicarLectura(fila, await leerUna(fila.archivo_id, 'propio')); // eslint-disable-line no-await-in-loop
          res.push(fila); continue; // eslint-disable-line no-continue
        }
        const fd = new FormData();
        fd.append('archivo', fi); fd.append('objeto_tabla', 'im_property'); fd.append('objeto_id', propiedadId);
        fd.append('categoria_id', catFactura); fd.append('confidencial', '0'); fd.append('nombre', sinExtension(fi.name));
        const { data } = await pedir('/files', { method: 'POST', body: fd }); // eslint-disable-line no-await-in-loop
        fila = { ...fila, archivo_id: data.id, nombre: data.nombre_original || fi.name };
        fila = aplicarLectura(fila, await leerUna(data.id, 'propio')); // eslint-disable-line no-await-in-loop
      } catch (e) { fila.error = e.message; fila.incluir = Boolean(fila.archivo_id); }
      res.push(fila);
    }
    setTrabajando(''); setFilas(res);
  };

  // Llegan ya elegidas desde la zona de subida: se suben y se leen directamente, sin otro clic.
  const arrancado = React.useRef(false);
  useEffect(() => {
    if (!arrancado.current && iniciales.length && catFactura) { arrancado.current = true; subirYLeer(); }
  }, [catFactura]); // eslint-disable-line react-hooks/exhaustive-deps

  // Todas las que se han quedado sin total (escaneos y fotos, que el lector propio no puede leer), de una vez (08/12/2026).
  const sinLeer = (filas || []).map((f, i) => ({ f, i })).filter(({ f }) => f.incluir && f.archivo_id && num(f.total) == null);
  const leerIaFaltan = async () => {
    setError('');
    for (const [n, { f, i }] of sinLeer.entries()) {
      setTrabajando(t('varias_ia_faltan_n', 'Leyendo con IA {i} de {n}: {f}').replace('{i}', n + 1).replace('{n}', sinLeer.length).replace('{f}', f.nombre));
      try { const data = await leerUna(f.archivo_id, 'ia'); setFilas((fs) => fs.map((x, j) => (j === i ? aplicarLectura({ ...x, error: '' }, data) : x))); } // eslint-disable-line no-await-in-loop
      catch (e) { cambiar(i, 'error', e.message); }
    }
    setTrabajando('');
  };
  const leerIa = async (i) => {
    setTrabajando(t('varias_ia', 'Leyendo con IA: {f}').replace('{f}', filas[i].nombre)); setError('');
    try { const data = await leerUna(filas[i].archivo_id, 'ia'); setFilas((fs) => fs.map((f, j) => (j === i ? aplicarLectura({ ...f, error: '' }, data) : f))); }
    catch (e) { cambiar(i, 'error', e.message); }
    finally { setTrabajando(''); }
  };

  const aceptar = async () => {
    const marcadas = filas.filter((f) => f.incluir && f.archivo_id);
    const sinTotal = marcadas.filter((f) => num(f.total) == null);
    if (sinTotal.length) { setError(t('varias_sin_total', 'Falta el total en: {l}').replace('{l}', sinTotal.map((f) => f.nombre).join(', '))); return; }
    setError('');
    let n = 0;
    for (const f of marcadas) {
      setTrabajando(t('varias_guardando', 'Guardando {i} de {n}…').replace('{i}', n + 1).replace('{n}', marcadas.length));
      const { nombre, incluir, avisos, error: _e, reutilizada: _r, ...resto } = f; // eslint-disable-line no-unused-vars
      try {
        await pedir(`/propiedades/${propiedadId}/${cfg.ruta}`, { method: 'POST', body: JSON.stringify({ ...resto, base: num(resto.base), iva: num(resto.iva), total: num(resto.total) }) }); // eslint-disable-line no-await-in-loop
        n += 1;
      } catch (e) { setTrabajando(''); setError(`${f.nombre}: ${e.message}`); if (n) onGuardadas(n); return; }
    }
    // Las que se han desmarcado (o han fallado sin datos) no se guardan: se quitan de donde se subieron.
    const fallo = await quitarSubidas(filas.filter((f) => !f.incluir));
    setTrabajando('');
    onGuardadas(n, fallo);
  };

  const input = (i, k, extra = '') => (
    <input value={filas[i][k] ?? ''} onChange={(e) => cambiar(i, k, e.target.value)} disabled={Boolean(trabajando)} className={`${CLASE_INPUT} py-1 ${extra}`} aria-label={`${k} · ${filas[i].nombre}`} />
  );

  return (
    <VentanaModal ancho="max-w-7xl" icono={<Files size={20} />} titulo={t('varias', 'Subir varias facturas')} onCerrar={cancelar}>
      <div className="mt-4 space-y-4">
        <AvisoError>{error}</AvisoError>
        {trabajando && <p className="text-sm font-black select-text">{trabajando}</p>}
        {!filas && (
          <>
            <ZonaArchivos ficheros={ficheros} onCambio={setFicheros} multiple accept=".pdf,.jpg,.jpeg,.png,.webp"
              comprobarSubidos textoYaSubidos={td('ya_subidos', 'Ya están subidos y no se cargarán:')} reutilizarEn={{ tabla: 'im_property', id: Number(propiedadId) }} textoReutilizados={td('reutilizados', 'Ya estaban subidos sin usar; se usarán los que hay:')} textoComprobando={td('comprobando_subidos', 'Comprobando si ya están subidos…')}
              textoPrincipal={t('varias_arrastra', 'Arrastra aquí las facturas (PDF o fotos)')} textoSecundario={t('o_elige_varias', 'o pulsa para elegirlas')} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={onCerrar} disabled={Boolean(trabajando)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="button" leftIcon={<Upload size={16} />} onClick={subirYLeer} disabled={!ficheros.length} loading={Boolean(trabajando)}>
                {t('varias_subir', 'Subir y leer')} ({ficheros.length})
              </Button>
            </div>
          </>
        )}
        {filas && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold select-text">{t('varias_revisa', 'Revisa los datos leídos de cada factura. Puedes corregirlos, leer con IA las que falten o quitar las que no quieras guardar.')}</p>
              {sinLeer.length > 0 && (
                <Button type="button" variant="secondary" size="sm" leftIcon={<Sparkles size={16} />} onClick={leerIaFaltan} disabled={Boolean(trabajando)}>
                  {t('varias_ia_faltan', 'Leer con IA las que no tienen total')} ({sinLeer.length})
                </Button>
              )}
            </div>
            {/* Una tarjeta por factura en 2 líneas (08/12/2026, petición del usuario), para que se vean bien los datos.
                Agrupadas por ejercicio (el año de la fecha de la factura), y el ejercicio el primer dato de cada una (08/12/2026). */}
            <div className="space-y-6">
              {gruposEjercicio(filas).map(({ ejercicio, items }) => (
                <section key={ejercicio || 'sin'} className="space-y-5" aria-label={ejercicio ? `${t('ejercicio', 'Ejercicio')} ${ejercicio}` : t('sin_fecha', 'Sin fecha')}>
                  <h4 className="flex flex-wrap items-baseline gap-3 border-b-2 border-current pb-1 text-base font-black select-text">
                    <button type="button" aria-expanded={!plegadosEj.has(ejercicio || 'sin')} className="flex items-center gap-2"
                      onClick={() => setPlegadosEj((p) => { const n = new Set(p); const k = ejercicio || 'sin'; if (n.has(k)) n.delete(k); else n.add(k); return n; })}>
                      <ChevronRight size={18} className={`transition-transform ${plegadosEj.has(ejercicio || 'sin') ? '' : 'rotate-90'}`} />
                      {ejercicio ? `${t('ejercicio', 'Ejercicio')} ${ejercicio}` : t('ejercicio_sin_fecha', 'Sin fecha (sin ejercicio)')}
                    </button>
                    <span className="text-sm font-bold">
                      {t('varias_n_facturas', '{n} factura(s)').replace('{n}', items.length)} · {t('total', 'Total')}{' '}
                      <span className="font-mono">{items.reduce((a, { f }) => a + (f.incluir ? (num(f.total) || 0) : 0), 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €</span>
                    </span>
                  </h4>
              {!plegadosEj.has(ejercicio || 'sin') && items.map(({ f, i }) => {
                const et = (texto, hijo, clase = '') => (
                  <label className={`flex min-w-0 flex-col gap-1 ${clase}`}>
                    <span className="text-[11px] font-black uppercase tracking-widest">{texto}</span>
                    {hijo}
                  </label>
                );
                // 2 líneas (08/12/2026): el nombre del fichero, «Leer con IA» y los avisos van SOBRE el marco.
                return (
                  <div key={`${f.archivo_id || 'x'}-${i}`} className={`relative mt-3 rounded-xl border-2 px-3 pb-3 pt-4 ${f.incluir ? 'border-current' : 'border-current/30 opacity-60'}`}>
                    <div className="absolute -top-3 left-3 flex max-w-[60%] items-center gap-2 bg-surface1 px-2">
                      <input type="checkbox" checked={f.incluir} onChange={(e) => cambiar(i, 'incluir', e.target.checked)} disabled={!f.archivo_id || Boolean(trabajando)} className="h-4 w-4" aria-label={`${t('guardar', 'Guardar')}: ${f.nombre}`} />
                      <span className="truncate text-sm font-black select-text" title={f.nombre}>{f.nombre}</span>
                    </div>
                    {f.archivo_id && (
                      <div className="absolute -top-3.5 right-3 bg-surface1 px-1">
                        <Button type="button" variant="secondary" size="sm" leftIcon={<Sparkles size={14} />} onClick={() => leerIa(i)} disabled={Boolean(trabajando)}>
                          {t('leer_ia', 'Leer con IA')}
                        </Button>
                      </div>
                    )}
                    {/* Línea 1: ejercicio · concepto · emisor · NIF · nº */}
                    <div className="flex flex-wrap items-end gap-3">
                      {et(t('ejercicio', 'Ejercicio'), (
                        <span className={`${CLASE_INPUT} py-1 text-center font-mono font-black select-text`} title={t('ejercicio_ayuda', 'El año de la fecha de la factura')}>{ejercicioDe(f.fecha) || '—'}</span>
                      ), 'w-24')}
                      {et(t('concepto', 'Concepto'), (
                        <select value={f.concepto} onChange={(e) => cambiar(i, 'concepto', e.target.value)} disabled={Boolean(trabajando)} className={`${CLASE_INPUT} py-1`}>
                          {lista.map(([v]) => <option key={v} value={v}>{nombreConcepto(v)}</option>)}
                        </select>
                      ), 'w-64')}
                      {et(t('emisor', 'Emisor'), input(i, 'emisor_nombre'), 'min-w-56 flex-1')}
                      {et(t('nif', 'NIF del emisor'), input(i, 'emisor_nif', 'font-mono'), 'w-36')}
                      {et(t('numero', 'Nº de factura'), input(i, 'numero_factura', 'font-mono'), 'w-44')}
                    </div>
                    {/* Línea 2: fecha · base · IVA · total · descripción */}
                    <div className="mt-2 flex flex-wrap items-end gap-3">
                      {et(t('fecha', 'Fecha'), <CampoFecha value={f.fecha || ''} onChange={(e) => cambiar(i, 'fecha', e.target.value)} className={`${CLASE_INPUT} py-1`} />, 'w-44')}
                      {et(t('base', 'Base'), input(i, 'base', 'text-right font-mono'), 'w-32')}
                      {et(t('iva', 'IVA'), input(i, 'iva', 'text-right font-mono'), 'w-28')}
                      {et(t('total', 'Total'), input(i, 'total', 'text-right font-mono font-black'), 'w-32')}
                      {et(t('descripcion', 'Descripción'), input(i, 'descripcion'), 'min-w-64 flex-1')}
                    </div>
                    {(f.error || f.leido_por || (f.avisos || []).length > 0 || num(f.total) == null) && (
                      <p className="absolute -bottom-2.5 left-3 max-w-[90%] truncate bg-surface1 px-2 text-xs font-bold select-text"
                        title={[f.error, num(f.total) == null ? t('varias_falta_total', 'Falta el total') : '', f.leido_por ? `${t('leido_con', 'Leído con')}: ${f.leido_por}` : '', ...(f.avisos || [])].filter(Boolean).join(' · ')}>
                        {f.error && <span className="mr-3">⚠ {f.error}</span>}
                        {num(f.total) == null && !f.error && <span className="mr-3">⚠ {t('varias_falta_total', 'Falta el total')}</span>}
                        {f.leido_por && <span className="mr-3">{t('leido_con', 'Leído con')}: {f.leido_por}</span>}
                        {(f.avisos || []).map((a) => <span key={a} className="mr-3">· {a}</span>)}
                      </p>
                    )}
                  </div>
                );
              })}
                </section>
              ))}
            </div>
            <p className="text-xs font-bold select-text">{t('varias_nota2', 'Las facturas se han subido a los documentos del piso (tipo «{tipo}») para poder leerlas. Las que no se guarden (desmarcadas o al cancelar) se borran de ahí.').replace('{tipo}', cfg.nombreCategoria)}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={cancelar} disabled={Boolean(trabajando)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="button" leftIcon={<Check size={16} />} onClick={aceptar} loading={Boolean(trabajando)} disabled={!filas.some((f) => f.incluir && f.archivo_id)}>
                {t('varias_aceptar', 'Aceptar y guardar')} ({filas.filter((f) => f.incluir && f.archivo_id).length})
              </Button>
            </div>
          </>
        )}
      </div>
    </VentanaModal>
  );
}
