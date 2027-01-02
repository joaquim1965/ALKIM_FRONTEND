/**
 * Tesorería ▸ Conciliaciones (13/12/2026, petición del usuario).
 *
 * A la izquierda, panel fijo con la conciliación del movimiento elegido; a la derecha, la lista de
 * movimientos. Al pulsar otro movimiento, el panel enseña el suyo. Con ↑ ↓ se pasa al anterior o al
 * siguiente. «Proponer asignación» busca la mejor propuesta de cada movimiento sin conciliar del filtro;
 * «Aceptar las seguras» concilia de golpe solo las de 80 puntos o más sin rival cercano.
 *
 * Colores del tema: conciliado entero, ingreso con fondo verde (success) y gasto con fondo rojo
 * (destructive); conciliado en parte, solo una franja del mismo color a la izquierda.
 * Lógica en BACKEND/services/conciliaciones.js.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Sparkles, Check, X, Pencil, ListChecks, Square, SquareX, Star, ChevronUp, ChevronDown, ChevronsUpDown, ArrowLeftRight, Info } from 'lucide-react';
import { Button, Spinner } from '../../components/UI';
import { Modal } from '../../components/UI/Modal';
import { BotonAnadir } from '../../components/UI/TemaPagina';
import Toggle from '../../components/UI/Toggle';
import SelectLista from '../../components/UI/SelectLista';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { apiFetch, authHeaders } from '../../services/api';
import bancosService from '../../services/bancosService';
import useEmpresaActiva from '../../hooks/useEmpresaActiva';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte, formatFechaCorta, textoAImporte, formatFechaDocumento } from '../../utils/format';
import { CASILLAS_IRPF, nombreCasillaIrpf, destinoIrpf, sinCasillaPropia } from '../../utils/casillasIrpf';
import { ventanaTrasError } from '../../utils/avisoVentana';
import VisorFactura from '../../components/Documentos/VisorFactura';
import ExploradorDocumentos from '../../components/Documentos/ExploradorDocumentos';
import { useLadosCambiados } from '../../hooks/useLadosCambiados';
import { useStore } from '../../hooks/useStore';
import { TIPOS_HACIENDA } from '../../components/Documentos/DocumentosObjeto';

const pedir = async (ruta, opciones = {}) => {
  // Con FormData (subir un PDF, 24/12/2026) sin «Content-Type»: lo pone el navegador con su separador.
  const tipo = opciones.body instanceof FormData ? {} : { 'Content-Type': 'application/json' };
  const r = await apiFetch(ruta, { ...opciones, headers: { ...tipo, ...authHeaders(), ...opciones.headers } });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok || datos.success === false) throw Object.assign(new Error(datos.message || 'No se pudo completar la operación.'), { code: datos.code, datos: datos.datos });
  return datos;
};

// Abre un documento (p. ej. la póliza de una prima de seguro) en una pestaña nueva (23/12/2026).
const verDocumento = async (archivoId) => {
  const ventana = window.open('', '_blank');
  try { const { data } = await pedir(`/files/${archivoId}/descarga?modo=ver`); ventana.opener = null; ventana.location.href = data.url; }
  catch (e) { ventanaTrasError(ventana, e); }
};

/**
 * Nota de una conciliación, editable (23/12/2026, petición del usuario): el texto y un lápiz; al pulsarlo, un campo
 * con «Guardar» (o Intro) y «Cancelar» (o Esc). Con `siempre`, sin nota sale «Añadir nota».
 */
function NotaEditable({ c, t, onGuardar, siempre = false }) {
  const [texto, setTexto] = useState(null);   // null = sin editar
  const [error, setError] = useState('');
  const guardar = async () => {
    setError('');
    try { await onGuardar(texto); setTexto(null); } catch (e) { setError(e.message); }
  };
  if (texto !== null) {
    return (
      <div className="my-1 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={texto} maxLength={255} onChange={(e) => setTexto(e.target.value)} aria-label={t('nota', 'Nota')}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardar(); } if (e.key === 'Escape') setTexto(null); }}
          className="input-base h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm text-on-background" />
        <Button size="xs" onClick={guardar}>{t('guardar', 'Guardar')}</Button>
        <Button size="xs" variant="secondary" onClick={() => setTexto(null)}>{t('cancelar', 'Cancelar')}</Button>
        {error && <p className="w-full font-bold">⚠ {error}</p>}
      </div>
    );
  }
  if (!c.notas && !siempre) return null;
  return (
    <p className="flex items-start gap-1">
      {c.notas ? <span className="select-text">{c.notas}</span> : null}
      <button type="button" onClick={(e) => { e.stopPropagation(); setTexto(c.notas || ''); }} className={`rounded p-0.5 hover:opacity-80 ${c.notas ? '' : 'text-xs font-bold underline'}`}
        aria-label={c.notas ? t('editar_nota', 'Cambiar la nota') : t('anadir_nota', 'Añadir nota')} title={c.notas ? t('editar_nota', 'Cambiar la nota') : t('anadir_nota', 'Añadir nota')}>
        {c.notas ? <Pencil size={13} aria-hidden="true" /> : t('anadir_nota', 'Añadir nota')}
      </button>
    </p>
  );
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (periodo) => {
  if (!periodo) return '';
  const [a, m] = String(periodo).split('-').map(Number);
  return `${MESES[m - 1]} ${a}`;
};
/** Nombre de un concepto del catálogo en el idioma de la web (16/12/2026: nombres en los 4 idiomas). */
const nombreConcepto = (k, idioma) => (k ? (k[`nombre_${idioma}`] || k.nombre_es) : '');
/** Función «código → nombre» para un catálogo y un idioma. */
const nombrador = (conceptos, idioma) => (codigo) => nombreConcepto(conceptos.find((k) => k.codigo === codigo), idioma) || codigo;
/**
 * Importe escrito → número. Admite «665», «665,50», «665.50», «1.335», «1.335,00» y con «€» o espacios (20/12/2026: con
 * el «€» que traía la casilla del lápiz daba NaN y el servidor contestaba «mismo signo»). Lo que no es un importe: NaN.
 */
const aNumero = (v) => textoAImporte(v) ?? NaN;   // la regla de todo ALKIM (utils/format.js, 26/12/2026)
const importeParaEditar = (n) => Math.abs(Number(n)).toFixed(2).replace('.', ',');
const LLAVE_ANCHO = 'alkim.conciliaciones.anchoPanel';
const ANCHO_MIN = 20;
const ANCHO_MAX = 75;
const anyoActual = new Date().getFullYear();
/** El ejercicio se convierte en fechas para el servidor: del 1 de enero al 31 de diciembre. */
// Con `desde`/`hasta` (enlace «Conciliar» del IRPF, 16/12/2026) mandan esas fechas en lugar del ejercicio.
const conFechas = ({ ejercicio, desde, hasta, ...resto }) => ({
  ...resto, desde: desde || (ejercicio ? `${ejercicio}-01-01` : ''), hasta: hasta || (ejercicio ? `${ejercicio}-12-31` : ''),
});
// «Año por: Año fiscal» (22/12/2026, petición del usuario): la lista pide los movimientos imputados al ejercicio, tengan la
// fecha que tengan (sin fechas). Las propuestas siguen yendo por fechas.
const conFiltroLista = (f) => (f.por === 'fiscal' && !f.desde ? { cuenta: f.cuenta, estado: f.estado, por: 'fiscal', anio: f.ejercicio } : conFechas(f));
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** «MIQUEL ROMEU - BS»: el alias y la abreviatura del banco (petición del usuario, 13/12/2026). */
const nombreCuenta = (c) => (c.banco_abreviatura ? `${c.alias} - ${c.banco_abreviatura}` : c.alias);

/**
 * Semáforo del encaje de una propuesta (16/12/2026, petición del usuario; antes «N puntos», que se confundía con
 * el importe): verde de 80 en adelante (las seguras), amarillo de 30 a 79, rojo por debajo de 30. El lector de
 * pantalla lee «Encaje alto/medio/bajo (N %)».
 */
function Semaforo({ puntos, t }) {
  const nivel = puntos >= 80 ? 'alto' : puntos >= 30 ? 'medio' : 'bajo';
  const color = { alto: 'bg-success-border', medio: 'bg-warning-border', bajo: 'bg-destructive-border' }[nivel];
  const texto = t(`encaje_${nivel}`, { alto: 'Encaje alto', medio: 'Encaje medio', bajo: 'Encaje bajo' }[nivel]);
  return (
    <span className="inline-flex items-center gap-1 align-middle" title={`${texto} (${puntos} %)`}>
      <span aria-hidden="true" className={`inline-block h-3 w-3 shrink-0 rounded-full border border-white ${color}`} />
      <span className="sr-only">{`${texto} (${puntos} %)`}</span>
    </span>
  );
}

/** Estrella de «coincide todo» o propuesta segura: el verde del círculo, algo mayor que él (31/12/2026, petición del usuario). */
function EstrellaVerde({ className = '' }) {
  return <Star size={18} strokeWidth={2} fill="var(--color-success-border)" color="var(--color-success-border)" className={`inline shrink-0 align-[-3px] ${className}`} aria-hidden="true" />;
}

/**
 * Marca de una propuesta de factura (28/12/2026, petición del usuario; la calcula nivelEncaje en el backend):
 * estrella verde = todo coincide; círculo verde = importe y empresa (o NIF) a menos de 30 días; amarillo = lo mismo a
 * 30 días o más, o importe exacto y 5 días o menos sin que coincida la empresa (`sinEmpresa`, 31/12/2026); rojo = el resto. El lector de pantalla lee el nombre.
 */
function MarcaEncaje({ nivel, sinEmpresa = false, t }) {
  const texto = nivel === 'amarillo' && sinEmpresa ? t('marca_amarillo_sin_empresa', 'Importe y fecha; la empresa no coincide') : t(`marca_${nivel}`, { estrella: 'Coincide todo', verde: 'Importe y empresa, menos de 30 días', amarillo: 'Importe y empresa, 30 días o más', rojo: 'Coincide poco' }[nivel] || '');
  if (nivel === 'estrella') {
    return (
      <span className="inline-flex items-center align-middle" title={texto}>
        <EstrellaVerde />
        <span className="sr-only">{texto}</span>
      </span>
    );
  }
  const color = { verde: 'bg-success-border', amarillo: 'bg-warning-border' }[nivel] || 'bg-destructive-border';
  return (
    <span className="inline-flex items-center align-middle" title={texto}>
      <span aria-hidden="true" className={`inline-block h-3 w-3 shrink-0 rounded-full border border-white ${color}`} />
      <span className="sr-only">{texto}</span>
    </span>
  );
}

/** Propuesta de factura en tres líneas, sin negrita (28/12/2026, petición del usuario): fecha  marca  importe / empresa / nota.
 * Entre fecha e importe, solo espacio: un guion se confundiría con el signo del importe. */
function PropuestaFactura({ p, m, t }) {
  // Junto al círculo, «total de la factura VS importe del movimiento» (29/12/2026, petición del usuario): antes salía la
  // parte del pago que se le asigna y parecía que el importe coincidía.
  const total = p.total == null ? Math.abs(Number(p.importe)) : Number(p.total);
  const pago = Math.abs(Number(m.importe));   // si coincide con la factura, no se enseña el «VS»
  return (
    <span className="flex flex-col font-normal">
      <span>{formatFechaDocumento(p.fecha_factura)}<span className="mx-2"><MarcaEncaje nivel={p.nivel || 'rojo'} sinEmpresa={!p.motivos.some((x) => /emisor/.test(x))} t={t} /></span><span className="font-mono">{formatImporte(total)}{Math.abs(Math.abs(total) - pago) > 0.004 ? ` VS ${formatImporte(pago)}` : ''}</span></span>
      <span>{p.emisor_nombre}{p.numero_factura ? ` · ${p.numero_factura}` : ''}</span>
      <span>{p.motivos.join(', ')}</span>
    </span>
  );
}

/** Importe de una propuesta. En una compensación, la fecha y el importe del otro movimiento (29/12/2026, petición del usuario). */
function ImportePropuesta({ p }) {
  if (!p.compensa_fecha) return <span className="font-mono">{formatImporte(p.importe)}</span>;
  return <span className="font-mono">{formatFechaCorta(p.compensa_fecha)}<span className="ml-4">{formatImporte(p.compensa_importe)}</span></span>;
}

/** Clases de la fila según si es ingreso o gasto y cuánto está conciliado. */
function claseFila(m, elegida) {
  const ingreso = Number(m.importe) > 0;
  let base = 'border-b border-border cursor-pointer';
  if (m.conciliado === 'SI') base += ingreso ? ' bg-success text-on-success' : ' bg-destructive text-on-destructive';
  else if (m.conciliado === 'PARCIAL') base += ` bg-table-row text-on-table-row border-l-4 ${ingreso ? 'border-l-success-border' : 'border-l-destructive-border'}`;
  else base += ' bg-table-row text-on-table-row hover:bg-table-row-hover hover:text-on-table-row-hover';
  if (elegida) base += ' outline outline-2 -outline-offset-2 outline-focus-outline';
  return base;
}

/**
 * Justificante de una parte conciliada sin factura (24/12/2026, petición del usuario). Con documento: su nombre, «Ver» y
 * «Quitar». Sin él: «Subir o arrastrar PDF» (a la carpeta elegida del piso) o «Elegir de los documentos» (buscador).
 * Si la parte va a la renta y no tiene, «⚠ Falta el justificante».
 */
function Justificante({ c, t, parte, onCambio, onVer }) {
  const [abierto, setAbierto] = useState(false);
  const [ops, setOps] = useState(null);   // { carpetas, carpeta_propuesta, documentos }
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!abierto) return undefined;
    const r = setTimeout(() => {
      pedir(`/conciliaciones/${c.id}/justificante`)
        .then((x) => setOps(x))
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(r);
  }, [abierto, c.id]);
  const hacer = async (fn) => {
    setError(''); setOcupado(true);
    try { await fn(); setAbierto(false); await onCambio(); } catch (e) { setError(e.message); } finally { setOcupado(false); }
  };
  const poner = (archivoId) => hacer(() => pedir(`/conciliaciones/${c.id}/justificante`, { method: 'PUT', body: JSON.stringify({ archivo_id: archivoId }) }));
  // Subir un PDF a la carpeta abierta en el explorador (24/12/2026, petición del usuario: «subirlo desde él»).
  const subir = (fichero, destino) => {
    if (!fichero) return;
    if (!destino?.carpeta) { setError(t('just_elige_carpeta', 'Abre primero la carpeta donde se guarda.')); return; }
    hacer(() => {
      const fd = new FormData();
      fd.append('pdf', fichero); fd.append('categoria_id', destino.carpeta); fd.append('tabla', destino.tabla); fd.append('objeto_id', destino.id);
      return pedir(`/conciliaciones/${c.id}/justificante`, { method: 'POST', body: fd });
    });
  };
  const nombre = c.archivo_poliza ? `${t('poliza', 'Póliza')} ${c.archivo_poliza}` : (c.archivo_nombre_original || c.archivo_nombre || '');
  return (
    <div className="my-1 space-y-1">
      {c.archivo_id ? (
        <p className="flex flex-wrap items-center gap-2">
          <span className="select-text">{t('justificante_es', 'Justificante: {n}').replace('{n}', nombre)}</span>
          {/* «Ver» abre el visor con los datos al lado del documento (24/12/2026, petición del usuario). */}
          <button type="button" onClick={() => {
            const [tabla, oid, extension, tipoHacienda, categoriaId, casilla] = String(c.archivo_info || '').split('|');
            const ruta = tabla === 'im_property' ? oid : tabla === 'm_company' ? `entidad/${oid}` : null;
            if (onVer && ruta) onVer({ ruta, archivo: { id: c.archivo_id, nombre_original: c.archivo_nombre_original || c.archivo_nombre, extension, tipo_hacienda: tipoHacienda || null, categoria_id: categoriaId ? Number(categoriaId) : null, factura_casilla_irpf: casilla || '' } });
            else verDocumento(c.archivo_id);
          }} className="font-bold underline">{t('ver', 'Ver')}</button>
          <button type="button" disabled={ocupado} onClick={() => poner(null)} className="font-bold underline">{t('quitar', 'Quitar')}</button>
        </p>
      ) : (
        <p className="flex flex-wrap items-center gap-2">
          {parte?.falta && <span className="select-text font-bold">⚠ {t('falta_justificante', 'Falta el justificante (va a la renta)')}</span>}
          <button type="button" onClick={() => setAbierto((v) => !v)} className="font-bold underline" aria-expanded={abierto}>
            {t('poner_justificante', 'Poner justificante')}
          </button>
        </p>
      )}
      {abierto && (
        <div className="space-y-2 rounded-md border border-border bg-surface1 p-2 text-on-surface1">
          {error && <p role="alert" className="select-text font-bold text-destructive-text">⚠ {error}</p>}
          {/* O uno de los ya subidos, por su ruta (24/12/2026, petición del usuario): Propiedades o Entidades ▸ cuál ▸
              carpetas y subcarpetas (sin Multimedia) ▸ documento. Empieza en el piso (o la entidad) de la cuenta. */}
          {ops && <ExploradorDocumentos t={t} inicio={{ tabla: ops.tabla, id: ops.objeto_id, carpeta: ops.carpeta_propuesta }} ocupado={ocupado}
            onElegir={(id) => poner(id)} onSubir={subir} />}
        </div>
      )}
    </div>
  );
}

/** Valor por el que se ordena cada columna de la lista (23/12/2026, petición del usuario). */
const ORDEN_ESTADO = { NO: 0, PARCIAL: 1, SI: 2 };
const COLUMNAS_ORDEN = {
  estado: (m) => ORDEN_ESTADO[m.conciliado] ?? 0,
  recibo: (m) => ({ PENDIENTE: 1, DESCARGADO: 2, ERROR: 3, GUARDADO: 4 }[m.recibo_estado] || 0),
  fecha: (m) => String(m.fecha || ''),
  importe: (m) => Number(m.importe) || 0,
  concepto: (m) => String(m.concepto_bancario || ''),
  anio: (m) => Number(m.anio_imputado) || 0,
  bc: (m) => String(m.beneficio_casilla || ''),
};

/** Cabecera que ordena: botón con la flecha (arriba = de menor a mayor). `aria-sort` para el lector de pantalla. */
function Cabecera({ col, orden, onOrdenar, titulo, derecha = false, className = '', children }) {
  const activo = orden?.col === col;
  const Flecha = !activo ? ChevronsUpDown : orden.dir === 'asc' ? ChevronUp : ChevronDown;
  return (
    <th className={`p-2 ${derecha ? 'text-right' : ''} ${className}`} aria-sort={activo ? (orden.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onOrdenar(col)} title={titulo} className={`inline-flex items-center gap-0.5 whitespace-nowrap font-bold ${derecha ? 'flex-row-reverse' : ''}`}>
        {children}
        <Flecha size={12} className="shrink-0" aria-hidden="true" />
      </button>
    </th>
  );
}

export default function ConciliacionesPage() {
  const [visorFactura, setVisorFactura] = useState(null);   // { ruta, archivo }: estrella de una factura (23/12/2026)
  const { t, language } = useTmTr('Conciliaciones');
  const { t: tDoc } = useTmTr('Documentos');   // nombres de los tipos para Hacienda del visor de facturas
  const idioma = ['es', 'en', 'ca', 'fr'].includes(language) ? language : 'es';
  const empresaActiva = useEmpresaActiva();
  // Catálogo de conceptos (16/12/2026): Renta, Fianza cobrada, Factura, Fianza devuelta, Traspaso…
  const [conceptos, setConceptos] = useState([]);
  const [verConceptos, setVerConceptos] = useState(false);
  const cargarConceptos = useCallback(() => pedir('/conciliaciones/conceptos').then((r) => setConceptos(r.conceptos || [])).catch(() => setConceptos([])), []);
  useEffect(() => { cargarConceptos(); }, [cargarConceptos]);
  // Categorías de «Otro gasto»: quitadas el 23/12/2026 (petición del usuario); cada gasto es un concepto con «Cómo cuenta».
  const nombreDe = useMemo(() => nombrador(conceptos, idioma), [conceptos, idioma]);
  const [cuentas, setCuentas] = useState([]);
  // Por defecto «Todos»: en la vista normal se ven los conciliados con su color (13/12/2026).
  // Desde el IRPF (16/12/2026) llegan en la dirección la cuenta, unas fechas y el tipo: ?cuenta=13&desde=…&hasta=…&tipo=ingreso.
  // F5 (23/12/2026, petición del usuario): todo lo que se está viendo (cuenta, ejercicio, ver, tipo, texto, año fiscal,
  // recibos y el movimiento elegido) se guarda en la dirección; al recargar se vuelve a la misma pantalla.
  const [params, setParams] = useSearchParams();
  const [filtro, setFiltro] = useState(() => {
    const desde = FECHA.test(params.get('desde') || '') ? params.get('desde') : '';
    const hasta = FECHA.test(params.get('hasta') || '') ? params.get('hasta') : '';
    const ej = /^\d{4}$/.test(params.get('ejercicio') || '') ? params.get('ejercicio') : '';
    return {
      cuenta: /^\d+$/.test(params.get('cuenta') || '') ? params.get('cuenta') : '',
      ejercicio: ej || (desde ? desde.slice(0, 4) : String(anyoActual)),
      estado: /^[A-Za-z_]+$/.test(params.get('estado') || '') ? params.get('estado') : '',
      desde, hasta, por: params.get('por') === 'fecha' ? '' : 'fiscal',
    };
  });
  const [hayConciliadas, setHayConciliadas] = useState(false); // ya se ha conciliado algo en esta tanda
  const [ejercicios, setEjercicios] = useState([anyoActual]);
  const [movimientos, setMovimientos] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [elegido, setElegido] = useState(() => (/^\d+$/.test(params.get('mov') || '') ? Number(params.get('mov')) : null));
  const [propuestas, setPropuestas] = useState(null); // { porMovimiento: Map, seguras }
  const [proponiendo, setProponiendo] = useState(false);
  const [aviso, setAviso] = useState('');
  const [encima, setEncima] = useState(null);     // fila con el cursor encima
  // Varias filas marcadas (28/12/2026, petición del usuario): con Ctrl+clic o Ctrl+Intro se marcan más movimientos y la
  // conciliación que se haga en el panel (concepto, gasto del año, casilla, notas) se pone también en todos ellos.
  const [marcados, setMarcados] = useState(() => new Set());
  const [verAyudaMarcar, setVerAyudaMarcar] = useState(false);
  const alternarMarca = (id) => setMarcados((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [versionPanel, setVersionPanel] = useState(0);
  // Asistente (24/12/2026): el movimiento elegido es «este» para la IA.
  const setFilaAsistente = useStore((x) => x.setFilaAsistente);
  const lista = useRef(null);
  // Filtro de texto sobre la lista (15/12/2026, petición del usuario): concepto, importe o fecha.
  const [texto, setTexto] = useState(() => params.get('q') || '');
  // Tipo (15/12/2026, petición del usuario): ingresos (suman saldo, importe > 0) o gastos (restan, < 0).
  const [tipo, setTipo] = useState(() => (['ingreso', 'gasto'].includes(params.get('tipo')) ? params.get('tipo') : ''));
  // «Sin justificante» (24/12/2026): solo los movimientos que van a la renta y no tienen documento.
  const [sinJust, setSinJust] = useState(() => params.get('sinjust') === '1');
  const [mostrarSaldo, setMostrarSaldo] = useState(false);
  // Ordenar por cualquier columna (23/12/2026, petición del usuario): un clic en la cabecera ordena de menor a mayor,
  // otro de mayor a menor y un tercero vuelve al orden de siempre (por fecha). Se guarda en la dirección («orden=fecha.desc»).
  const [orden, setOrden] = useState(() => {
    const [col, dir] = String(params.get('orden') || '').split('.');
    return (COLUMNAS_ORDEN[col] || col === 'propuesta') && ['asc', 'desc'].includes(dir) ? { col, dir } : null;
  });
  const ordenarPor = (col) => { lista.current?.scrollTo?.({ top: 0 }); ordenar2(col); };
  const ordenar2 = (col) => setOrden((o) => (!o || o.col !== col ? { col, dir: 'asc' } : o.dir === 'asc' ? { col, dir: 'desc' } : null));

  useEffect(() => {
    // Por nombre de cuenta, alfabéticamente.
    bancosService.getDashboard()
      .then((r) => setCuentas([...(r.accounts || [])].sort((a, b) => nombreCuenta(a).localeCompare(nombreCuenta(b), 'es'))))
      .catch(() => setCuentas([]));
    pedir('/conciliaciones/ejercicios')
      .then((r) => { if (r.ejercicios?.length) setEjercicios(r.ejercicios); })
      .catch(() => {});
  }, [empresaActiva]);

  const consulta = useMemo(() => {
    const p = new URLSearchParams();
    Object.entries(conFiltroLista(filtro)).forEach(([k, v]) => { if (v) p.set(k, v); });
    return p.toString();
  }, [filtro]);

  const cargar = useCallback(async () => {
    setCargando(true); setError('');
    try {
      const r = await pedir(`/conciliaciones/movimientos?${consulta}`);
      setMovimientos(r.movimientos || []);
    } catch (e) { setError(e.message); }
    finally { setCargando(false); }
  }, [consulta]);

  useEffect(() => { cargar(); setPropuestas(null); }, [cargar, empresaActiva]);

  // Cambiar el ejercicio quita las fechas que llegaron del IRPF.
  const cambiar = (e) => setFiltro((f) => ({ ...f, [e.target.name]: e.target.value, ...(e.target.name === 'ejercicio' ? { desde: '', hasta: '' } : {}) }));

  // Tras «Proponer asignación», dos grupos: arriba los que tienen propuesta, debajo el resto
  // (petición del usuario, 13/12/2026). Los conciliados desde la propuesta se quedan arriba, en verde o
  // rojo, para que las filas no salten de sitio mientras se trabaja.
  const visibles = useMemo(() => {
    const sinAcentos = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const trozos = sinAcentos(texto).split(/\s+/).filter(Boolean);
    const base = sinJust ? movimientos.filter((m) => m.falta_justificante > 0) : movimientos;
    const delTipo = tipo === 'ingreso' ? base.filter((m) => Number(m.importe) > 0)
      : tipo === 'gasto' ? base.filter((m) => Number(m.importe) < 0) : base;
    const conOrden = (lista) => {
      if (!orden) return lista;
      const valor = orden.col === 'propuesta' ? (m) => propuestas?.porMovimiento.get(m.id)?.mejor?.puntos ?? -1 : COLUMNAS_ORDEN[orden.col];
      const signo = orden.dir === 'desc' ? -1 : 1;
      return [...lista].sort((a, b) => {
        const x = valor(a); const y = valor(b);
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'es', { numeric: true, sensitivity: 'base' });
        return c * signo || String(a.fecha).localeCompare(String(b.fecha)) || a.id - b.id;
      });
    };
    if (!trozos.length) return conOrden(delTipo);
    // Cada palabra tiene que aparecer en el concepto, el importe (como se ve, sin puntos o con punto decimal: 190.30) o la fecha.
    return conOrden(delTipo.filter((m) => {
      const imp = formatImporte(m.importe);
      const donde = sinAcentos(`${m.concepto_bancario} ${imp} ${imp.replace(/\./g, '')} ${Number(m.importe).toFixed(2)} ${formatFechaCorta(m.fecha)} ${new Date(m.fecha).toLocaleDateString('es-ES')} ${String(formatFechaCorta(m.fecha)).replace(/-/g, '/')}`);
      return trozos.every((x) => donde.includes(x));
    }));
  }, [movimientos, texto, tipo, orden, propuestas, sinJust]);
  // Con un orden elegido en la cabecera (25/12/2026, fallo visto por el usuario: «no consigo los más antiguos arriba»),
  // la lista es UNA: antes se ordenaba dentro de cada grupo y los más antiguos, si no tenían propuesta, quedaban
  // debajo de todos los «Con propuesta». Sin orden elegido, los dos grupos de siempre.
  const agrupar = Boolean(propuestas) && !orden;
  const [conPropuesta, resto] = useMemo(() => {
    if (!propuestas) return [[], visibles];
    if (!agrupar) return [visibles, []];
    const arriba = []; const abajo = [];
    for (const m of visibles) (propuestas.porMovimiento.has(m.id) ? arriba : abajo).push(m);
    return [arriba, abajo];
  }, [visibles, propuestas, agrupar]);
  const ordenados = useMemo(() => [...conPropuesta, ...resto], [conPropuesta, resto]);
  // La columna «Año» solo aparece si algún movimiento de la lista se imputa a otro año (22/12/2026).
  const conAnio = useMemo(() => visibles.some((m) => m.anio_imputado), [visibles]);
  // «Ver recibos» (23/12/2026, petición del usuario): una casilla delante de cada cargo para añadirlo o quitarlo de
  // «Recibos a descargar» (Tesorería ▸ Recibos del banco). Por defecto, No: la vista de siempre.
  const [verRecibos, setVerRecibos] = useState(() => params.get('recibos') === '1');
  // Al encender o apagar «Ver recibos» (26/12/2026, petición del usuario) la lista no se mueve: la fila que estaba arriba
  // sigue arriba, en el mismo sitio, y se ve la columna nueva de la izquierda (la casilla), aunque la lista estuviera
  // desplazada a la derecha. El orden elegido no cambia.
  const cambiarVerRecibos = (v) => {
    const sec = lista.current;
    let ancla = null;
    if (sec) {
      const arriba = sec.getBoundingClientRect().top + (sec.querySelector('thead')?.getBoundingClientRect().height || 0);
      const fila = [...sec.querySelectorAll('tbody tr[data-mov]')].find((tr) => tr.getBoundingClientRect().bottom > arriba + 1);
      if (fila) ancla = { id: fila.dataset.mov, y: fila.getBoundingClientRect().top - sec.getBoundingClientRect().top };
    }
    setVerRecibos(v);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const s2 = lista.current;
      if (!s2) return;
      s2.scrollLeft = 0;
      const fila = ancla && s2.querySelector(`tbody tr[data-mov="${ancla.id}"]`);
      if (fila) s2.scrollTop += (fila.getBoundingClientRect().top - s2.getBoundingClientRect().top) - ancla.y;
    }));
  };
  // Desde un documento conciliado (23/12/2026: estrella en Facturas / Documentos): llega solo «?mov=ID». Se pone la
  // cuenta y el año del movimiento, por fecha, para que se vea en la lista y quede elegido.
  useEffect(() => {
    const mov = Number(params.get('mov'));
    if (!mov || params.get('cuenta')) return;
    pedir(`/conciliaciones/movimientos/${mov}`).then((d) => {
      const x = d?.movimiento;
      if (!x) return;
      setFiltro((f) => ({ ...f, cuenta: String(x.cuenta_id), ejercicio: String(x.fecha).slice(0, 4), por: '', estado: '', desde: '', hasta: '' }));
      setElegido(mov);
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Guarda en la dirección (sin añadir pasos al historial) lo que se está viendo, para que F5 lo recupere.
  useEffect(() => {
    const n = new URLSearchParams();
    if (filtro.cuenta) n.set('cuenta', filtro.cuenta);
    if (filtro.ejercicio) n.set('ejercicio', filtro.ejercicio);
    if (filtro.estado) n.set('estado', filtro.estado);
    if (filtro.desde) n.set('desde', filtro.desde);
    if (filtro.hasta) n.set('hasta', filtro.hasta);
    if (filtro.por !== 'fiscal') n.set('por', 'fecha');
    if (tipo) n.set('tipo', tipo);
    if (texto) n.set('q', texto);
    if (verRecibos) n.set('recibos', '1');
    if (sinJust) n.set('sinjust', '1');
    if (elegido) n.set('mov', String(elegido));
    if (orden) n.set('orden', `${orden.col}.${orden.dir}`);
    setParams(n, { replace: true });
  }, [filtro, tipo, texto, verRecibos, sinJust, elegido, orden, setParams]);
  const marcarRecibo = async (m, si) => {
    setError('');
    try {
      const r = await pedir(`/recibos-banco/movimiento/${m.id}`, { method: 'PUT', body: JSON.stringify({ marcado: si }) });
      setMovimientos((lista) => lista.map((x) => (x.id === m.id ? { ...x, recibo_estado: r.recibo_estado } : x)));
    } catch (e) { setError(e.message); }
  };
  // Saldo del banco tras cada movimiento (24/12/2026, petición del usuario): solo con una cuenta elegida y la lista por
  // fecha (el orden de siempre o la columna Fecha). Con otro orden, o varias cuentas mezcladas, no tiene sentido.
  useEffect(() => {
    const m = movimientos.find((x) => x.id === elegido);
    setFilaAsistente(m ? { tipo: 'movimiento', id: m.id, texto: `Movimiento ${formatFechaCorta(m.fecha)} · ${formatImporte(m.importe)} · ${m.cuenta_alias || ''} · ${String(m.concepto_bancario || '').slice(0, 90)}` } : null);
  }, [elegido, movimientos, setFilaAsistente]);
  useEffect(() => () => setFilaAsistente(null), [setFilaAsistente]);
  // «Ver saldo» Sí/No (24/12/2026, petición del usuario): por defecto siempre No (no se recuerda).
  const verSaldo = mostrarSaldo && Boolean(filtro.cuenta) && (!orden || orden.col === 'fecha');
  const columnas = (conAnio ? 7 : 6) + (verRecibos ? 1 : 0) + (verSaldo ? 1 : 0);   // sin la columna de la cadena (23/12/2026)

  // ↑ ↓ para pasar de un movimiento a otro (fuera de los campos de texto).
  useEffect(() => {
    const tecla = (e) => {
      const etiqueta = e.target?.tagName;
      const enCampo = ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(etiqueta);
      // Ctrl+Intro marca o desmarca el movimiento elegido; Escape quita todas las marcas (28/12/2026).
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !enCampo && elegido) { e.preventDefault(); alternarMarca(elegido); return; }
      if (e.key === 'Escape' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(etiqueta) && marcados.size) { setMarcados(new Set()); return; }
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(etiqueta)) return;
      if (!ordenados.length) return;
      e.preventDefault();
      const i = ordenados.findIndex((m) => m.id === elegido);
      const j = e.key === 'ArrowDown' ? Math.min(ordenados.length - 1, i + 1) : Math.max(0, i - 1);
      setElegido(ordenados[j < 0 ? 0 : j].id);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ordenados, elegido, marcados]);

  useEffect(() => {
    if (!elegido || !lista.current) return;
    lista.current.querySelector(`[data-mov="${elegido}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [elegido]);

  const proponer = async () => {
    setProponiendo(true); setAviso(''); setError('');
    try {
      const r = await pedir('/conciliaciones/proponer', { method: 'POST', body: JSON.stringify(conFechas(filtro)) });
      setPropuestas({ porMovimiento: new Map(r.propuestas.map((p) => [p.movimiento_id, p])), seguras: r.seguras });
      setHayConciliadas(false);
    } catch (e) { setError(e.message); }
    finally { setProponiendo(false); }
  };

  const aceptarSeguras = async () => {
    setProponiendo(true); setError('');
    try {
      const r = await pedir('/conciliaciones/aceptar-seguras', { method: 'POST', body: JSON.stringify(conFechas(filtro)) });
      setAviso(t('aceptadas', '{n} conciliaciones hechas.').replace('{n}', r.hechas)
        + (r.menores ? ` ${t('aceptadas_menores', '{n} sin hacer porque el cobro es menor: concílialas una a una.').replace('{n}', r.menores)}` : ''));
      // No se recarga: las filas conciliadas se quedan en su sitio, marcadas, hasta «Terminar conciliación».
      for (const x of r.movimientos || []) alCambiar(x.id, x.conciliado);
      setPropuestas((p) => (p ? { ...p, seguras: 0 } : p));
      setHayConciliadas(true);
    } catch (e) { setError(e.message); }
    finally { setProponiendo(false); }
  };

  // Clic: elige la fila. Ctrl+clic (o Cmd+clic): la marca o desmarca, sin cambiar la del panel (28/12/2026).
  const ancla = useRef(null);   // última fila clicada, para Mayús+clic
  const elegirFila = (id, e) => {
    const ctrl = e?.ctrlKey || e?.metaKey;
    // Mayús+clic (28/12/2026): marca todas las filas entre la última clicada (o la elegida) y esta, como en Windows.
    if (e?.shiftKey && elegido) {
      const desde = ordenados.findIndex((x) => x.id === (ancla.current ?? elegido));
      const hasta = ordenados.findIndex((x) => x.id === id);
      if (desde >= 0 && hasta >= 0) {
        const [a, b] = desde < hasta ? [desde, hasta] : [hasta, desde];
        setMarcados((s) => { const n = new Set(s); ordenados.slice(a, b + 1).forEach((x) => { if (x.id !== elegido && x.conciliado === 'NO') n.add(x.id); }); return n; });
      }
      ancla.current = id;
      return;
    }
    if (ctrl && elegido && id !== elegido) { alternarMarca(id); ancla.current = id; return; }
    ancla.current = id;
    setElegido(id);
  };
  // «Marcar los iguales» (28/12/2026): los de la lista con el mismo texto del banco (sin números) y mismo signo,
  // conciliados o no (petición del usuario; al conciliar, los ya conciliados se saltan). Así se marcan de una vez, por ejemplo, los 12 «LIQUIDACIÓ PRÉSTEC/AVAL».
  const textoSinNumeros = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-zñç]+/g, ' ').trim();
  const igualesA = (m) => {
    if (!m) return [];
    const k = textoSinNumeros(m.concepto_bancario); const sg = Math.sign(Number(m.importe));
    return ordenados.filter((x) => x.id !== m.id && Math.sign(Number(x.importe)) === sg && textoSinNumeros(x.concepto_bancario) === k);
  };
  const marcarIguales = (m) => setMarcados((s) => { const n = new Set(s); igualesA(m).forEach((x) => n.add(x.id)); return n; });
  const otrosMarcados = movimientos.filter((x) => marcados.has(x.id) && x.id !== elegido);
  const conjuntoMarcado = movimientos.filter((x) => marcados.has(x.id) || (marcados.size > 0 && x.id === elegido));
  const conMarca = (id) => marcados.size > 0 && (marcados.has(id) || id === elegido);

  // Tras conciliar o quitar desde el panel: refresca la fila sin perder el sitio.
  const alCambiar = (id, conciliado) => {
    setMovimientos((ms) => ms.map((m) => (m.id === id ? { ...m, conciliado } : m)));
    setPropuestas((p) => {
      if (!p || !p.porMovimiento.has(id)) return p;
      const mapa = new Map(p.porMovimiento);
      mapa.set(id, { ...mapa.get(id), hecha: conciliado !== 'NO' });
      return { ...p, porMovimiento: mapa };
    });
  };



  // Concilia y, si el cobro es menor que la renta del mes, pregunta «Cobro menor: Sí / No» antes de guardar
  // (20/12/2026, petición del usuario). Devuelve null si se cierra la pregunta sin contestar: no se guarda nada.
  const [pregunta, setPregunta] = useState(null); // { datos, responder }
  const guardarConciliacion = async (cuerpo) => {
    const enviar = (extra) => pedir('/conciliaciones', { method: 'POST', body: JSON.stringify({ ...cuerpo, ...extra }) });
    try { return await enviar({}); } catch (e) {
      if (e.code !== 'CONC_COBRO_MENOR') throw e;
      const respuesta = await new Promise((resolve) => { setPregunta({ datos: e.datos, responder: resolve }); });
      setPregunta(null);
      return respuesta === null ? null : enviar({ cobro_menor: respuesta });
    }
  };

  // «Conciliar» desde la fila: acepta la propuesta tal cual.
  const conciliarPropuesta = async (m, p) => {
    setError('');
    try {
      const r = await guardarConciliacion({ movimiento_id: m.id, ...p.mejor, origen: 'PROPUESTA', puntuacion: p.mejor.puntos });
      if (!r) return;
      alCambiar(m.id, r.conciliado);
      setVersionPanel((v) => v + 1);
      setHayConciliadas(true);
    } catch (e) { setError(e.message); }
  };

  // «Terminar conciliación»: vuelve a la vista normal de movimientos, con todos a la vista y los
  // conciliados con su color (petición del usuario, 13/12/2026).
  const terminar = () => {
    setPropuestas(null);
    setHayConciliadas(false);
    setAviso('');
    if (filtro.estado) setFiltro((f) => ({ ...f, estado: '' })); else cargar();
  };

  const pendientes = movimientos.filter((m) => m.conciliado !== 'SI').length;

  // Divisor entre el panel y la lista (16/12/2026): ancho del panel en %, recordado en este navegador.
  const doble = useRef(null);
  const [anchoPanel, setAnchoPanel] = useState(() => {
    try { const v = Number(window.localStorage.getItem(LLAVE_ANCHO)); return v >= ANCHO_MIN && v <= ANCHO_MAX ? v : 38; } catch { return 38; }
  });
  const guardarAncho = (v) => {
    const n = Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, v));
    setAnchoPanel(n);
    try { window.localStorage.setItem(LLAVE_ANCHO, String(Math.round(n * 10) / 10)); } catch { /* modo privado */ }
  };
  // Intercambiar panel y lista de lado (24/12/2026, petición del usuario): se recuerda por usuario.
  // La lista de movimientos, a la izquierda por defecto (01/01/2027, petición del usuario). Clave nueva para que lo
  // guardado antes en el navegador no lo tape; el botón ⇆ sigue cambiándolo y se recuerda.
  const [cambiados, alternarLados] = useLadosCambiados('conciliaciones-lista-izq', true);
  const empezarArrastre = (e) => {
    e.preventDefault();
    const caja = doble.current?.getBoundingClientRect();
    if (!caja) return;
    // Con los lados cambiados el panel está a la derecha: su ancho se mide desde el borde derecho.
    const mover = (ev) => guardarAncho(((cambiados ? caja.right - ev.clientX : ev.clientX - caja.left) / caja.width) * 100);
    const soltar = () => { window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); document.body.style.cursor = ''; };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  };

  return (
    <div className="flex h-full flex-col gap-2 px-3 pb-3 text-on-background">
      {/* El título, en su línea; debajo, los filtros alineados a la izquierda (20/12/2026, petición del usuario).
          Filtros con el ancho justo para cada campo. */}
      <h1 className="select-text text-xl font-black leading-none">{t('titulo', 'Conciliaciones')}</h1>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <label className="flex flex-col gap-0.5">
          <span className="select-text text-xs font-bold text-on-surface1">{t('cuenta', 'Cuenta')}</span>
          <select className="input-base w-auto max-w-full" name="cuenta" value={filtro.cuenta} onChange={cambiar}>
            <option value="">—</option>
            {cuentas.map((c) => <option key={c.id} value={c.id}>{nombreCuenta(c)}</option>)}
          </select>
        </label>
        {/* Ejercicio en lugar de fechas (petición del usuario, 13/12/2026). */}
        <label className="flex flex-col gap-0.5">
          <span className="select-text text-xs font-bold text-on-surface1">{t('ejercicio', 'Ejercicio')}</span>
          <select className="input-base w-auto max-w-full" name="ejercicio" value={filtro.ejercicio} onChange={cambiar}>
            {ejercicios.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="select-text text-xs font-bold text-on-surface1">{t('ver', 'Ver')}</span>
          <select className="input-base w-auto max-w-full" name="estado" value={filtro.estado} onChange={cambiar}>
            <option value="">{t('ver_todos', 'Todos')}</option>
            <option value="pendientes">{t('ver_pendientes', 'Sin conciliar')}</option>
            <option value="conciliados">{t('ver_conciliados', 'Conciliados')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="select-text text-xs font-bold text-on-surface1">{t('tipo', 'Tipo')}</span>
          <select className="input-base w-auto max-w-full" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="">{t('tipo_todos', 'Todos')}</option>
            <option value="ingreso">{t('tipo_ingreso', 'Ingreso')}</option>
            <option value="gasto">{t('tipo_gasto', 'Gasto')}</option>
          </select>
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="select-text text-xs font-bold text-on-surface1">{t('buscar', 'Buscar')}</span>
          <span className="relative">
            <input type="search" className="input-base w-[24ch] pr-7" value={texto} onChange={(e) => setTexto(e.target.value)}
              placeholder={t('buscar_ph', 'Concepto, importe o fecha')} aria-label={t('buscar', 'Buscar')} />
            {texto && (
              <button type="button" onClick={() => setTexto('')} aria-label={t('limpiar', 'Limpiar')} title={t('limpiar', 'Limpiar')}
                className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 hover:bg-surface-hover hover:text-on-surface-hover"><X size={14} /></button>
            )}
          </span>
        </label>
        {filtro.desde && (
          <span className="inline-flex items-center gap-1 self-end rounded-md border border-border px-2 py-1 text-sm text-on-surface1">
            <span className="select-text">{t('del_al', 'Del {d} al {h}').replace('{d}', formatFechaCorta(filtro.desde)).replace('{h}', formatFechaCorta(filtro.hasta))}</span>
            <button type="button" onClick={() => setFiltro((f) => ({ ...f, desde: '', hasta: '' }))} aria-label={t('quitar_fechas', 'Quitar las fechas (ver todo el ejercicio)')} title={t('quitar_fechas', 'Quitar las fechas (ver todo el ejercicio)')}
              className="rounded p-0.5 hover:bg-surface-hover"><X size={14} /></button>
          </span>
        )}
        <Button variant="secondary" isIconOnly onClick={cargar} aria-label="Actualizar" title="Actualizar"><RefreshCw size={15} /></Button>
      </div>
      {/* Fila de acciones: botones y los dos toggles juntos en una sola fila (23/12/2026, petición del usuario). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="primary" onClick={proponer} disabled={proponiendo} leftIcon={<Sparkles size={15} />}>
          {proponiendo ? t('proponiendo', 'Buscando propuestas…') : t('proponer', 'Proponer asignación')}
        </Button>
        {propuestas && (hayConciliadas || propuestas.seguras === 0) && (
          <Button variant="secondary" onClick={terminar} leftIcon={<Check size={15} />}>
            {t('terminar', 'Terminar conciliación')}
          </Button>
        )}
        {propuestas && propuestas.seguras > 0 && (
          <Button variant="success" onClick={aceptarSeguras} disabled={proponiendo} leftIcon={<Check size={15} />}>
            {t('aceptar_seguras', 'Aceptar las seguras ({n})').replace('{n}', propuestas.seguras)}
          </Button>
        )}
        <Button variant="secondary" onClick={() => setVerConceptos(true)} leftIcon={<ListChecks size={15} />}>
          {t('conceptos', 'Conceptos')}
        </Button>
        {/* «Ver movimientos por año fiscal» (22/12/2026), Sí por defecto: el ejercicio muestra los movimientos imputados
            a ese año (renta de enero cobrada el 31/12 → año siguiente). No = por la fecha del movimiento.
            Botones y toggles en una sola fila (23/12/2026, petición del usuario). */}
        <span className="mx-2" aria-hidden="true" />
        <Toggle label={t('ver_por_fiscal_si', 'Ver movimientos por año fiscal')} checked={filtro.por === 'fiscal'}
          onChange={(v) => setFiltro((f) => ({ ...f, por: v ? 'fiscal' : '' }))} />
        <Toggle label={t('ver_recibos', 'Ver recibos')} checked={verRecibos} onChange={cambiarVerRecibos} />
        <Toggle label={t('sin_justificante', 'Sin justificante')} checked={sinJust} onChange={setSinJust} />
        <Toggle label={t('ver_saldo', 'Ver saldo')} checked={mostrarSaldo} onChange={setMostrarSaldo} />
        <button type="button" onClick={alternarLados} title={t('cambiar_lados', 'Intercambiar los lados')} aria-label={t('cambiar_lados', 'Intercambiar los lados')}
          className="rounded-md border border-border p-1.5 hover:bg-surface-hover hover:text-on-surface-hover"><ArrowLeftRight size={16} aria-hidden="true" /></button>
        {verRecibos && <Link to="/tesoreria/recibos-banco" target="_blank" rel="noopener noreferrer" title={t('ir_recibos_ventana', 'Se abre en otra pestaña')} className="select-text text-sm font-bold underline">{t('ir_recibos', 'Recibos a descargar')}</Link>}
      </div>
      {pregunta && <PreguntaCobroMenor t={t} datos={pregunta.datos} responder={pregunta.responder} />}
      {verConceptos && <ConceptosModal t={t} idioma={idioma} conceptos={conceptos} onClose={() => setVerConceptos(false)} alCambiar={cargarConceptos}
        nuevoSentido={typeof verConceptos === 'string' ? verConceptos : null} />}
      {error && <p role="alert" className="select-text font-bold text-destructive-text">{error}</p>}
      {aviso && <p role="status" className="select-text font-bold text-on-surface1">{aviso}</p>}

      {/* Pantalla doble: panel a la izquierda, lista a la derecha, separados por una línea que se arrastra
          (16/12/2026, petición del usuario; el ancho se recuerda). En el móvil, uno encima del otro. */}
      <div ref={doble} className={`flex min-h-0 flex-1 flex-col gap-3 lg:gap-0 ${cambiados ? 'lg:flex-row-reverse' : 'lg:flex-row'}`} style={{ '--ancho-panel': `${anchoPanel}%` }}>
        <aside className="relative min-h-0 overflow-auto rounded-xl border border-border bg-surface1 p-3 lg:w-[var(--ancho-panel)] lg:shrink-0" aria-label={t('titulo', 'Conciliaciones')}>
          <Panel id={elegido} version={versionPanel} t={t} alCambiar={alCambiar}
            alBc={(mid, bc, enlace, falta) => setMovimientos((ms) => ms.map((x) => (x.id === mid ? { ...x, beneficio_casilla: bc, enlace, falta_justificante: falta } : x)))} alImputar={cargar} conceptos={conceptos} idioma={idioma} nombreDe={nombreDe} guardarConciliacion={guardarConciliacion}
            alNuevoConcepto={(sentido) => setVerConceptos(sentido)} onVerFactura={setVisorFactura}
            otros={otrosMarcados} alQuitarMarcas={() => setMarcados(new Set())}
            iguales={igualesA(movimientos.find((x) => x.id === elegido)).filter((x) => !marcados.has(x.id)).length} alMarcarIguales={() => marcarIguales(movimientos.find((x) => x.id === elegido))} />
        </aside>
        <div role="separator" aria-orientation="vertical" tabIndex={0}
          aria-label={t('divisor', 'Arrastra para cambiar el ancho del panel')} title={t('divisor', 'Arrastra para cambiar el ancho del panel')}
          aria-valuenow={Math.round(anchoPanel)} aria-valuemin={ANCHO_MIN} aria-valuemax={ANCHO_MAX}
          onPointerDown={empezarArrastre}
          onKeyDown={(e) => { const d = cambiados ? -2 : 2; if (e.key === 'ArrowLeft') guardarAncho(anchoPanel - d); if (e.key === 'ArrowRight') guardarAncho(anchoPanel + d); }}
          className="group hidden w-3 shrink-0 cursor-col-resize touch-none items-stretch justify-center outline-none lg:flex">
          <span className="my-2 w-1 rounded-full bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary" />
        </div>

        {/* «relative» (23/12/2026): sin él, los textos ocultos para el lector de pantalla (sr-only, que son «absolute»)
            de las filas de abajo se colocaban respecto a la página y la alargaban: la barra de la derecha bajaba
            hasta una pantalla vacía. Con él se quedan dentro de la lista, que es la que desplaza. */}
        <section className="relative min-h-0 overflow-auto rounded-xl border border-border bg-surface1" ref={lista}>
          <p className="select-text p-2 text-sm text-on-surface1">
            {t('total_movimientos', '{n} movimientos · {p} sin conciliar').replace('{n}', movimientos.length).replace('{p}', pendientes)}
            {(texto.trim() || tipo) && <>{' · '}{texto.trim()
              ? t('filtrados', '{n} con «{q}»').replace('{n}', visibles.length).replace('{q}', texto.trim())
              : t('filtrados_tipo', '{n} mostrados').replace('{n}', visibles.length)}</>}
            {' · '}{t('ayuda_teclado', 'Con ↑ ↓ pasas al movimiento anterior o siguiente.')}
            {' '}{t('ayuda_marcar', 'Ctrl+clic o Ctrl+Intro marca varios para conciliarlos igual; Escape quita las marcas.')}
            <button type="button" onClick={() => setVerAyudaMarcar((v) => !v)} aria-expanded={verAyudaMarcar}
              aria-label={t('ayuda_marcar_titulo', 'Cómo marcar varios movimientos y conciliarlos a la vez')} title={t('ayuda_marcar_titulo', 'Cómo marcar varios movimientos y conciliarlos a la vez')}
              className="ml-1 inline-flex rounded-full p-0.5 align-middle hover:opacity-80"><Info size={16} aria-hidden="true" /></button>
          </p>
          {verAyudaMarcar && <AyudaMarcar t={t} />}
          {marcados.size > 0 && (
            <p role="status" className="select-text mx-2 mb-2 rounded-md border-2 border-focus-outline p-2 text-sm font-bold">
              {t('barra_marcas', '{n} marcados (con el del panel) · total {i}')
                .replace('{n}', conjuntoMarcado.length).replace('{i}', formatImporte(conjuntoMarcado.reduce((x, m) => x + Number(m.importe), 0)))}
              {' '}<button type="button" className="underline" onClick={() => setMarcados(new Set())}>{t('quitar_marcas', 'Quitar las marcas')}</button>
            </p>
          )}
          {cargando ? <div className="p-6"><Spinner /></div> : (
            // data-marca-propia (31/12/2026, fallo visto por el usuario: la fila anterior se quedaba con el fondo al pasar a otra con
            // ↑ ↓): aquí el fondo lo pone React según el movimiento elegido (data-elegida), no el clic (filaMarcada.js).
            <table className="w-full text-sm" data-marca-propia>
              <thead className="sticky top-0 bg-table-header text-left text-on-table-header">
                <tr>
                  {/* «Est» lo primero (23/12/2026, petición del usuario: corta, para juntar la columna con la fecha). La cadena
                      de desconciliar ya no está: la estrella es la marca de conciliado; se quita desde el panel («Quitar»).
                      Todas las cabeceras ordenan (23/12/2026). */}
                  <Cabecera col="estado" orden={orden} onOrdenar={ordenarPor} titulo={t('col_estado', 'Estado')}>{t('col_est', 'Est')}</Cabecera>
                  {verRecibos && <Cabecera col="recibo" orden={orden} onOrdenar={ordenarPor} titulo={t('recibo_marcar', 'Añadir a «Recibos a descargar»')} className="w-6 px-0"><span className="sr-only">{t('recibo_marcar', 'Añadir a «Recibos a descargar»')}</span></Cabecera>}
                  <Cabecera col="fecha" orden={orden} onOrdenar={ordenarPor}>{t('col_fecha', 'Fecha')}</Cabecera>
                  <Cabecera col="importe" orden={orden} onOrdenar={ordenarPor} derecha>{t('col_importe', 'Importe')}</Cabecera>
                  {verSaldo && <th className="p-2 text-right" title={t('col_saldo_ayuda', 'Saldo de la cuenta después del movimiento (según el banco)')}>{t('col_saldo', 'Saldo')}</th>}
                  <Cabecera col="concepto" orden={orden} onOrdenar={ordenarPor}>{t('col_concepto', 'Concepto')}</Cabecera>
                  {conAnio && <Cabecera col="anio" orden={orden} onOrdenar={ordenarPor}>{t('col_anio', 'Año')}</Cabecera>}
                  {/* «B/Casilla» (23/12/2026, petición del usuario): si cuenta en el beneficio del año y a qué casilla de la renta va. */}
                  <Cabecera col="bc" orden={orden} onOrdenar={ordenarPor} titulo={t('col_bc_ayuda', 'Beneficio del año (SÍ/NO) / casilla de la renta (o «-»). «NO/-»: solo nota')}>{t('col_bc', 'B/Casilla')}</Cabecera>
                  {propuestas && <Cabecera col="propuesta" orden={orden} onOrdenar={ordenarPor}>{t('col_propuesta', 'Propuesta')}</Cabecera>}
                </tr>
              </thead>
              <tbody>
                {agrupar && (
                  <tr className="bg-table-header text-on-table-header">
                    <th colSpan={columnas} className="select-text p-2 text-left">{t('grupo_propuestos', 'Con propuesta ({n})').replace('{n}', conPropuesta.length)}</th>
                  </tr>
                )}
                {conPropuesta.map((m) => (
                  <Fila key={m.id} m={m} t={t} nombreDe={nombreDe} propuesta={propuestas.porMovimiento.get(m.id)} conColumna elegida={m.id === elegido}
                    abierta={m.id === elegido || m.id === encima} verCuenta={!filtro.cuenta} conAnio={conAnio} verRecibos={verRecibos} verSaldo={verSaldo} onRecibo={marcarRecibo}
                    marcada={conMarca(m.id)} onElegir={(e) => elegirFila(m.id, e)} onEncima={setEncima} onConciliar={conciliarPropuesta} onVerFactura={setVisorFactura} />
                ))}
                {agrupar && (
                  <tr className="bg-table-header text-on-table-header">
                    <th colSpan={columnas} className="select-text p-2 text-left">{t('grupo_resto', 'Sin propuesta ({n})').replace('{n}', resto.length)}</th>
                  </tr>
                )}
                {resto.map((m) => (
                  <Fila key={m.id} m={m} t={t} nombreDe={nombreDe} elegida={m.id === elegido} verCuenta={!filtro.cuenta} conColumna={Boolean(propuestas)} conAnio={conAnio} verRecibos={verRecibos} verSaldo={verSaldo} onRecibo={marcarRecibo}
                    marcada={conMarca(m.id)} onElegir={(e) => elegirFila(m.id, e)} onEncima={setEncima} onVerFactura={setVisorFactura} />
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      {visorFactura && (
        <VisorFactura archivo={visorFactura.archivo} propiedadId={visorFactura.ruta} tiposHacienda={TIPOS_HACIENDA}
          nombreHacienda={(v) => tDoc(`hacienda_${v}`, (TIPOS_HACIENDA.find(([k]) => k === v) || [null, v])[1])}
          onCerrar={() => { setVisorFactura(null); setVersionPanel((v) => v + 1); }} onGuardado={() => {}} onDatos={null}
          onDescargar={async (a) => {
            try { const { data } = await pedir(`/files/${a.id}/descarga`); const e = document.createElement('a'); e.href = data.url; e.rel = 'noopener'; document.body.appendChild(e); e.click(); e.remove(); } catch { /* sin descarga */ }
          }} />
      )}
    </div>
  );
}

/** «Cobro menor: Sí / No» (20/12/2026, petición del usuario): el pago no llega a la renta del mes. */
/** Explicación de cómo marcar varios y conciliarlos a la vez (28/12/2026, petición del usuario): texto seleccionable. */
function AyudaMarcar({ t }) {
  const lineas = [
    ['ayuda_m1', 'Clic: elige el movimiento que se ve en el panel.'],
    ['ayuda_m2', 'Ctrl+clic: marca o desmarca otro movimiento, sin cambiar el del panel.'],
    ['ayuda_m3', 'Mayús+clic: marca todos los movimientos entre el último clicado y este.'],
    ['ayuda_m4', 'Ctrl+Intro: marca o desmarca el del panel; con ↑ ↓ pasas al siguiente y vuelves a marcar.'],
    ['ayuda_m5', '«Marcar los iguales» (en el panel): marca los que tienen el mismo texto del banco y el mismo signo, conciliados o no.'],
    ['ayuda_m6', 'Escape o «Quitar las marcas»: deja de marcar. Encima de la lista se ve cuántos hay marcados y su total.'],
    ['ayuda_m7', 'Concepto (préstamo, limpieza, comisión…): al conciliar el del panel, se pone igual en todos los marcados, cada uno por su importe entero (o por el mismo importe si en el del panel pusiste una parte).'],
    ['ayuda_m8', 'Factura: se reparte entre los marcados, en orden, hasta pagar lo que le queda.'],
    ['ayuda_m9', 'Compensación y mensualidad de renta: solo en el del panel (son de un solo pago).'],
    ['ayuda_m10', 'No se tocan los ya conciliados ni los de signo contrario.'],
  ];
  return (
    <div className="select-text mx-2 mb-2 rounded-md border border-border p-2 text-sm">
      <p className="font-bold">{t('ayuda_marcar_titulo', 'Cómo marcar varios movimientos y conciliarlos a la vez')}</p>
      <ul className="list-disc pl-5">{lineas.map(([k, v]) => <li key={k}>{t(k, v)}</li>)}</ul>
    </div>
  );
}

function PreguntaCobroMenor({ t, datos, responder }) {
  const { contrato_codigo: codigo, periodo, esperado, cobrado, falta } = datos;
  return (
    <Modal isOpen onClose={() => responder(null)} title={t('cobro_menor_pregunta', '¿Cobro menor?')} size="md">
      <div className="flex select-text flex-col gap-3 text-on-surface1">
        <p className="font-bold">{codigo} · {nombreMes(periodo)}</p>
        <p>
          {t('cobro_menor_datos', 'La renta es de {r} y con este pago llevas cobrados {c}. Faltan {f}.')
            .replace('{r}', formatImporte(esperado)).replace('{c}', formatImporte(cobrado)).replace('{f}', formatImporte(falta))}
        </p>
        <div className="flex items-center gap-3">
          <Button variant="primary" onClick={() => responder(true)} aria-describedby="cobro-menor-si">{t('si', 'Sí')}</Button>
          <p id="cobro-menor-si">{t('cobro_menor_si', 'Lo das por bueno. El mes no vuelve a salir y en los ingresos cuenta lo cobrado.')}</p>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={() => responder(false)} aria-describedby="cobro-menor-no">{t('no', 'No')}</Button>
          <p id="cobro-menor-no">{t('cobro_menor_no', 'Falta el resto. El mes sigue saliendo para conciliar {f}.').replace('{f}', formatImporte(falta))}</p>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Texto de una propuesta: contrato, mes, concepto e inquilinos (ingreso) o emisor, número y fecha (gasto).
 * La de ENTRADA (16/12/2026) dice cómo se reparte: fianza + renta del mes de entrada.
 */
function textoPropuesta(p, t, nombreDe) {
  const quien = p.inquilinos?.length ? ` · ${p.inquilinos.join(', ')}` : '';
  if (p.tipo === 'INGRESO' && p.entrada) {
    const [f, r] = p.partes || [];
    return `${p.contrato_codigo} · ${t('entrada', 'Entrada')}: ${nombreDe('FIANZA_COBRADA')} ${formatImporte(f?.importe || 0)}`
      + `${r ? ` + ${nombreDe('RENTA')} ${nombreMes(r.periodo)} ${formatImporte(r.importe)}` : ''}${quien}`;
  }
  // Plazos de comunidad (29/12/2026): cómo se parte el pago, «Cuota ordinaria 01-01-2026 32,50 € + ITE 10/12 30,00 €».
  if (p.comunidad) return p.partes.map((x) => `${x.texto} ${formatImporte(x.importe)}`).join(' + ');
  // Propuesta de un concepto sin contrato ni factura (22/12/2026): «Cuota de comunidad».
  if (!p.contrato_id && !p.factura_id && p.concepto && p.concepto !== 'RENTA') return `${nombreDe(p.concepto)}${p.detalle ? ` · ${p.detalle}` : ''}`;
  // Devolución de renta (16/12/2026): gasto con contrato y mes.
  return p.tipo === 'INGRESO' || p.contrato_id
    ? `${p.contrato_codigo} · ${nombreMes(p.periodo)} · ${nombreDe(p.concepto || 'RENTA')}${quien}`
    : `${p.emisor_nombre}${p.numero_factura ? ` · ${p.numero_factura}` : ''} · ${formatFechaDocumento(p.fecha_factura)}`;
}

/**
 * Una fila de la lista. Con propuesta, la última columna la enseña: resumida, y entera con el botón
 * «Conciliar» al pasar el cursor por encima o al elegir la fila (petición del usuario, 13/12/2026).
 */
function Fila({ m, t, nombreDe, propuesta, elegida, marcada = false, abierta, verCuenta, conColumna, conAnio, verRecibos = false, verSaldo = false, onRecibo, onElegir, onEncima, onConciliar, onVerFactura }) {
  const [trabajando, setTrabajando] = useState(false);
  const navegar = useNavigate();
  const p = propuesta;
  return (
    // Vista «Ver recibos» (23/12/2026, petición del usuario): un clic en cualquier punto de la fila de un cargo la elige
    // y además la marca o desmarca para «Recibos a descargar» (no hace falta atinar en el cuadro).
    <tr data-mov={m.id} data-elegida={elegida ? '1' : undefined} data-multi={marcada ? '1' : undefined} className={claseFila(m, elegida)} aria-selected={elegida || marcada}
      onClick={(e) => {
        // Soltar el ratón tras seleccionar texto para copiarlo no elige ni marca la fila (29/12/2026, petición del usuario).
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && String(sel).trim() && sel.containsNode(e.currentTarget, true) && !e.target.closest('button')) return;
        onElegir?.(e);
        if (verRecibos && Number(m.importe) < 0 && m.recibo_estado !== 'GUARDADO') onRecibo?.(m, !m.recibo_estado);
      }}
      onMouseDown={(e) => { if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault(); }}
      onMouseEnter={() => onEncima(m.id)} onMouseLeave={() => onEncima(null)}>
      {/* Estado lo primero (23/12/2026, petición del usuario). Conciliado: estrella azul (del tema) que lleva al
          documento con el que se concilió (factura, recibo, póliza) o, si es una renta, a su contrato. ✗ sin conciliar.
          Parcial sigue con ⚠ y texto (las partes no suman el importe; casi siempre es un error). */}
      {/* Se arrastra por esta celda a «Compensación» del panel (25/12/2026, petición del usuario), si no está conciliado del
          todo. Solo esta celda y no la fila entera (29/12/2026): una fila arrastrable no deja seleccionar su texto. */}
      <td className={`whitespace-nowrap p-2 align-top ${m.conciliado !== 'SI' ? 'cursor-grab select-none' : ''}`}
        draggable={m.conciliado !== 'SI'}
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-alkim-mov', String(m.id)); e.dataTransfer.setData('text/plain', String(m.concepto_bancario || m.id));
          e.dataTransfer.effectAllowed = 'link'; e.dataTransfer.setDragImage(e.currentTarget.parentElement, 10, 10);
        }}
        title={m.conciliado === 'PARCIAL' ? t('aviso_partes_corto', 'Las partes conciliadas no suman el importe del movimiento') : undefined}>
        {m.conciliado === 'PARCIAL' && <><span className="font-black" aria-hidden="true">⚠ </span>{t(`estado_${m.conciliado}`, m.conciliado)}</>}
        {m.conciliado === 'SI' && (
          <button type="button" className="inline-flex items-center rounded p-0.5 hover:opacity-80 disabled:cursor-default"
            disabled={!m.enlace}
            title={m.enlace?.tipo === 'contrato' ? t('ir_contrato', 'Conciliado: ver el contrato') : m.enlace ? t('ir_documento', 'Conciliado: ver el documento') : t('estado_SI', 'Conciliado')}
            aria-label={m.enlace?.tipo === 'contrato' ? t('ir_contrato', 'Conciliado: ver el contrato') : m.enlace ? t('ir_documento', 'Conciliado: ver el documento') : t('estado_SI', 'Conciliado')}
            onClick={(e) => {
              e.stopPropagation();
              if (m.enlace?.factura && onVerFactura) onVerFactura(m.enlace.factura);   // datos + PDF (23/12/2026)
              else if (m.enlace?.tipo === 'documento') verDocumento(m.enlace.id);
              else if (m.enlace?.tipo === 'contrato') navegar(`/cartera/propiedades?${m.enlace.propiedad_id ? `id=${m.enlace.propiedad_id}&` : ''}pestana=contratos&contrato=${m.enlace.id}`);
            }}>
            <Star size={18} strokeWidth={2} className="estrella-conciliada" aria-hidden="true" />
          </button>
        )}
        {marcada && <span className="sr-only">{t('estado_marcada', 'Marcada')} </span>}
        {m.conciliado === 'NO' && (
          <span className="inline-flex items-center" title={t('estado_NO', 'Sin conciliar')}>
            <X size={18} strokeWidth={3} aria-hidden="true" />
            <span className="sr-only">{t('estado_NO', 'Sin conciliar')}</span>
          </span>
        )}
      </td>
      {/* Casilla «Recibos a descargar» (23/12/2026): solo en los cargos; «¿Recibo?» si suele necesitarlo y no está. */}
      {verRecibos && (
        <td className="w-6 p-1 align-top">
          {Number(m.importe) < 0 && (
            <span className="flex flex-col items-center">
              {/* 23/12/2026, petición del usuario: un clic marca (cuadro con tic) y lo añade a «Recibos a descargar»;
                  otro clic lo desmarca y lo quita de la lista. Cuadro e icono en el color del texto de la fila (NORMAS §17). */}
              <button type="button" role="checkbox" aria-checked={Boolean(m.recibo_estado)} disabled={m.recibo_estado === 'GUARDADO'}
                className="inline-flex text-current disabled:opacity-60"
                aria-label={`${t('recibo_marcar', 'Añadir a «Recibos a descargar»')}: ${m.concepto_bancario}`}
                title={m.recibo_estado ? t(`est_${m.recibo_estado}`, m.recibo_estado) : t('recibo_marcar', 'Añadir a «Recibos a descargar»')}
                /* Sin onClick propio: el clic (o Intro/espacio) sube a la fila, que elige y marca/desmarca. */>
                {/* Marcado: cuadro con una X dentro; desmarcado: cuadro vacío (23/12/2026, petición del usuario). */}
                {m.recibo_estado ? <SquareX size={18} aria-hidden="true" /> : <Square size={18} aria-hidden="true" />}
              </button>
              {!m.recibo_estado && m.necesita_recibo && (
                <span className="select-text whitespace-nowrap text-[10px] font-black" title={t('recibo_sugerido_ayuda', 'Este cargo suele necesitar el recibo del banco (impuestos y tasas).')}>
                  {t('recibo_sugerido', '¿Recibo?')}
                </span>
              )}
            </span>
          )}
        </td>
      )}
      <td className="select-text whitespace-nowrap p-2 align-top">{formatFechaCorta(m.fecha)}</td>
      {/* 22/12/2026, petición del usuario: el importe delante del concepto y, detrás, el año al que se imputa lo conciliado
          cuando no es el del movimiento (p. ej. la renta de enero de 2026 cobrada el 31/12/2025). */}
      <td className="select-text whitespace-nowrap p-2 text-right align-top font-mono">{formatImporte(m.importe)}</td>
      {verSaldo && <td className="select-text whitespace-nowrap p-2 text-right align-top font-mono">{m.saldo_posterior == null ? '' : formatImporte(m.saldo_posterior)}</td>}
      <td className="select-text p-2 align-top">
        {m.concepto_bancario}
        {verCuenta && <span className="block text-xs opacity-80">{m.cuenta_alias}</span>}
      </td>
      {conAnio && (
        <td className="select-text whitespace-nowrap p-2 align-top font-mono font-black"
          title={m.anio_imputado ? t('anio_imputado_ayuda', 'Se imputa al año {a}').replace('{a}', m.anio_imputado) : undefined}>
          {m.anio_imputado || ''}
        </td>
      )}
      <td className="select-text whitespace-nowrap p-2 align-top font-mono font-bold">
        {m.beneficio_casilla || ''}
        {/* Va a la renta y le falta el justificante (24/12/2026, petición del usuario). */}
        {m.falta_justificante > 0 && (
          <span className="block text-xs font-black" title={t('falta_justificante', 'Falta el justificante (va a la renta)')}>⚠ {t('falta_just_corto', 'Sin justif.')}</span>
        )}
      </td>
      {p && (
        <td className="select-text p-2 align-top">
          {p.hecha ? (
            <span className="font-bold">✓ {textoPropuesta(p.mejor, t, nombreDe)}</span>
          ) : !abierta ? (
            p.mejor.factura_id ? <PropuestaFactura p={p.mejor} m={m} t={t} />
              : <span className="whitespace-nowrap"><Semaforo puntos={p.mejor.puntos} t={t} /> {p.segura && <EstrellaVerde className="mr-1.5" />}{p.mejor.contrato_codigo || p.mejor.emisor_nombre || (p.mejor.partes?.length > 1 ? p.mejor.partes.map((x) => x.texto).join(' + ') : nombreDe(p.mejor.concepto))}</span>
          ) : (
            <div className="flex flex-col gap-1">
              {p.mejor.factura_id ? <PropuestaFactura p={p.mejor} m={m} t={t} /> : (
                <>
                  <span>{p.segura && <EstrellaVerde className="mr-1.5" />}{textoPropuesta(p.mejor, t, nombreDe)}</span>
                  <span>
                    <ImportePropuesta p={p.mejor} />
                    {' '}<Semaforo puntos={p.mejor.puntos} t={t} /> {p.mejor.motivos.join(', ')}
                  </span>
                </>
              )}
              <span>
                <Button size="xs" variant="primary" disabled={trabajando}
                  onClick={async (e) => { e.stopPropagation(); setTrabajando(true); await onConciliar(m, p); setTrabajando(false); }}>
                  {t('conciliar', 'Conciliar')}
                </Button>
              </span>
            </div>
          )}
        </td>
      )}
      {!p && conColumna && <td className="p-2" />}
    </tr>
  );
}

/**
 * A qué año (o mes de renta) se imputa una parte conciliada (22/12/2026, petición del usuario). Renta: el mes (la de enero
 * de 2026 cobrada el 31/12/2025). Factura: su «Año (ejercicio)». Lo demás: el año fiscal (vacío = el del movimiento).
 */
function Imputacion({ c, m, t, onGuardar }) {
  const anioMov = String(m.fecha || '').slice(0, 4);
  const inicial = c.periodo ? String(c.periodo).slice(0, 7) : c.factura_id ? String(c.factura_ejercicio || String(c.fecha_factura || '').slice(0, 4)) : String(c.anio_fiscal || '');
  const [valor, setValor] = useState(inicial);
  useEffect(() => { setValor(inicial); }, [inicial]);
  const etiqueta = c.periodo ? t('imputar_mes', 'Mes de la renta') : c.factura_id ? t('imputar_anio_factura', 'Año (ejercicio) de la factura') : t('imputar_anio', 'Año fiscal');
  const cambiado = valor !== inicial && (c.periodo ? /^\d{4}-\d{2}$/.test(valor) : (valor === '' ? !c.factura_id : /^\d{4}$/.test(valor)));
  const guardar = () => onGuardar(c.periodo ? { periodo: valor } : { anio: valor === '' ? null : Number(valor) });
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2" role="group" aria-label={etiqueta}>
      <span className="select-text text-xs font-bold">{etiqueta}</span>
      {c.periodo ? (
        <input type="month" className="input-base w-auto py-0.5 font-mono text-on-surface1" value={valor} onChange={(e) => setValor(e.target.value)} aria-label={etiqueta} />
      ) : (
        <input type="number" min="1990" max="2100" className="input-base w-[9ch] py-0.5 font-mono text-on-surface1" value={valor} placeholder={anioMov}
          onChange={(e) => setValor(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && cambiado) guardar(); }} aria-label={etiqueta} />
      )}
      {cambiado && <Button size="xs" variant="primary" onClick={guardar}>{t('imputar_guardar', 'Cambiar')}</Button>}
    </div>
  );
}

/** El panel de la izquierda: el movimiento, lo ya conciliado, las propuestas y la elección a mano. */
function Panel({ id, version, t, alCambiar, alBc, alImputar, conceptos, idioma, nombreDe, guardarConciliacion, alNuevoConcepto, onVerFactura, otros = [], alQuitarMarcas, iguales = 0, alMarcarIguales }) {
  const [avisoMarcas, setAvisoMarcas] = useState('');
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [quitando, setQuitando] = useState(null);
  const [editando, setEditando] = useState(null);   // { id, texto }

  const cargar = useCallback(async () => {
    if (!id) { setDatos(null); return; }
    setCargando(true); setError('');
    try {
      const d = await pedir(`/conciliaciones/movimientos/${id}`);
      setDatos(d);
      // «B/Casilla» de la fila al día (23/12/2026): sin recargar la lista entera.
      if (d?.beneficio_casilla !== undefined) alBc?.(id, d.beneficio_casilla, d.enlace || null, d.falta_justificante || 0);
    }
    catch (e) { setError(e.message); setDatos(null); }
    finally { setCargando(false); }
  }, [id, version]); // eslint-disable-line react-hooks/exhaustive-deps -- `version`: conciliado desde la lista

  useEffect(() => { cargar(); setQuitando(null); setEditando(null); }, [cargar]);

  if (!id) return <p className="select-text text-on-surface1">{t('panel_vacio', 'Elige un movimiento de la lista para ver con qué se concilia.')}</p>;
  if (cargando && !datos) return <Spinner />;
  const avisoError = error ? <p role="alert" className="select-text font-bold text-destructive-text">⚠ {error}</p> : null;
  if (!datos) return avisoError;

  const { movimiento: m, conciliaciones, propuestas } = datos;
  const ingreso = m.importe > 0;
  // La factura y su abono van juntos (31/12/2026): el importe no se cambia por separado y se quitan a la vez.
  const conAbono = (c) => Boolean(c.abono_de) || (c.factura_id && conciliaciones.some((x) => x.abono_de && Number(x.archivo_id) === Number(c.factura_archivo_id)));

  // Sin un importe válido no se envía nada (20/12/2026).
  const importeMalo = (n) => {
    if (Number.isFinite(n) && Math.abs(n) > 0.004) return false;
    setError(t('importe_malo', 'Escribe un importe mayor que cero, por ejemplo 665,00.'));
    return true;
  };
  const conciliar = async (cuerpo) => {
    setError('');
    if (cuerpo.importe !== undefined && importeMalo(cuerpo.importe)) return;
    try {
      const r = await guardarConciliacion({ movimiento_id: m.id, ...cuerpo });
      if (!r) return;
      alCambiar(m.id, r.conciliado);
      await aplicarAMarcados(cuerpo);
      // Compensación: la otra mitad se repinta con el estado que dice el servidor (25/12/2026: antes se ponía «SI» a
      // ciegas y una compensación en parte, 950 de 954 €, salía conciliada en vez de «Parcial»).
      for (const o of r.otros || []) alCambiar(o.id, o.conciliado);
      // Sin `otros` (backend aún sin reiniciar): se lee el estado del otro movimiento.
      if (!r.otros && cuerpo.compensa_movimiento_id) {
        pedir(`/conciliaciones/movimientos/${cuerpo.compensa_movimiento_id}`).then((d) => { if (d?.movimiento) alCambiar(d.movimiento.id, d.movimiento.conciliado); }).catch(() => {});
      }
      await cargar();
    } catch (e) { setError(e.message); }
  };
  // La misma conciliación en los movimientos marcados (28/12/2026, petición del usuario). Solo los del mismo signo y sin
  // conciliar; cada uno por su importe entero si en este se asignó el pago entero, o por el mismo importe si no. Una
  // factura, una compensación o una mensualidad son de un solo pago: esas no se copian.
  const aplicarAMarcados = async (cuerpo) => {
    if (!otros.length) return;
    if (cuerpo.comunidad) {   // cada cargo paga sus plazos (29/12/2026)
      setAvisoMarcas(t('marcados_no_plazos', 'Los plazos de comunidad solo se ponen en este movimiento: los marcados siguen sin conciliar.'));
      return;
    }
    if (cuerpo.compensa_movimiento_id || cuerpo.periodo) {
      setAvisoMarcas(t('marcados_no_aplica', 'Una compensación o una mensualidad solo se pone en este movimiento: los marcados siguen sin conciliar.'));
      return;
    }
    const signo = m.importe > 0 ? 1 : -1;
    // Una factura pagada en varios cargos (28/12/2026): se reparte entre los marcados hasta completar lo que le queda.
    if (cuerpo.factura_id) {
      let queda;
      try {
        const d = await pedir(`/conciliaciones/movimientos/${m.id}`);
        const c = (d?.conciliaciones || []).find((x) => Number(x.factura_id) === Number(cuerpo.factura_id));
        queda = c ? Math.round((Number(c.factura_total) - Number(c.factura_pagado)) * 100) / 100 : 0;
      } catch { queda = 0; }
      let hechos = 0; let saltados = 0; const fallos = [];
      for (const o of otros) {
        if (queda <= 0.004 || Math.sign(Number(o.importe)) !== signo || o.conciliado !== 'NO') { saltados += 1; continue; }
        const parte = Math.min(Math.abs(Number(o.importe)), queda);
        try {
          const ro = await guardarConciliacion({ ...cuerpo, movimiento_id: o.id, importe: signo * parte });
          if (ro) { alCambiar(o.id, ro.conciliado); hechos += 1; queda = Math.round((queda - parte) * 100) / 100; } else saltados += 1;
        } catch (e) { fallos.push(`${formatFechaCorta(o.fecha)} ${formatImporte(o.importe)}: ${e.message}`); }
      }
      setAvisoMarcas([
        t('marcados_factura', 'Factura repartida: {n} pagos más.').replace('{n}', hechos),
        queda > 0.004 ? t('marcados_queda', 'A la factura aún le quedan {i}.').replace('{i}', formatImporte(queda)) : '',
        saltados ? t('marcados_saltados', 'Sin tocar {n} (ya conciliados o de otro signo).').replace('{n}', saltados) : '',
        fallos.length ? `⚠ ${fallos.join(' · ')}` : '',
      ].filter(Boolean).join(' '));
      if (!fallos.length) alQuitarMarcas?.();
      return;
    }
    const entero = cuerpo.importe === undefined || Math.abs(Math.abs(Number(cuerpo.importe)) - Math.abs(Number(m.libre ?? m.importe))) <= 0.004;
    let hechos = 0; let saltados = 0; const fallos = [];
    for (const o of otros) {
      if (Math.sign(Number(o.importe)) !== signo || o.conciliado !== 'NO') { saltados += 1; continue; }
      try {
        const importe = entero ? signo * Math.abs(Number(o.importe)) : cuerpo.importe;
        const ro = await guardarConciliacion({ ...cuerpo, movimiento_id: o.id, ...(cuerpo.importe !== undefined || entero ? { importe } : {}) });
        if (ro) { alCambiar(o.id, ro.conciliado); hechos += 1; } else saltados += 1;
      } catch (e) { fallos.push(`${formatFechaCorta(o.fecha)} ${formatImporte(o.importe)}: ${e.message}`); }
    }
    setAvisoMarcas([
      t('marcados_hechos', 'También conciliados: {n}.').replace('{n}', hechos),
      saltados ? t('marcados_saltados', 'Sin tocar {n} (ya conciliados o de otro signo).').replace('{n}', saltados) : '',
      fallos.length ? `⚠ ${fallos.join(' · ')}` : '',
    ].filter(Boolean).join(' '));
    if (!fallos.length) alQuitarMarcas?.();
  };
  // Cambiar el importe de una (16/12/2026): para repartir el pago o liberar parte y añadir otra.
  const cambiarImporte = async (cid, texto) => {
    setError('');
    const importe = aNumero(texto);
    if (importeMalo(importe)) return;
    try {
      const r = await pedir(`/conciliaciones/${cid}`, { method: 'PATCH', body: JSON.stringify({ importe: ingreso ? Math.abs(importe) : -Math.abs(importe) }) });
      alCambiar(m.id, r.conciliado);
      setEditando(null);
      await cargar();
    } catch (e) { setError(e.message); }
  };
  // «Gasto del año» y «Casilla IRPF» de una conciliación ya hecha (23/12/2026).
  const cambiarEfecto = async (cid, v) => {
    setError('');
    try {
      await pedir(`/conciliaciones/${cid}/efecto`, { method: 'PATCH', body: JSON.stringify({ efecto_beneficio: v.efecto, casilla_irpf: v.casilla || null }) });
      await cargar();
    } catch (e) { setError(e.message); }
  };
  // Nota editable (23/12/2026, petición del usuario).
  const cambiarNotas = async (cid, notas) => {
    await pedir(`/conciliaciones/${cid}/notas`, { method: 'PATCH', body: JSON.stringify({ notas }) });
    await cargar();
  };
  // Año / mes al que se imputa una parte (22/12/2026, petición del usuario).
  const cambiarImputacion = async (cid, cuerpo) => {
    setError('');
    try {
      await pedir(`/conciliaciones/${cid}/imputacion`, { method: 'PATCH', body: JSON.stringify(cuerpo) });
      await cargar();
      alImputar?.();   // la lista vuelve a leer la columna «Año»
    } catch (e) { setError(e.message); }
  };
  // «Cobro menor» (20/12/2026): cambiar la respuesta desde «Conciliado con».
  const cambiarCobroMenor = async (cid, si) => {
    setError('');
    try {
      await pedir(`/conciliaciones/${cid}/cobro-menor`, { method: 'PATCH', body: JSON.stringify({ cobro_menor: si }) });
      await cargar();
    } catch (e) { setError(e.message); }
  };
  // «Sumar a ingresos de alquiler» de una reserva no confirmada (20/12/2026).
  const cambiarSumaIngresos = async (cid, suma) => {
    setError('');
    try {
      await pedir(`/conciliaciones/${cid}/suma-ingresos`, { method: 'PATCH', body: JSON.stringify({ suma_ingresos: suma }) });
      await cargar();
    } catch (e) { setError(e.message); }
  };
  const quitar = async (cid) => {
    setError('');
    try {
      const r = await pedir(`/conciliaciones/${cid}`, { method: 'DELETE' });
      alCambiar(m.id, r.conciliado);
      for (const o of r.otros || []) alCambiar(o.id, o.conciliado);   // la otra mitad de una compensación
      setQuitando(null);
      await cargar();
      // Si era una compensación, la otra mitad también se ha quitado: se recarga la lista para verla bien.
      if (datos?.conciliaciones?.some((x) => x.id === cid && x.compensa_movimiento_id)) await alImputar?.();
    } catch (e) { setError(e.message); }
  };

  return (
    <div className="flex flex-col gap-4 text-on-surface1">
      {/* El error, arriba y sin quitar el panel (20/12/2026): antes lo tapaba todo y había que volver a elegir el movimiento. */}
      {avisoError}
      {otros.length > 0 && (
        <div role="status" className="select-text rounded-md border-2 border-focus-outline p-2 text-sm">
          <p className="font-bold">{t('marcados_aplicar', 'Lo que concilies aquí se pondrá también en {n} movimientos marcados:').replace('{n}', otros.length)}</p>
          <p className="font-mono">{otros.map((o) => `${formatFechaCorta(o.fecha)} ${formatImporte(o.importe)}`).join(' · ')}</p>
          <Button size="xs" variant="secondary" onClick={() => { setAvisoMarcas(''); alQuitarMarcas?.(); }}>{t('quitar_marcas', 'Quitar las marcas')}</Button>
        </div>
      )}
      {avisoMarcas && <p role="status" className="select-text text-sm font-bold">{avisoMarcas}</p>}
      {iguales > 0 && (
        <div><Button size="xs" variant="secondary" onClick={() => { setAvisoMarcas(''); alMarcarIguales?.(); }}>
          {t('marcar_iguales', 'Marcar los iguales ({n})').replace('{n}', iguales)}
        </Button></div>
      )}
      {/* El movimiento */}
      <div className="select-text">
        <p className="text-xs font-bold uppercase">{ingreso ? t('ingreso', 'Ingreso') : t('gasto', 'Gasto')} · {m.cuenta_alias}</p>
        <p className="font-bold">{m.concepto_bancario}</p>
        <p className="font-mono text-lg font-black">{formatFechaCorta(m.fecha)}<span className="ml-4">{formatImporte(m.importe)}</span></p>
        {/* Las partes no suman el importe (17/12/2026, petición del usuario): aviso bien visible, casi siempre es un
            error al escribir un importe (170 en lugar de 670). */}
        {Math.abs(m.libre) > 0.004 && m.asignado !== 0 && (
          <p role="alert" className="mt-1 rounded-md border-2 border-warning-border p-2 text-sm font-bold">
            ⚠ {t('aviso_partes', 'Las partes conciliadas suman {s} y el movimiento es de {i}: faltan {f}. Revisa los importes (lápiz) o añade lo que falta.')
              .replace('{s}', formatImporte(m.asignado)).replace('{i}', formatImporte(m.importe)).replace('{f}', formatImporte(m.libre))}
          </p>
        )}
      </div>

      {/* Lo ya conciliado, con sus datos (16/12/2026, petición del usuario): factura o mensualidad, lo que
          lleva pagado y el importe asignado, que se puede cambiar o quitar. */}
      {conciliaciones.length > 0 && (
        <div>
          <h2 className="mb-1 select-text text-sm font-black">{t('ya_conciliado', 'Conciliado con')}</h2>
          <ul className="flex flex-col gap-2">
            {conciliaciones.map((c) => (
              <li key={c.id} className={`rounded-lg p-2 ${ingreso ? 'bg-success text-on-success' : 'bg-destructive text-on-destructive'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="select-text text-sm">
                    {c.factura_id ? (
                      <>
                        <p className="font-black">{c.emisor_nombre || t('factura', 'Factura')}{c.numero_factura ? ` · ${c.numero_factura}` : ''}</p>
                        {c.factura_concepto && <p>{c.factura_concepto}</p>}
                        <p>
                          {t('fecha_factura', 'Fecha')} <span className="font-mono">{formatFechaDocumento(c.fecha_factura)}</span>
                          {' · '}{t('total_factura', 'Total')} <span className="font-mono">{formatImporte(c.factura_total)}</span>
                          {' · '}{t('pagado_factura', 'Pagado')} <span className="font-mono">{formatImporte(c.factura_pagado)}</span>
                          {Number(c.factura_total) - Number(c.factura_pagado) > 0.004 && (
                            <>{' · '}{t('pendiente_factura', 'Pendiente')} <span className="font-mono">{formatImporte(Number(c.factura_total) - Number(c.factura_pagado))}</span></>
                          )}
                        </p>
                        <CasillaFactura f={datos.partes_bc?.[c.id]?.factura} />
                      </>
                    ) : c.contrato_id ? (
                      <>
                        <p className="font-black">{nombreConcepto(c, idioma)} · {c.contrato_codigo}{c.propiedad_nombre ? ` · ${c.propiedad_nombre}` : ''}</p>
                        <p>
                          {c.inquilino || ''}
                          {c.periodo ? ` · ${nombreMes(c.periodo)}` : ''}
                          {c.contrato_renta != null && <>{' · '}{t('renta_contrato', 'Renta')} <span className="font-mono">{formatImporte(c.contrato_renta)}</span></>}
                        </p>
                        {c.mes && c.mes.esperado - c.mes.cobrado > 0.004 && (
                          <div className="my-1 rounded-md border border-border bg-surface1 p-2 text-on-surface1" role="group" aria-label={t('cobro_menor', 'Cobro menor')}>
                            <p>{t('cobrado', 'cobrado {c} de {r}').replace('{c}', formatImporte(c.mes.cobrado)).replace('{r}', formatImporte(c.mes.esperado))}</p>
                            <div className="my-1 flex flex-wrap items-center gap-2">
                              <span className="font-bold">{t('cobro_menor', 'Cobro menor')}</span>
                              {[[true, t('si', 'Sí')], [false, t('no', 'No')]].map(([valor, texto]) => (
                                <Button key={texto} size="xs" variant={c.mes.cobro_menor === valor ? 'primary' : 'secondary'} aria-pressed={c.mes.cobro_menor === valor}
                                  onClick={() => cambiarCobroMenor(c.id, valor)}>{c.mes.cobro_menor === valor ? '✓ ' : ''}{texto}</Button>
                              ))}
                            </div>
                            <p>
                              {c.mes.cobro_menor === true && t('cobro_menor_es_si', 'En los ingresos cuenta lo cobrado.')}
                              {c.mes.cobro_menor === false && t('cobro_menor_es_no', 'Faltan {f} por conciliar.').replace('{f}', formatImporte(c.mes.esperado - c.mes.cobrado))}
                              {c.mes.cobro_menor == null && <span className="font-bold">⚠ {t('cobro_menor_falta', 'Falta contestar Sí o No.')}</span>}
                            </p>
                          </div>
                        )}
                        <NotaEditable c={c} t={t} onGuardar={(x) => cambiarNotas(c.id, x)} />
                      </>
                    ) : (
                      <>
                        <p className="font-black">{nombreConcepto(c, idioma)}</p>
                        {/* Abono de una factura (31/12/2026): cuenta como ella (año, carpeta y casilla). */}
                        {c.abono_de && <p>{t('abono_de_factura', 'De la factura {f}. Resta de su gasto, en la misma casilla.').replace('{f}', c.abono_de)}</p>}
                        {/* Plazo de comunidad que paga (29/12/2026). */}
                        {c.plazo_info && <p>{c.plazo_info.split('|')[1]} · {t('plazo_comunidad', 'Plazo del {f}').replace('{f}', c.plazo_info.split('|')[0])}</p>}
                        {/* «Gasto del año» y «Casilla IRPF» de esta conciliación (23/12/2026, petición del usuario): se ven y se
                            cambian aquí; sin tocar, los del concepto. */}
                        {/* 24/12/2026 (petición del usuario): también los ingresos sueltos (p. ej. lo que paga la vendedora
                            por la aluminosis, que compensa la comunidad: suma en el beneficio y resta en la casilla 0109). */}
                        {!c.factura_id && !c.contrato_id && !c.abono_de && (c.tipo === 'GASTO' ? conEfecto(c.concepto_codigo) : conEfectoIngreso(c.concepto_codigo)) && (
                          <EfectoGasto t={t} ingreso={c.tipo !== 'GASTO'} abono={c.concepto_codigo === 'ABONO_GASTO'}
                            valor={c.efecto_beneficio ? { efecto: c.efecto_beneficio, casilla: c.casilla_irpf || '' }
                              : { efecto: c.concepto_efecto_beneficio || 'BENEFICIO', casilla: c.concepto_efecto_beneficio === 'BENEFICIO_RENTA' ? (c.concepto_casilla || '') : '' }}
                            onChange={(v) => cambiarEfecto(c.id, v)} />
                        )}
                        {/* Justificante de la parte (24/12/2026, petición del usuario; antes solo la póliza de la prima de
                            seguro): ver, quitar, elegir uno de la app o subir un PDF. Aviso si va a la renta y no lo tiene. */}
                        {!c.abono_de && <Justificante c={c} t={t} parte={datos.partes_bc?.[c.id]} onCambio={cargar} onVer={onVerFactura} />}
                        {/* Compensación (23/12/2026): con qué movimiento se anula. */}
                        {c.compensa_info && (
                          <p>{t('compensado_con', 'Compensado con el movimiento del {f} ({c})').replace('{f}', c.compensa_info.split('|')[0]).replace('{c}', c.compensa_info.split('|')[1] || '')}</p>
                        )}
                        {c.concepto_codigo === RESERVA_PERDIDA && (
                          <div className="my-1 rounded-md border border-border bg-surface1 p-2 text-on-surface1">
                            <SiNo t={t} titulo={t('suma_ingresos', 'Sumar a ingresos de alquiler')} valor={c.suma_ingresos} onChange={(v) => cambiarSumaIngresos(c.id, v)} />
                            <p className="mt-1">{c.suma_ingresos ? t('suma_si', 'Suma en los ingresos del piso (casilla 0102) en el año del cobro.') : t('suma_no', 'No cuenta en la declaración.')}</p>
                          </div>
                        )}
                        <NotaEditable c={c} t={t} onGuardar={(x) => cambiarNotas(c.id, x)} siempre />
                      </>
                    )}
                    <p className="mt-1 font-bold">
                      {t('asignado', 'Asignado')}{' '}
                      {editando?.id === c.id ? (
                        <span className="inline-flex items-center gap-1">
                          <input className="input-base w-[11ch] text-right font-mono text-on-surface1" value={editando.texto} inputMode="decimal" autoFocus
                            onChange={(e) => setEditando({ id: c.id, texto: e.target.value })}
                            onKeyDown={(e) => { if (e.key === 'Enter') cambiarImporte(c.id, editando.texto); if (e.key === 'Escape') setEditando(null); }} />
                          <Button size="xs" variant="primary" isIconOnly onClick={() => cambiarImporte(c.id, editando.texto)} aria-label={t('guardar', 'Guardar')} title={t('guardar', 'Guardar')}><Check size={12} /></Button>
                          <Button size="xs" variant="secondary" isIconOnly onClick={() => setEditando(null)} aria-label="Cancelar" title="Cancelar"><X size={12} /></Button>
                        </span>
                      ) : (
                        <>
                          <span className="font-mono">{formatImporte(c.importe)}</span>
                          {!conAbono(c) && <button type="button" className="ml-1 rounded p-0.5 align-middle hover:bg-surface-hover" aria-label={t('cambiar_importe', 'Cambiar el importe')} title={t('cambiar_importe', 'Cambiar el importe')}
                            onClick={() => setEditando({ id: c.id, texto: importeParaEditar(c.importe) })}><Pencil size={13} /></button>}
                        </>
                      )}
                    </p>
                    {!c.abono_de && <Imputacion c={c} m={m} t={t} onGuardar={(cuerpo) => cambiarImputacion(c.id, cuerpo)} />}
                  </div>
                  <Button size="xs" variant="secondary" onClick={() => setQuitando(c.id)}>{t('quitar', 'Quitar')}</Button>
                </div>
                {quitando === c.id && (
                  <div className="mt-2 rounded-md border border-destructive-border bg-surface1 p-2 text-on-surface1">
                    <p className="select-text text-sm font-bold text-destructive-text">{conAbono(c) ? t('quitar_confirmar_abono', '¿Quitar la factura y su abono del movimiento?') : t('quitar_confirmar_una', '¿Quitar esta del movimiento?')}</p>
                    <div className="mt-1 flex gap-2">
                      <Button size="xs" variant="danger" onClick={() => quitar(c.id)}>{t('quitar', 'Quitar')}</Button>
                      <Button size="xs" variant="secondary" isIconOnly onClick={() => setQuitando(null)} aria-label="Cancelar" title="Cancelar"><X size={12} /></Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Propuestas */}
      {Math.abs(m.libre) > 0.004 && (
        <div>
          <h2 className="mb-1 select-text text-sm font-black">{t('propuestas', 'Propuestas')}</h2>
          {propuestas.length === 0 && <p className="select-text text-sm">{t('sin_propuestas', 'No encuentro nada que cuadre. Puedes elegirlo a mano.')}</p>}
          <ul className="flex flex-col gap-1">
            {propuestas.map((p, i) => (
              <li key={`${p.contrato_id || p.factura_id || p.concepto}-${p.periodo || ''}-${p.entrada ? 'E' : ''}`} className="rounded-lg border border-border p-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="select-text text-sm">
                    {p.factura_id ? <PropuestaFactura p={p} m={m} t={t} /> : (
                      <>
                        <p>
                          {i === 0 && datos.segura && <EstrellaVerde className="mr-1.5" />}
                          {textoPropuesta(p, t, nombreDe)}
                        </p>
                        <p>
                          <ImportePropuesta p={p} />
                          {' '}<Semaforo puntos={p.puntos} t={t} /> {p.motivos.join(', ')}
                        </p>
                      </>
                    )}
                  </div>
                  <Button size="xs" variant="primary" onClick={() => conciliar({ ...p, origen: 'PROPUESTA', puntuacion: p.puntos })}>
                    {t('conciliar', 'Conciliar')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Añadir más (16/12/2026): también con el pago ya asignado; entonces hay que bajar antes el
          importe de una de las de arriba (lápiz) o quitarla, para dejar hueco. */}
      {Math.abs(m.libre) <= 0.004 && conciliaciones.length > 0 && (
        <p className="select-text text-sm">{t('anadir_lleno', 'El pago está asignado entero. Para añadir otra factura o mensualidad, baja antes el importe de una (lápiz) o quítala.')}</p>
      )}
      {(ingreso
        ? <AManoIngreso m={m} t={t} conciliar={conciliar} conceptos={conceptos} idioma={idioma} alNuevoConcepto={alNuevoConcepto} />
        : <AManoGasto m={m} t={t} abonable={!otros.length} conciliar={conciliar} conceptos={conceptos} idioma={idioma} alNuevoConcepto={alNuevoConcepto} />)}
    </div>
  );
}

/** ¿Esta conciliación (o este concepto a mano) lleva «Gasto del año» y «Casilla IRPF»? Gastos sueltos: no facturas,
 * ni contratos, ni compensaciones, ni la cuota de comunidad (su casilla la pone su cálculo), ni el préstamo. */
// Dividendos (26/12/2026, petición del usuario): son reparto del beneficio, no un gasto; el Beneficio anual los pone
// aparte (services/beneficioAnual.js, DIVIDENDOS) y no restan nunca: sin «Gasto del año» ni casilla.
const DIVIDENDOS = ['DIVIDENDO_DANI', 'DIVIDENDO_SOCIOS'];
const conEfecto = (codigo, destino = 'NADA') => destino === 'NADA' && !COMPENSACION.includes(codigo) && !DIVIDENDOS.includes(codigo) && !['CUOTA_COMUNIDAD', 'PRESTAMO', 'FACTURA'].includes(codigo);
/** Lo mismo para un ingreso (24/12/2026): los sueltos; no rentas, fianzas, reservas, traspasos ni compensaciones. */
const conEfectoIngreso = (codigo, destino = 'NADA') => destino === 'NADA' && !COMPENSACION.includes(codigo)
  && !['RENTA', 'DEVOLUCION_RENTA', 'SUMINISTROS', 'RESERVA', 'RESERVA_NO_CONFIRMADA', 'FIANZA_COBRADA', 'INCASOL_RECUPERADA', 'TRASPASO_ENTRADA'].includes(codigo);

/** Lo que trae un concepto por defecto: { efecto: NADA | BENEFICIO | BENEFICIO_RENTA, casilla }. */
function efectoDelConcepto(k) {
  if (!k) return { efecto: 'BENEFICIO', casilla: '' };
  return { efecto: k.efecto_beneficio || 'BENEFICIO', casilla: k.efecto_beneficio === 'BENEFICIO_RENTA' ? (k.casilla_irpf || '') : '' };
}

/**
 * «Casilla IRPF» de una factura conciliada (30/12/2026, petición del usuario): solo se enseña; se cambia en la propia
 * factura. Es la del documento (s_files.casilla_irpf) o, sin ella, la de su carpeta.
 */
function CasillaFactura({ f }) {
  const { t } = useTmTr('Documentos');
  if (!f) return null;
  const texto = sinCasillaPropia(f.tipo_hacienda)
    ? destinoIrpf({ en_facturas: true, hacienda_defecto: f.tipo_hacienda }, t)
    : nombreCasillaIrpf(f.casilla || f.carpeta, t);
  return <p><span className="font-bold">{t('casilla_irpf', 'Casilla IRPF')}</span>: {texto}</p>;
}

/**
 * «Gasto del año» y «Casilla IRPF» (23/12/2026, petición del usuario). Marcado = resta en el beneficio del año; sin
 * marcar = solo una nota informativa (y sin casilla). La casilla, si va a la renta. `valor` = { efecto, casilla }.
 */
// abono (28/12/2026): «Abono de gasto», un ingreso que resta del gasto (p. ej. una factura del agua anulada).
function EfectoGasto({ t, valor, onChange, disabled = false, ingreso = false, abono = false }) {
  const gasto = valor.efecto !== 'NADA';
  const casilla = valor.efecto === 'BENEFICIO_RENTA' ? valor.casilla : '';
  const poner = (g, c) => onChange(!g ? { efecto: 'NADA', casilla: '' } : c ? { efecto: 'BENEFICIO_RENTA', casilla: c } : { efecto: 'BENEFICIO', casilla: '' });
  // Dentro de la tarjeta (23/12/2026, petición del usuario): «Casilla IRPF» y su lista en la misma fila, sin filas en
  // blanco y sin salirse; la lista cerrada enseña solo el código («0106»), la abierta el texto entero.
  const opciones = [['', t('no_va_renta', 'No va a la renta')], ...CASILLAS_IRPF.filter(([c]) => c !== 'NO')];
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1" onClick={(e) => e.stopPropagation()}>
      <label className="flex items-center gap-2 text-sm font-bold">
        <input type="checkbox" className="h-4 w-4" checked={gasto} disabled={disabled} onChange={(e) => poner(e.target.checked, casilla)} />
        <span className="select-text">{abono ? t('abono_del_anio', 'Abono del año (resta del gasto en el beneficio)') : ingreso ? t('ingreso_del_anio', 'Ingreso del año (suma en el beneficio)') : t('gasto_del_anio', 'Gasto del año (resta en el beneficio)')}</span>
      </label>
      {gasto ? (
        <label className="flex min-w-0 max-w-full items-center gap-2">
          <span className="select-text shrink-0 text-xs font-bold">{ingreso ? t('casilla_irpf_resta', 'Casilla IRPF (resta de ese gasto)') : t('casilla_irpf', 'Casilla IRPF')}</span>
          <span className="min-w-0 max-w-full" style={{ width: `calc(${Math.max(16, t('no_va_renta', 'No va a la renta').length)}ch + 3rem)` }}>
            <SelectLista value={casilla} disabled={disabled} onChange={(v) => poner(true, v)} ariaLabel={t('casilla_irpf', 'Casilla IRPF')}
              opciones={opciones.map(([c, txt]) => ({ value: c, label: c ? `${c} · ${txt}` : txt, resumen: c || txt }))}
              className="input-base h-8 w-full rounded-md border-border bg-background px-2 text-sm font-bold" />
          </span>
        </label>
      ) : <span className="select-text text-xs font-bold">{t('solo_nota', 'Sin marcar: solo es una nota informativa')}</span>}
    </div>
  );
}

/**
 * Cómo cuenta un concepto de gasto (23/12/2026, petición del usuario): en el Beneficio anual y en la renta. null si no
 * se sabe decir en una línea (p. ej. los de ingreso).
 */
function comoCuentaGasto(k, t) {
  if (!k || k.sentido !== 'GASTO') return null;
  const nota = t('cuenta_nota', 'Solo nota: no resta en el beneficio ni va a la renta');
  const beneficio = t('cuenta_beneficio', 'Resta en el beneficio (gasto no deducible). No va a la renta');
  const renta = (c) => t('cuenta_renta', 'Resta en el beneficio y va a la renta, casilla {c}').replace('{c}', c || '—');
  if (DIVIDENDOS.includes(k.codigo)) return t('cuenta_dividendo', 'Reparto del beneficio: no es un gasto, no resta en el beneficio ni va a la renta');
  if (k.efecto_beneficio === 'NADA') return nota;
  if (k.efecto_beneficio === 'BENEFICIO_RENTA') return renta(k.casilla_irpf);
  if (k.efecto_beneficio === 'BENEFICIO') return beneficio;
  // Los del sistema sin «Cómo cuenta» guardado: como los trata services/beneficioAnual.js.
  if (k.codigo === 'FACTURA') return t('cuenta_factura', 'Como la factura: su carpeta dice si va a la renta y a qué casilla');
  if (k.codigo === 'CUOTA_COMUNIDAD') return renta('0109');
  if (['OTRO_GASTO', 'COMISION', 'IMPUESTO'].includes(k.codigo)) return beneficio;
  if (String(k.codigo).startsWith('COMPENSACION')) return t('cuenta_compensacion', 'Ni gasto ni ingreso: se anula con el otro movimiento');
  return null;
}

/**
 * Selector de concepto (16/12/2026): los activos del sentido del movimiento, en el idioma de la web.
 */
/** Conceptos por orden alfabético en el idioma de la web (25/12/2026, petición del usuario). */
const alfabetico = (lista, idioma) => [...lista].sort((a, b) => nombreConcepto(a, idioma).localeCompare(nombreConcepto(b, idioma), idioma, { sensitivity: 'base', numeric: true }));

function SelectConcepto({ t, conceptos, idioma, sentido, value, onChange, alNuevo }) {
  const lista = alfabetico(conceptos.filter((k) => k.sentido === sentido && k.activo), idioma);
  // Botón «+» (22/12/2026, petición del usuario): abre «Nuevo concepto» con el tipo (ingreso o gasto) ya puesto.
  const textoNuevo = sentido === 'INGRESO' ? t('nuevo_concepto_ingreso', 'Nuevo concepto de ingreso') : t('nuevo_concepto_gasto', 'Nuevo concepto de gasto');
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-end gap-2">
      <label className="flex min-w-0 flex-col gap-1">
        <span className="select-text text-xs font-bold">{t('concepto', 'Qué es')}</span>
        <select className="input-base w-auto max-w-full" value={value} onChange={(e) => onChange(e.target.value)}>
          {lista.map((k) => <option key={k.id} value={k.codigo}>{nombreConcepto(k, idioma)}</option>)}
        </select>
      </label>
      {alNuevo && <BotonAnadir pequeno texto={textoNuevo} onClick={() => alNuevo(sentido)} />}
      </div>
      {/* Cómo cuenta el elegido, antes de conciliar (23/12/2026). */}
      {/* Sin «Gasto del año» / «Casilla IRPF» debajo (facturas, compensación, comunidad…): se dice cómo cuenta. */}
      {!conEfecto(value, lista.find((k) => k.codigo === value)?.destino) && comoCuentaGasto(lista.find((k) => k.codigo === value), t) && (
        <p className="select-text text-xs font-bold">{comoCuentaGasto(lista.find((k) => k.codigo === value), t)}</p>
      )}
    </div>
  );
}

const RESERVA_PERDIDA = 'RESERVA_NO_CONFIRMADA';
const COMPENSACION = ['COMPENSACION_G', 'COMPENSACION_I'];   // compensación entre dos movimientos (23/12/2026)

/**
 * Compensación (23/12/2026, petición del usuario): este movimiento y otro del mismo importe y signo contrario se anulan
 * (ni gasto ni ingreso). Lista los movimientos sin conciliar que encajan (±60 días, el más cercano primero) y concilia
 * los dos a la vez.
 * 24/12/2026 (petición del usuario): si se escribe un «Importe a asignar», solo salen los movimientos de ese importe
 * (para compensar en parte, p. ej. una devolución parcial) y se compensa ese importe; si está vacío, los del importe
 * que le queda al movimiento.
 */
function Compensar({ m, t, concepto, conciliar, importe = '' }) {
  const [lista, setLista] = useState(null);
  const [notas, setNotas] = useState('');
  // Arrastrar una fila de la lista aquí (25/12/2026, petición del usuario): sirve para compensar con un movimiento de
  // otro importe, p. ej. 950 € con una transferencia de 954 € (los 4 € de comisión se concilian después como gasto).
  const [soltado, setSoltado] = useState(null);   // { x, error }
  const [encima, setEncima] = useState(false);
  useEffect(() => { setSoltado(null); }, [m.id]);
  const soltar = async (e) => {
    e.preventDefault(); setEncima(false);
    const id = Number(e.dataTransfer.getData('application/x-alkim-mov'));
    if (!id) return;
    if (id === Number(m.id)) { setSoltado({ error: t('compensar_mismo', 'Un movimiento no se compensa consigo mismo.') }); return; }
    try {
      const d = await pedir(`/conciliaciones/movimientos/${id}`);
      const x = d?.movimiento;
      if (!x) throw new Error(t('compensar_no_visto', 'No encuentro ese movimiento.'));
      if (Math.sign(Number(x.importe)) === Math.sign(Number(m.importe))) throw new Error(t('compensar_signo', 'Tiene que ser de signo contrario (un cobro con un pago).'));
      if (Math.abs(Number(x.libre)) < 0.005) throw new Error(t('compensar_sin_libre', 'Ese movimiento ya está conciliado del todo.'));
      setSoltado({ x });
    } catch (err) { setSoltado({ error: err.message }); }
  };
  const escrito = Math.abs(aNumero(importe));
  const buscado = Number.isFinite(escrito) && escrito > 0 ? Math.min(escrito, Math.abs(Number(m.libre))) : Math.abs(Number(m.libre));
  const cuanto = Math.sign(Number(m.libre)) * Math.round(buscado * 100) / 100;   // con el signo de este movimiento
  useEffect(() => {
    setLista(null);
    const pausa = setTimeout(() => {
      pedir(`/conciliaciones/movimientos/${m.id}/compensables?importe=${buscado}`).then((r) => setLista(r.movimientos || [])).catch(() => setLista([]));
    }, 300);
    return () => clearTimeout(pausa);
  }, [m.id, m.libre, buscado]);
  if (lista == null) return <Spinner />;
  const x = soltado?.x;
  const conX = x ? Math.min(buscado, Math.abs(Number(x.libre))) : 0;               // lo que se compensa con el soltado
  const cuantoX = Math.sign(Number(m.libre)) * Math.round(conX * 100) / 100;
  const quedaOtro = x ? Math.round((Math.abs(Number(x.libre)) - conX) * 100) / 100 : 0;
  const quedaEste = x ? Math.round((Math.abs(Number(m.libre)) - conX) * 100) / 100 : 0;
  return (
    <div className={`flex flex-col gap-2 rounded-lg ${encima ? 'outline-dashed outline-2 outline-offset-4 outline-white' : ''}`}
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes('application/x-alkim-mov')) { e.preventDefault(); e.dataTransfer.dropEffect = 'link'; setEncima(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEncima(false); }}
      onDrop={soltar}>
      <p className="select-text text-xs font-bold">{t('compensar_titulo3', 'Movimientos con los que se compensa (signo contrario, del importe a asignar)')}: <span className="font-mono">{formatImporte(buscado)}</span></p>
      <p className="select-text rounded-md border border-dashed border-border p-2 text-xs">{t('compensar_arrastra', 'O arrastra aquí un movimiento de la lista (aunque su importe sea otro).')} <span className="whitespace-nowrap font-bold" aria-hidden="true">(✗ / ⚠)</span></p>
      {soltado?.error && <p role="alert" className="select-text text-sm font-bold">⚠ {soltado.error}</p>}
      {x && (
        <div className="flex flex-col gap-1 rounded-md border-2 border-white p-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="select-text">{x.concepto_bancario}{x.cuenta_id !== m.cuenta_id && ` · ${x.cuenta_alias}`}<span className="block font-mono">{formatFechaCorta(x.fecha)}<span className="ml-4">{formatImporte(x.importe)}</span></span></span>
            <Button size="xs" variant="primary" onClick={() => conciliar({ concepto, compensa_movimiento_id: x.id, importe: cuantoX, notas, origen: 'MANUAL' })}>
              {t('compensar_con', 'Seleccionar')}
            </Button>
          </div>
          <span className="select-text text-xs">
            {t('compensar_se_compensan', 'Se compensan {n}.').replace('{n}', formatImporte(conX))}
            {quedaOtro > 0.004 && ` ${t('compensar_queda_otro', 'Al otro le quedarán {n} por conciliar (p. ej. una comisión: concílialo después como gasto).').replace('{n}', formatImporte(quedaOtro))}`}
            {quedaEste > 0.004 && ` ${t('compensar_queda_este', 'A este le quedarán {n} por conciliar.').replace('{n}', formatImporte(quedaEste))}`}
          </span>
        </div>
      )}
      {!lista.length && <p className="select-text text-sm">{t('compensar_ninguno3', 'No hay ningún movimiento sin conciliar de signo contrario con ese importe (60 días antes o después).')}</p>}
      {(lista.length > 0 || x) && (
        <label className="flex min-w-0 flex-col gap-1">
          <span className="select-text text-xs font-bold">{t('notas', 'Notas')}</span>
          <input className="input-base" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={255} />
        </label>
      )}
      <ul className="flex flex-col gap-1">
        {lista.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-2 rounded-md border border-border p-2 text-sm">
            <span className="select-text">
              {/* El concepto del banco; la cuenta, solo si es otra (29/12/2026, petición del usuario). */}
              {x.concepto_bancario}{x.cuenta_id !== m.cuenta_id && ` · ${x.cuenta_alias}`}<span className="block font-mono">{formatFechaCorta(x.fecha)}<span className="ml-4">{formatImporte(x.importe)}</span></span>
            </span>
            <Button size="xs" variant="primary"
              onClick={() => conciliar({ concepto, compensa_movimiento_id: x.id, importe: cuanto, notas, origen: 'MANUAL' })}>
              {t('compensar_con', 'Seleccionar')}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
/** Botones Sí / No; `valor` null = sin contestar. */
function SiNo({ t, titulo, valor, onChange }) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={titulo}>
      <span className="select-text text-sm font-bold">{titulo}</span>
      {[[true, t('si', 'Sí')], [false, t('no', 'No')]].map(([v, texto]) => (
        <Button key={texto} size="xs" variant={valor === v ? 'primary' : 'secondary'} aria-pressed={valor === v} onClick={() => onChange(v)}>
          {valor === v ? '✓ ' : ''}{texto}
        </Button>
      ))}
    </div>
  );
}

function AManoIngreso({ m, t, conciliar, conceptos, idioma, alNuevoConcepto }) {
  const [contratos, setContratos] = useState([]);
  const [sel, setSel] = useState({ concepto: 'RENTA', contrato_id: '', periodo: '', importe: '', notas: '', suma: null });
  useEffect(() => {
    // Los contratos llegan ordenados por lo que encajan con el ingreso (importe, fecha, nombre, habitación y
    // piso de la cuenta; 15/12/2026): se deja elegido el primero y su mejor mes, si encaja algo.
    setSel({ concepto: 'RENTA', contrato_id: '', periodo: '', importe: String(m.libre).replace('.', ','), notas: '', suma: null });
    pedir(`/conciliaciones/movimientos/${m.id}/contratos`).then((r) => {
      const lista = r.contratos || [];
      setContratos(lista);
      const mejor = lista[0];
      if (mejor && mejor.puntos >= 30) setSel((s) => ({ ...s, contrato_id: String(mejor.id), periodo: mejor.mejor_periodo || '' }));
    }).catch(() => setContratos([]));
  }, [m.id, m.libre]);
  const k = conceptos.find((x) => x.codigo === sel.concepto);
  const destino = k?.destino || 'MENSUALIDAD';
  const conContrato = destino === 'MENSUALIDAD' || destino === 'CONTRATO';
  // «Ingreso del año» y «Casilla IRPF» (24/12/2026, petición del usuario), como en los gastos sueltos.
  const [efectoIng, setEfectoIng] = useState({ efecto: 'BENEFICIO', casilla: '' });
  useEffect(() => { setEfectoIng({ efecto: 'BENEFICIO', casilla: '' }); }, [sel.concepto, m.id]);
  const conEfectoIng = !conContrato && conEfectoIngreso(sel.concepto, destino);
  const contrato = contratos.find((c) => String(c.id) === String(sel.contrato_id));
  // Reserva no confirmada (20/12/2026, petición del usuario): sin contrato; se dice si suma en los ingresos de alquiler.
  const esReserva = sel.concepto === RESERVA_PERDIDA;
  // Al cambiar de contrato, su mes que mejor encaja (15/12/2026). Fianza cobrada: su importe (16/12/2026).
  // Lo que falta de la fianza (25/12/2026, petición del usuario: la reserva de 50 € se aplica a la fianza): se propone
  // solo el resto, no la fianza entera.
  const fianzaPendiente = (c) => (c?.fianza_importe > 0 ? Math.max(0, Math.round((Number(c.fianza_importe) - Number(c.fianza_cobrada || 0)) * 100) / 100) : null);
  const contratosElegibles = sel.concepto === 'FIANZA_COBRADA' ? contratos.filter((c) => fianzaPendiente(c) > 0) : contratos;
  const ponerImporteFianza = (c, concepto) => {
    const falta = fianzaPendiente(c);
    if (concepto === 'FIANZA_COBRADA' && falta > 0) return String(Math.min(Number(m.libre), falta)).replace('.', ',');
    return null;
  };
  const cambiar = (e) => {
    const { name, value } = e.target;
    if (name === 'contrato_id') {
      const c = contratos.find((x) => String(x.id) === String(value));
      setSel((s) => ({ ...s, contrato_id: value, periodo: c?.mejor_periodo || '', importe: ponerImporteFianza(c, s.concepto) ?? s.importe }));
    } else setSel((s) => ({ ...s, [name]: value }));
  };
  // «Fianza cobrada» (26/12/2026, petición del usuario): solo los contratos con fianza por cobrar, para no apuntarla al
  // contrato equivocado (pasó con los 50 € de la reserva de LN-H2-2026-01, puestos en el contrato anterior). Si el
  // contrato elegido ya la tiene entera, se pasa al primero (el que mejor encaja) que tenga algo pendiente.
  const cambiarConcepto = (codigo) => setSel((s) => {
    let c = contratos.find((x) => String(x.id) === String(s.contrato_id));
    let contratoId = s.contrato_id;
    if (codigo === 'FIANZA_COBRADA' && !(fianzaPendiente(c) > 0)) {
      c = contratos.find((x) => fianzaPendiente(x) > 0);
      contratoId = c ? String(c.id) : '';
    }
    return { ...s, concepto: codigo, contrato_id: contratoId, importe: ponerImporteFianza(c, codigo) ?? String(m.libre).replace('.', ',') };
  });
  const enviar = () => conciliar({
    concepto: sel.concepto, contrato_id: conContrato ? Number(sel.contrato_id) || null : null,
    periodo: destino === 'MENSUALIDAD' ? sel.periodo || null : null,
    importe: aNumero(sel.importe), notas: sel.notas, origen: 'MANUAL',
    ...(esReserva ? { suma_ingresos: sel.suma } : {}),
    ...(conEfectoIng ? { efecto_beneficio: efectoIng.efecto, casilla_irpf: efectoIng.casilla || null } : {}),
  });
  const falta = Math.abs(Number(m.libre)) <= 0.004 || (esReserva && sel.suma === null) || (conContrato && !sel.contrato_id) || (destino === 'MENSUALIDAD' && !sel.periodo);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-2">
      <legend className="select-text px-1 text-sm font-black">{t('a_mano', 'Elegir a mano')}</legend>
      <SelectConcepto t={t} conceptos={conceptos} idioma={idioma} sentido="INGRESO" value={sel.concepto} onChange={cambiarConcepto} alNuevo={alNuevoConcepto} />
      {COMPENSACION.includes(sel.concepto) && <Compensar m={m} t={t} concepto={sel.concepto} conciliar={conciliar} importe={sel.importe} />}
      {conContrato && (
        <label className="flex min-w-0 flex-col gap-1">
          <span className="select-text text-xs font-bold">{t('contrato', 'Contrato')}</span>
          <select className="input-base w-auto max-w-full" name="contrato_id" value={sel.contrato_id} onChange={cambiar}>
            <option value="">—</option>
            {contratosElegibles.map((c) => <option key={c.id} value={c.id}>{c.puntos >= 30 ? '★ ' : ''}{c.codigo}{c.inquilinos.length ? ` · ${c.inquilinos.join(', ')}` : ''}{c.motivos?.length && c.puntos >= 30 ? ` — ${c.motivos.join(', ')}` : ''}</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-wrap items-end gap-2">
        {destino === 'MENSUALIDAD' && (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('mes', 'Mes')}</span>
            <select className="input-base w-auto max-w-full" name="periodo" value={sel.periodo} onChange={cambiar} disabled={!contrato}>
              <option value="">—</option>
              {(contrato?.meses || []).map((x) => (
                <option key={x.periodo} value={x.periodo}>
                  {nombreMes(x.periodo)} · {t('cobrado', 'cobrado {c} de {r}').replace('{c}', formatImporte(x.cobrado)).replace('{r}', formatImporte(x.esperado))}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex min-w-0 flex-col gap-1">
          <span className="select-text text-xs font-bold">{t('importe_asignar', 'Importe a asignar')}</span>
          <input className="input-base w-[11ch] text-right font-mono" name="importe" value={sel.importe} onChange={cambiar} inputMode="decimal" />
        </label>
      </div>
      {sel.concepto === 'FIANZA_COBRADA' && contrato?.fianza_importe > 0 && (
        <p className="select-text text-xs font-bold">
          {fianzaPendiente(contrato) > 0
            ? t('fianza_pendiente', 'Pendiente de fianza: {p} de {t}.').replace('{p}', formatImporte(fianzaPendiente(contrato))).replace('{t}', formatImporte(contrato.fianza_importe))
            : `⚠ ${t('fianza_completa', 'La fianza de este contrato ({t}) ya está cobrada entera.').replace('{t}', formatImporte(contrato.fianza_importe))}`}
        </p>
      )}
      <label className="flex min-w-0 flex-col gap-1">
        <span className="select-text text-xs font-bold">{t('notas', 'Notas')}</span>
        <input className="input-base" name="notas" value={sel.notas} onChange={cambiar} maxLength={255} />
      </label>
      {conEfectoIng && <EfectoGasto t={t} ingreso abono={sel.concepto === 'ABONO_GASTO'} valor={efectoIng} onChange={setEfectoIng} />}
      {esReserva && (
        <div className="flex flex-col gap-1">
          <SiNo t={t} titulo={t('suma_ingresos', 'Sumar a ingresos de alquiler')} valor={sel.suma} onChange={(v) => setSel((x) => ({ ...x, suma: v }))} />
          <p className="select-text text-xs">
            {sel.suma === null && t('suma_falta', 'Contesta Sí o No para poder conciliar.')}
            {sel.suma === true && t('suma_si', 'Suma en los ingresos del piso (casilla 0102) en el año del cobro.')}
            {sel.suma === false && t('suma_no', 'No cuenta en la declaración.')}
          </p>
        </div>
      )}
      <div><Button variant="primary" size="sm" onClick={enviar} disabled={falta}>{t('conciliar', 'Conciliar')}</Button></div>
    </fieldset>
  );
}

function AManoGasto({ m, t, abonable, conciliar, conceptos, idioma, alNuevoConcepto }) {
  const [concepto, setConcepto] = useState('FACTURA');
  const [q, setQ] = useState('');
  const [facturas, setFacturas] = useState([]);
  const [importe, setImporte] = useState('');
  const [notas, setNotas] = useState('');
  const [contratos, setContratos] = useState([]);
  const [contratoId, setContratoId] = useState('');
  const [periodo, setPeriodo] = useState('');
  // Varias facturas en un pago (16/12/2026): si no se escribe importe, a cada factura se le asigna lo que le
  // falta, sin pasar de lo que queda del pago. Así, conciliando varias seguidas se reparte solo.
  const [tocado, setTocado] = useState(false);
  useEffect(() => { setQ(''); setFacturas([]); setImporte(''); setTocado(false); setNotas(''); setConcepto('FACTURA'); setContratoId(''); setPeriodo(''); }, [m.id, m.libre]);
  const libre = Math.abs(Number(m.libre));
  const autoDe = (f) => Math.min(libre, Number(f.pendiente));
  // Factura entera y la diferencia como abono (31/12/2026, petición del usuario): lo pagado es menos que la factura porque
  // se devolvió parte. 0 si el pago ya la cubre. Con varios movimientos marcados no se ofrece: es de un solo pago.
  const abonoDe = (f) => {
    const paga = Math.min(tocado ? Math.abs(aNumero(importe)) : libre, libre);
    const dif = Math.round((Number(f.pendiente) - paga) * 100) / 100;
    return abonable && paga > 0.004 && dif > 0.004 ? dif : 0;
  };
  const k = conceptos.find((x) => x.codigo === concepto);
  // «Gasto del año» y «Casilla IRPF» (23/12/2026): al cambiar de concepto, lo que trae ese concepto por defecto.
  const [efecto, setEfecto] = useState(() => efectoDelConcepto(k));
  useEffect(() => { setEfecto(efectoDelConcepto(k)); }, [concepto, k?.efecto_beneficio, k?.casilla_irpf]); // eslint-disable-line react-hooks/exhaustive-deps
  const destino = k?.destino || 'FACTURA';
  const conContrato = destino === 'MENSUALIDAD' || destino === 'CONTRATO';
  useEffect(() => {
    if (q.trim().length < 2 || destino !== 'FACTURA') { setFacturas([]); return undefined; }
    const reloj = setTimeout(() => {
      pedir(`/conciliaciones/facturas?q=${encodeURIComponent(q.trim())}&mov=${m.id}`).then((r) => setFacturas(r.facturas || [])).catch(() => setFacturas([]));
    }, 300);
    return () => clearTimeout(reloj);
  }, [q, destino]);
  // Fianza devuelta u otro concepto con contrato: la lista de contratos (16/12/2026).
  useEffect(() => {
    if (!conContrato) return;
    pedir(`/conciliaciones/movimientos/${m.id}/contratos`).then((r) => setContratos(r.contratos || [])).catch(() => setContratos([]));
  }, [m.id, conContrato]);
  const aAsignar = tocado ? Math.abs(aNumero(importe)) : libre;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-2">
      <legend className="select-text px-1 text-sm font-black">{t('a_mano', 'Elegir a mano')}</legend>
      <SelectConcepto t={t} conceptos={conceptos} idioma={idioma} sentido="GASTO" value={concepto} onChange={setConcepto} alNuevo={alNuevoConcepto} />
      {COMPENSACION.includes(concepto) && <Compensar m={m} t={t} concepto={concepto} conciliar={conciliar} importe={importe} />}
      <div className="flex flex-wrap items-end gap-2">
        {destino === 'FACTURA' && (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('buscar_factura', 'Buscar factura (emisor, número o importe)')}</span>
            <input className="input-base w-[28ch]" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
        {conContrato && (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('contrato', 'Contrato')}</span>
            <select className="input-base w-auto max-w-full" value={contratoId} onChange={(e) => { setContratoId(e.target.value); setPeriodo(''); }}>
              <option value="">—</option>
              {contratos.map((c) => <option key={c.id} value={c.id}>{c.codigo}{c.inquilinos.length ? ` · ${c.inquilinos.join(', ')}` : ''}</option>)}
            </select>
          </label>
        )}
        {destino === 'MENSUALIDAD' && (
          <label className="flex min-w-0 flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('mes', 'Mes')}</span>
            <select className="input-base w-auto max-w-full" value={periodo} onChange={(e) => setPeriodo(e.target.value)} disabled={!contratoId}>
              <option value="">—</option>
              {(contratos.find((c) => String(c.id) === String(contratoId))?.meses || []).map((x) => (
                <option key={x.periodo} value={x.periodo}>
                  {nombreMes(x.periodo)} · {t('cobrado', 'cobrado {c} de {r}').replace('{c}', formatImporte(x.cobrado)).replace('{r}', formatImporte(x.esperado))}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex min-w-0 flex-col gap-1">
          <span className="select-text text-xs font-bold">{t('importe_asignar_opcional', 'Importe a asignar (vacío = lo que falte)')}</span>
          <input className="input-base w-[11ch] text-right font-mono" value={importe} onChange={(e) => { setImporte(e.target.value); setTocado(e.target.value.trim() !== ''); }} inputMode="decimal"
            placeholder={formatImporte(libre)} />
        </label>
      </div>
      <p className="select-text text-xs">{t('queda_pago', 'Queda del pago por asignar')}: <span className="font-mono">{formatImporte(libre)}</span></p>
      {COMPENSACION.includes(concepto) ? null : destino === 'FACTURA' ? (
        <ul className="flex flex-col gap-1">
          {facturas.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2 rounded-md border border-border p-2 text-sm">
              <span className="select-text">
                {/* Conciliada (con algún pago) (23/12/2026, petición del usuario): estrella azul del tema delante. */}
                {/* Encaje alto con este pago (23/12/2026, petición del usuario): solo el punto verde, el mismo de las propuestas. */}
                {f.alta && <span className="mr-1.5 inline-block h-3 w-3 rounded-full bg-success-border align-[-1px]" aria-label={t('encaje_alto', 'Encaje alto')} title={t('encaje_alto', 'Encaje alto')} />}
                {Number(f.pagado) > 0.004 && (
                  <Star size={14} strokeWidth={2} className="estrella-conciliada estrella-en-panel mr-1 inline align-[-2px]" aria-label={t('estado_SI', 'Conciliado')} />
                )}
                {f.emisor_nombre}{f.numero_factura ? ` · ${f.numero_factura}` : ''} · {formatFechaDocumento(f.fecha)} · {' '}
                {t('pagado', 'pagado {c} de {t}').replace('{c}', formatImporte(f.pagado)).replace('{t}', formatImporte(f.total))}
                {' · '}{t('pendiente_factura', 'Pendiente')} <span className="font-mono">{formatImporte(f.pendiente)}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
              <Button size="xs" variant="primary" disabled={libre <= 0.004 || Number(f.pendiente) <= 0.004}
                title={Number(f.pendiente) <= 0.004 ? t('factura_pagada', 'Ya está pagada entera') : undefined}
                onClick={() => conciliar({ concepto: 'FACTURA', factura_id: f.id, importe: -Math.abs(tocado ? aNumero(importe) : autoDe(f)), origen: 'MANUAL' })}>
                {t('conciliar_importe', 'Conciliar {i}').replace('{i}', formatImporte(tocado ? Math.abs(aNumero(importe)) : autoDe(f)))}
              </Button>
              {abonoDe(f) > 0 && (
                <Button size="xs" variant="secondary"
                  title={t('factura_entera_abono_ayuda', 'Se devolvió parte de la compra: la factura queda pagada y la diferencia resta del gasto, también en la renta.')}
                  onClick={() => conciliar({ origen: 'MANUAL', partes: [
                    { concepto: 'FACTURA', factura_id: f.id, importe: -Number(f.pendiente) },
                    { concepto: 'ABONO_GASTO', importe: abonoDe(f) },
                  ] })}>
                  {t('factura_entera_abono', 'Factura entera y {i} de abono').replace('{i}', formatImporte(abonoDe(f)))}
                </Button>
              )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('notas', 'Notas')}</span>
            <input className="input-base" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={255} />
          </label>
          {conEfecto(concepto, destino) && <EfectoGasto t={t} valor={efecto} onChange={setEfecto} />}
          <div>
            <Button size="sm" variant="primary" disabled={libre <= 0.004 || aAsignar <= 0.004 || (conContrato && !contratoId) || (destino === 'MENSUALIDAD' && !periodo)}
              onClick={() => conciliar({
                concepto, contrato_id: conContrato ? Number(contratoId) : null, periodo: destino === 'MENSUALIDAD' ? periodo : null, importe: -aAsignar, notas, origen: 'MANUAL',
                ...(conEfecto(concepto, destino) ? { efecto_beneficio: efecto.efecto, casilla_irpf: efecto.casilla || null } : {}),
              })}>
              {t('conciliar_importe', 'Conciliar {i}').replace('{i}', formatImporte(aAsignar))}
            </Button>
          </div>
        </>
      )}
    </fieldset>
  );
}

/**
 * Catálogo de conceptos (16/12/2026, petición del usuario): ver, renombrar (4 idiomas), activar/desactivar
 * y crear. Los del sistema (Renta, Fianza cobrada, Fianza devuelta, Factura…) no cambian de tipo ni de
 * destino: de ellos dependen la mensualidad y la fianza de los contratos.
 */
const IDIOMAS = [['es', 'Español'], ['en', 'English'], ['ca', 'Català'], ['fr', 'Français']];
function ConceptosModal({ t, idioma, conceptos, onClose, alCambiar, nuevoSentido = null }) {
  const [editando, setEditando] = useState(() => (nuevoSentido
    ? { sentido: nuevoSentido, destino: 'NADA', efecto_beneficio: 'BENEFICIO', casilla_irpf: '', sistema: 0, activo: 1, nombre_es: '', nombre_en: '', nombre_ca: '', nombre_fr: '' } : null));   // { id?, nombre_es…, sentido, destino }
  const [error, setError] = useState('');
  const guardar = async () => {
    setError('');
    try {
      const { programa, efecto_editable: editable, bc, ...cuerpo } = editando;   // eslint-disable-line no-unused-vars
      cuerpo.sistema = Boolean(cuerpo.sistema); cuerpo.activo = Boolean(cuerpo.activo);
      if (cuerpo.sentido !== 'GASTO' || (editando.id && !editable && editando.sistema)) { delete cuerpo.efecto_beneficio; delete cuerpo.casilla_irpf; }
      if (editando.id) await pedir(`/conciliaciones/conceptos/${editando.id}`, { method: 'PATCH', body: JSON.stringify(cuerpo) });
      else await pedir('/conciliaciones/conceptos', { method: 'POST', body: JSON.stringify(cuerpo) });
      setEditando(null);
      await alCambiar();
    } catch (e) { setError(e.message); }
  };
  const activar = async (k) => {
    setError('');
    try { await pedir(`/conciliaciones/conceptos/${k.id}`, { method: 'PATCH', body: JSON.stringify({ activo: !k.activo }) }); await alCambiar(); }
    catch (e) { setError(e.message); }
  };
  const destinos = { MENSUALIDAD: t('destino_mensualidad', 'Contrato y mes'), CONTRATO: t('destino_contrato', 'Contrato'), FACTURA: t('destino_factura', 'Factura'), NADA: t('destino_nada', 'Nada') };
  const grupo = (sentido) => alfabetico(conceptos.filter((k) => k.sentido === sentido), idioma);
  return (
    <Modal isOpen onClose={onClose} title={t('conceptos_titulo', 'Conceptos de conciliación')} size="lg">
      <div className="flex flex-col gap-3 text-on-surface1">
        <p className="select-text text-sm">{t('conceptos_ayuda', 'Al conciliar se elige uno de estos conceptos. Los del sistema no se pueden borrar ni cambiar de tipo; sí se pueden renombrar y desactivar.')}</p>
        {error && <p role="alert" className="select-text font-bold text-destructive-text">{error}</p>}
        {['INGRESO', 'GASTO'].map((sentido) => (
          <div key={sentido}>
            <h3 className="mb-1 select-text font-black">{sentido === 'INGRESO' ? t('tipo_ingreso', 'Ingreso') : t('tipo_gasto', 'Gasto')}</h3>
            <table className="text-sm">
              <thead className="bg-table-header text-left text-on-table-header">
                <tr>
                  <th className="p-1">{t('concepto', 'Qué es')}</th>
                  <th className="p-1">{t('se_enlaza', 'Se enlaza con')}</th>
                  <th className="p-1" title={t('col_bc_ayuda', 'Beneficio del año (SÍ/NO) / casilla de la renta (o «-»). «NO/-»: solo nota')}>{t('col_bc', 'B/Casilla')}</th>
                  <th className="p-1">{t('activo', 'Activo')}</th>
                  <th className="p-1" />
                </tr>
              </thead>
              <tbody>
                {grupo(sentido).map((k) => (
                  <tr key={k.id} className="border-b border-border">
                    <td className="select-text p-1">
                      {/* «(Sy)» en los del sistema (22/12/2026, petición del usuario); los creados a mano, sin marca. */}
                      {nombreConcepto(k, idioma)}
                      {k.sistema ? <span title={t('del_sistema', 'Del sistema')}> ({t('sistema_corto', 'Sy')})<span className="sr-only"> {t('del_sistema', 'Del sistema')}</span></span> : null}
                    </td>
                    <td className="select-text p-1">{destinos[k.destino]}</td>
                    <td className="select-text whitespace-nowrap p-1 font-bold">{k.bc === 'SÍ/*' ? t('bc_segun_factura', 'Según la factura') : k.bc}</td>
                    <td className="p-1"><input type="checkbox" checked={Boolean(k.activo)} onChange={() => activar(k)} aria-label={`${t('activo', 'Activo')}: ${nombreConcepto(k, idioma)}`} /></td>
                    <td className="p-1">
                      <Button size="xs" variant="secondary" isIconOnly aria-label={t('editar', 'Editar')} title={t('editar', 'Editar')}
                        onClick={() => setEditando({ id: k.id, sistema: k.sistema, programa: k.programa, efecto_editable: k.efecto_editable, bc: k.bc, activo: k.activo, sentido: k.sentido, destino: k.destino, efecto_beneficio: k.efecto_beneficio || 'BENEFICIO', casilla_irpf: k.casilla_irpf || '', nombre_es: k.nombre_es, nombre_en: k.nombre_en, nombre_ca: k.nombre_ca, nombre_fr: k.nombre_fr })}>
                        <Pencil size={12} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
        {!editando && (
          <div><Button variant="primary" size="sm" onClick={() => setEditando({ sentido: 'GASTO', destino: 'NADA', efecto_beneficio: 'BENEFICIO', casilla_irpf: '', sistema: 0, activo: 1, nombre_es: '', nombre_en: '', nombre_ca: '', nombre_fr: '' })}>{t('nuevo_concepto', 'Nuevo concepto')}</Button></div>
        )}
        {editando && (
          <fieldset className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-2">
            <legend className="select-text px-1 text-sm font-black">{editando.id ? t('editar', 'Editar') : t('nuevo_concepto', 'Nuevo concepto')}</legend>
            <div className="flex flex-wrap gap-2">
              {IDIOMAS.map(([cod, nombre]) => (
                <label key={cod} className="flex flex-col gap-1">
                  <span className="select-text text-xs font-bold">{nombre}</span>
                  <input className="input-base w-[28ch]" maxLength={80} value={editando[`nombre_${cod}`]} onChange={(e) => setEditando((x) => ({ ...x, [`nombre_${cod}`]: e.target.value }))} />
                </label>
              ))}
            </div>
            {/* Todo lo del concepto en el editor (23/12/2026, petición del usuario): marca «Sy», activo, tipo, enlace,
                beneficio y casilla IRPF. Lo que no se puede cambiar sale escrito, con el motivo. */}
            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
              <label className="flex items-center gap-2 text-sm font-bold" title={editando.programa ? t('sy_programa', 'Lo usa el programa: siempre es del sistema') : undefined}>
                <input type="checkbox" className="h-4 w-4" checked={Boolean(editando.sistema)} disabled={Boolean(editando.programa)}
                  onChange={(e) => setEditando((x) => ({ ...x, sistema: e.target.checked ? 1 : 0 }))} />
                <span className="select-text">{t('marca_sistema', 'Del sistema (Sy): no se puede borrar ni cambiar de tipo')}</span>
              </label>
              <label className="flex items-center gap-2 text-sm font-bold">
                <input type="checkbox" className="h-4 w-4" checked={Boolean(editando.activo)} onChange={(e) => setEditando((x) => ({ ...x, activo: e.target.checked ? 1 : 0 }))} />
                <span className="select-text">{t('activo', 'Activo')}</span>
              </label>
            </div>
            {editando.programa && <p className="select-text text-xs font-bold">{t('sy_programa', 'Lo usa el programa: siempre es del sistema')}</p>}
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              <label className="flex min-w-0 flex-col gap-1">
                <span className="select-text text-xs font-bold">{t('tipo', 'Tipo')}</span>
                {editando.sistema ? <span className="select-text py-1 font-bold">{editando.sentido === 'INGRESO' ? t('tipo_ingreso', 'Ingreso') : t('tipo_gasto', 'Gasto')}</span> : (
                  <select className="input-base w-auto max-w-full" value={editando.sentido} onChange={(e) => setEditando((x) => ({ ...x, sentido: e.target.value }))}>
                    <option value="INGRESO">{t('tipo_ingreso', 'Ingreso')}</option>
                    <option value="GASTO">{t('tipo_gasto', 'Gasto')}</option>
                  </select>
                )}
              </label>
              <label className="flex min-w-0 flex-col gap-1">
                <span className="select-text text-xs font-bold">{t('se_enlaza', 'Se enlaza con')}</span>
                {editando.sistema ? <span className="select-text py-1 font-bold">{destinos[editando.destino]}</span> : (
                  <select className="input-base w-auto max-w-full" value={editando.destino} onChange={(e) => setEditando((x) => ({ ...x, destino: e.target.value }))}>
                    {['NADA', 'CONTRATO', 'MENSUALIDAD'].map((d) => <option key={d} value={d}>{destinos[d]}</option>)}
                  </select>
                )}
              </label>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="select-text text-xs font-bold">{t('col_bc', 'B/Casilla')}</span>
                {editando.sentido === 'GASTO' && !DIVIDENDOS.includes(editando.codigo) && (!editando.id || editando.efecto_editable || !editando.sistema) ? (
                  <EfectoGasto t={t} valor={{ efecto: editando.efecto_beneficio || 'BENEFICIO', casilla: editando.casilla_irpf || '' }}
                    onChange={(v) => setEditando((x) => ({ ...x, efecto_beneficio: v.efecto, casilla_irpf: v.casilla }))} />
                ) : (
                  <span className="select-text py-1 font-bold">
                    {DIVIDENDOS.includes(editando.codigo) ? t('cuenta_dividendo', 'Reparto del beneficio: no es un gasto, no resta en el beneficio ni va a la renta') : (<>
                    {editando.bc === 'SÍ/*' ? t('bc_segun_factura', 'Según la factura') : (editando.bc || 'SÍ/-')}
                    {' · '}{t('bc_lo_calcula', 'lo calcula el programa')}</>)}
                  </span>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="primary" onClick={guardar}>{t('guardar', 'Guardar')}</Button>
              <Button size="sm" variant="secondary" onClick={() => setEditando(null)}>{t('cancelar', 'Cancelar')}</Button>
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
