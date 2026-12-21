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
import { RefreshCw, Sparkles, Check, X, Unlink, Pencil, ListChecks } from 'lucide-react';
import { Button, Spinner } from '../../components/UI';
import { Modal } from '../../components/UI/Modal';
import { useSearchParams } from 'react-router-dom';
import { apiFetch, authHeaders } from '../../services/api';
import bancosService from '../../services/bancosService';
import useEmpresaActiva from '../../hooks/useEmpresaActiva';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte, formatFechaCorta } from '../../utils/format';

const pedir = async (ruta, opciones = {}) => {
  const r = await apiFetch(ruta, { ...opciones, headers: { 'Content-Type': 'application/json', ...authHeaders(), ...opciones.headers } });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok || datos.success === false) throw Object.assign(new Error(datos.message || 'No se pudo completar la operación.'), { code: datos.code, datos: datos.datos });
  return datos;
};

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
const aNumero = (v) => {
  let x = String(v ?? '').replace(/[€\s\u00A0]/g, '');
  if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.');
  else if (!/^-?\d+\.\d{1,2}$/.test(x)) x = x.replace(/\./g, '');   // punto de miles, salvo que separe uno o dos decimales
  return x === '' ? NaN : Number(x);
};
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

export default function ConciliacionesPage() {
  const { t, language } = useTmTr('Conciliaciones');
  const idioma = ['es', 'en', 'ca', 'fr'].includes(language) ? language : 'es';
  const empresaActiva = useEmpresaActiva();
  // Catálogo de conceptos (16/12/2026): Renta, Fianza cobrada, Factura, Fianza devuelta, Traspaso…
  const [conceptos, setConceptos] = useState([]);
  const [verConceptos, setVerConceptos] = useState(false);
  const cargarConceptos = useCallback(() => pedir('/conciliaciones/conceptos').then((r) => setConceptos(r.conceptos || [])).catch(() => setConceptos([])), []);
  useEffect(() => { cargarConceptos(); }, [cargarConceptos]);
  const nombreDe = useMemo(() => nombrador(conceptos, idioma), [conceptos, idioma]);
  const [cuentas, setCuentas] = useState([]);
  // Por defecto «Todos»: en la vista normal se ven los conciliados con su color (13/12/2026).
  // Desde el IRPF (16/12/2026) llegan en la dirección la cuenta, unas fechas y el tipo: ?cuenta=13&desde=…&hasta=…&tipo=ingreso.
  const [params] = useSearchParams();
  const [filtro, setFiltro] = useState(() => {
    const desde = FECHA.test(params.get('desde') || '') ? params.get('desde') : '';
    const hasta = FECHA.test(params.get('hasta') || '') ? params.get('hasta') : '';
    return {
      cuenta: /^\d+$/.test(params.get('cuenta') || '') ? params.get('cuenta') : '',
      ejercicio: desde ? desde.slice(0, 4) : String(anyoActual), estado: '', desde, hasta,
    };
  });
  const [hayConciliadas, setHayConciliadas] = useState(false); // ya se ha conciliado algo en esta tanda
  const [ejercicios, setEjercicios] = useState([anyoActual]);
  const [movimientos, setMovimientos] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [elegido, setElegido] = useState(null);
  const [propuestas, setPropuestas] = useState(null); // { porMovimiento: Map, seguras }
  const [proponiendo, setProponiendo] = useState(false);
  const [aviso, setAviso] = useState('');
  const [encima, setEncima] = useState(null);     // fila con el cursor encima
  const [versionPanel, setVersionPanel] = useState(0);
  const lista = useRef(null);
  // Filtro de texto sobre la lista (15/12/2026, petición del usuario): concepto, importe o fecha.
  const [texto, setTexto] = useState('');
  // Tipo (15/12/2026, petición del usuario): ingresos (suman saldo, importe > 0) o gastos (restan, < 0).
  const [tipo, setTipo] = useState(() => (['ingreso', 'gasto'].includes(params.get('tipo')) ? params.get('tipo') : ''));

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
    Object.entries(conFechas(filtro)).forEach(([k, v]) => { if (v) p.set(k, v); });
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
    const delTipo = tipo === 'ingreso' ? movimientos.filter((m) => Number(m.importe) > 0)
      : tipo === 'gasto' ? movimientos.filter((m) => Number(m.importe) < 0) : movimientos;
    if (!trozos.length) return delTipo;
    // Cada palabra tiene que aparecer en el concepto, el importe (como se ve o sin puntos) o la fecha.
    return delTipo.filter((m) => {
      const imp = formatImporte(m.importe);
      const donde = sinAcentos(`${m.concepto_bancario} ${imp} ${imp.replace(/\./g, '')} ${String(m.importe)} ${formatFechaCorta(m.fecha)}`);
      return trozos.every((x) => donde.includes(x));
    });
  }, [movimientos, texto, tipo]);
  const [conPropuesta, resto] = useMemo(() => {
    if (!propuestas) return [[], visibles];
    const arriba = []; const abajo = [];
    for (const m of visibles) (propuestas.porMovimiento.has(m.id) ? arriba : abajo).push(m);
    return [arriba, abajo];
  }, [visibles, propuestas]);
  const ordenados = useMemo(() => [...conPropuesta, ...resto], [conPropuesta, resto]);

  // ↑ ↓ para pasar de un movimiento a otro (fuera de los campos de texto).
  useEffect(() => {
    const tecla = (e) => {
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      const etiqueta = e.target?.tagName;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(etiqueta)) return;
      if (!ordenados.length) return;
      e.preventDefault();
      const i = ordenados.findIndex((m) => m.id === elegido);
      const j = e.key === 'ArrowDown' ? Math.min(ordenados.length - 1, i + 1) : Math.max(0, i - 1);
      setElegido(ordenados[j < 0 ? 0 : j].id);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ordenados, elegido]);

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

  // Cadena rota de la fila (16/12/2026, petición del usuario): quita la conciliación del movimiento.
  const desconciliar = async (m) => {
    setError('');
    try {
      const r = await pedir(`/conciliaciones/movimientos/${m.id}`, { method: 'DELETE' });
      alCambiar(m.id, r.conciliado);
      setVersionPanel((v) => v + 1);
    } catch (e) { setError(e.message); }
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
  const empezarArrastre = (e) => {
    e.preventDefault();
    const caja = doble.current?.getBoundingClientRect();
    if (!caja) return;
    const mover = (ev) => guardarAncho(((ev.clientX - caja.left) / caja.width) * 100);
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
      </div>
      {pregunta && <PreguntaCobroMenor t={t} datos={pregunta.datos} responder={pregunta.responder} />}
      {verConceptos && <ConceptosModal t={t} idioma={idioma} conceptos={conceptos} onClose={() => setVerConceptos(false)} alCambiar={cargarConceptos} />}
      {error && <p role="alert" className="select-text font-bold text-destructive-text">{error}</p>}
      {aviso && <p role="status" className="select-text font-bold text-on-surface1">{aviso}</p>}

      {/* Pantalla doble: panel a la izquierda, lista a la derecha, separados por una línea que se arrastra
          (16/12/2026, petición del usuario; el ancho se recuerda). En el móvil, uno encima del otro. */}
      <div ref={doble} className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row lg:gap-0" style={{ '--ancho-panel': `${anchoPanel}%` }}>
        <aside className="min-h-0 overflow-auto rounded-xl border border-border bg-surface1 p-3 lg:w-[var(--ancho-panel)] lg:shrink-0" aria-label={t('titulo', 'Conciliaciones')}>
          <Panel id={elegido} version={versionPanel} t={t} alCambiar={alCambiar} conceptos={conceptos} idioma={idioma} nombreDe={nombreDe} guardarConciliacion={guardarConciliacion} />
        </aside>
        <div role="separator" aria-orientation="vertical" tabIndex={0}
          aria-label={t('divisor', 'Arrastra para cambiar el ancho del panel')} title={t('divisor', 'Arrastra para cambiar el ancho del panel')}
          aria-valuenow={Math.round(anchoPanel)} aria-valuemin={ANCHO_MIN} aria-valuemax={ANCHO_MAX}
          onPointerDown={empezarArrastre}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') guardarAncho(anchoPanel - 2); if (e.key === 'ArrowRight') guardarAncho(anchoPanel + 2); }}
          className="group hidden w-3 shrink-0 cursor-col-resize touch-none items-stretch justify-center outline-none lg:flex">
          <span className="my-2 w-1 rounded-full bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-primary" />
        </div>

        <section className="min-h-0 overflow-auto rounded-xl border border-border bg-surface1" ref={lista}>
          <p className="select-text p-2 text-sm text-on-surface1">
            {t('total_movimientos', '{n} movimientos · {p} sin conciliar').replace('{n}', movimientos.length).replace('{p}', pendientes)}
            {(texto.trim() || tipo) && <>{' · '}{texto.trim()
              ? t('filtrados', '{n} con «{q}»').replace('{n}', visibles.length).replace('{q}', texto.trim())
              : t('filtrados_tipo', '{n} mostrados').replace('{n}', visibles.length)}</>}
            {' · '}{t('ayuda_teclado', 'Con ↑ ↓ pasas al movimiento anterior o siguiente.')}
          </p>
          {cargando ? <div className="p-6"><Spinner /></div> : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-table-header text-left text-on-table-header">
                <tr>
                  <th className="w-4 p-0" aria-hidden="true" />
                  <th className="p-2">{t('col_fecha', 'Fecha')}</th>
                  <th className="p-2">{t('col_concepto', 'Concepto')}</th>
                  <th className="p-2 text-right">{t('col_importe', 'Importe')}</th>
                  <th className="p-2">{t('col_estado', 'Estado')}</th>
                  {propuestas && <th className="p-2">{t('col_propuesta', 'Propuesta')}</th>}
                </tr>
              </thead>
              <tbody>
                {propuestas && (
                  <tr className="bg-table-header text-on-table-header">
                    <th colSpan={6} className="select-text p-2 text-left">{t('grupo_propuestos', 'Con propuesta ({n})').replace('{n}', conPropuesta.length)}</th>
                  </tr>
                )}
                {conPropuesta.map((m) => (
                  <Fila key={m.id} m={m} t={t} nombreDe={nombreDe} propuesta={propuestas.porMovimiento.get(m.id)} elegida={m.id === elegido}
                    abierta={m.id === elegido || m.id === encima} verCuenta={!filtro.cuenta}
                    onElegir={() => setElegido(m.id)} onEncima={setEncima} onConciliar={conciliarPropuesta} onDesconciliar={desconciliar} />
                ))}
                {propuestas && (
                  <tr className="bg-table-header text-on-table-header">
                    <th colSpan={6} className="select-text p-2 text-left">{t('grupo_resto', 'Sin propuesta ({n})').replace('{n}', resto.length)}</th>
                  </tr>
                )}
                {resto.map((m) => (
                  <Fila key={m.id} m={m} t={t} nombreDe={nombreDe} elegida={m.id === elegido} verCuenta={!filtro.cuenta} conColumna={Boolean(propuestas)}
                    onElegir={() => setElegido(m.id)} onEncima={setEncima} onDesconciliar={desconciliar} />
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

/** «Cobro menor: Sí / No» (20/12/2026, petición del usuario): el pago no llega a la renta del mes. */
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
  // Devolución de renta (16/12/2026): gasto con contrato y mes.
  return p.tipo === 'INGRESO' || p.contrato_id
    ? `${p.contrato_codigo} · ${nombreMes(p.periodo)} · ${nombreDe(p.concepto || 'RENTA')}${quien}`
    : `${p.emisor_nombre}${p.numero_factura ? ` · ${p.numero_factura}` : ''} · ${formatFechaCorta(p.fecha_factura)}`;
}

/**
 * Una fila de la lista. Con propuesta, la última columna la enseña: resumida, y entera con el botón
 * «Conciliar» al pasar el cursor por encima o al elegir la fila (petición del usuario, 13/12/2026).
 */
function Fila({ m, t, nombreDe, propuesta, elegida, abierta, verCuenta, conColumna, onElegir, onEncima, onConciliar, onDesconciliar }) {
  const [trabajando, setTrabajando] = useState(false);
  const p = propuesta;
  const etiqueta = Number(m.importe) > 0 ? t('desconciliar_ingreso', 'Ingreso conciliado: pulsa para desconciliar') : t('desconciliar_gasto', 'Gasto conciliado: pulsa para desconciliar');
  return (
    <tr data-mov={m.id} className={claseFila(m, elegida)} onClick={onElegir} aria-selected={elegida}
      onMouseEnter={() => onEncima(m.id)} onMouseLeave={() => onEncima(null)}>
      {/* Cadena rota delante (16/12/2026, petición del usuario; antes un punto de color), del mismo
          color que el texto de la fila (20/12/2026). Al pulsarla se quita la conciliación del movimiento. */}
      <td className="w-6 py-1 pl-1 pr-0 align-top">
        {m.conciliado !== 'NO' && (
          <button type="button" aria-label={etiqueta} title={etiqueta} disabled={trabajando}
            onClick={async (e) => { e.stopPropagation(); setTrabajando(true); try { await onDesconciliar?.(m); } finally { setTrabajando(false); } }}
            className="rounded p-0.5 hover:bg-surface-hover hover:text-on-surface-hover">
            <Unlink size={16} strokeWidth={2.5} />
          </button>
        )}
      </td>
      <td className="select-text whitespace-nowrap p-2 align-top">{formatFechaCorta(m.fecha)}</td>
      <td className="select-text p-2 align-top">
        {m.concepto_bancario}
        {verCuenta && <span className="block text-xs opacity-80">{m.cuenta_alias}</span>}
      </td>
      <td className="select-text whitespace-nowrap p-2 text-right align-top font-mono">{formatImporte(m.importe)}</td>
      {/* Conciliado en parte (17/12/2026, petición del usuario): las partes no suman el importe; casi siempre es un error. */}
      <td className="select-text whitespace-nowrap p-2 align-top"
        title={m.conciliado === 'PARCIAL' ? t('aviso_partes_corto', 'Las partes conciliadas no suman el importe del movimiento') : undefined}>
        {m.conciliado === 'PARCIAL' && <span className="font-black" aria-hidden="true">⚠ </span>}
        {t(`estado_${m.conciliado}`, m.conciliado)}
      </td>
      {p && (
        <td className="select-text p-2 align-top">
          {p.hecha ? (
            <span className="font-bold">✓ {textoPropuesta(p.mejor, t, nombreDe)}</span>
          ) : !abierta ? (
            <span className="whitespace-nowrap"><Semaforo puntos={p.mejor.puntos} t={t} /> {p.segura ? '★ ' : ''}{p.mejor.contrato_codigo || p.mejor.emisor_nombre}</span>
          ) : (
            <div className="flex flex-col gap-1">
              <span className="font-bold">{p.segura ? '★ ' : ''}{textoPropuesta(p.mejor, t, nombreDe)}</span>
              <span>
                <span className="font-mono">{formatImporte(p.mejor.importe)}</span>
                {' '}<Semaforo puntos={p.mejor.puntos} t={t} /> {p.mejor.motivos.join(', ')}
              </span>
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

/** El panel de la izquierda: el movimiento, lo ya conciliado, las propuestas y la elección a mano. */
function Panel({ id, version, t, alCambiar, conceptos, idioma, nombreDe, guardarConciliacion }) {
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [quitando, setQuitando] = useState(null);
  const [editando, setEditando] = useState(null);   // { id, texto }

  const cargar = useCallback(async () => {
    if (!id) { setDatos(null); return; }
    setCargando(true); setError('');
    try { setDatos(await pedir(`/conciliaciones/movimientos/${id}`)); }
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
      await cargar();
    } catch (e) { setError(e.message); }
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
      setQuitando(null);
      await cargar();
    } catch (e) { setError(e.message); }
  };

  return (
    <div className="flex flex-col gap-4 text-on-surface1">
      {/* El error, arriba y sin quitar el panel (20/12/2026): antes lo tapaba todo y había que volver a elegir el movimiento. */}
      {avisoError}
      {/* El movimiento */}
      <div className="select-text">
        <p className="text-xs font-bold uppercase">{ingreso ? t('ingreso', 'Ingreso') : t('gasto', 'Gasto')} · {m.cuenta_alias} · {formatFechaCorta(m.fecha)}</p>
        <p className="font-bold">{m.concepto_bancario}</p>
        <p className="font-mono text-lg font-black">{formatImporte(m.importe)}</p>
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
                          {t('fecha_factura', 'Fecha')} <span className="font-mono">{formatFechaCorta(c.fecha_factura)}</span>
                          {' · '}{t('total_factura', 'Total')} <span className="font-mono">{formatImporte(c.factura_total)}</span>
                          {' · '}{t('pagado_factura', 'Pagado')} <span className="font-mono">{formatImporte(c.factura_pagado)}</span>
                          {Number(c.factura_total) - Number(c.factura_pagado) > 0.004 && (
                            <>{' · '}{t('pendiente_factura', 'Pendiente')} <span className="font-mono">{formatImporte(Number(c.factura_total) - Number(c.factura_pagado))}</span></>
                          )}
                        </p>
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
                        {c.notas && <p>{c.notas}</p>}
                      </>
                    ) : (
                      <>
                        <p className="font-black">{nombreConcepto(c, idioma)}</p>
                        {c.concepto_codigo === RESERVA_PERDIDA && (
                          <div className="my-1 rounded-md border border-border bg-surface1 p-2 text-on-surface1">
                            <SiNo t={t} titulo={t('suma_ingresos', 'Sumar a ingresos de alquiler')} valor={c.suma_ingresos} onChange={(v) => cambiarSumaIngresos(c.id, v)} />
                            <p className="mt-1">{c.suma_ingresos ? t('suma_si', 'Suma en los ingresos del piso (casilla 0102) en el año del cobro.') : t('suma_no', 'No cuenta en la declaración.')}</p>
                          </div>
                        )}
                        {c.notas && <p>{c.notas}</p>}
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
                          <button type="button" className="ml-1 rounded p-0.5 align-middle hover:bg-surface-hover" aria-label={t('cambiar_importe', 'Cambiar el importe')} title={t('cambiar_importe', 'Cambiar el importe')}
                            onClick={() => setEditando({ id: c.id, texto: importeParaEditar(c.importe) })}><Pencil size={13} /></button>
                        </>
                      )}
                    </p>
                  </div>
                  <Button size="xs" variant="secondary" onClick={() => setQuitando(c.id)}>{t('quitar', 'Quitar')}</Button>
                </div>
                {quitando === c.id && (
                  <div className="mt-2 rounded-md border border-destructive-border bg-surface1 p-2 text-on-surface1">
                    <p className="select-text text-sm font-bold text-destructive-text">{t('quitar_confirmar_una', '¿Quitar esta del movimiento?')}</p>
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
              <li key={`${p.contrato_id || p.factura_id}-${p.periodo || ''}-${p.entrada ? 'E' : ''}`} className="rounded-lg border border-border p-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="select-text text-sm">
                    <p className="font-bold">
                      {i === 0 && datos.segura ? '★ ' : ''}
                      {textoPropuesta(p, t, nombreDe)}
                    </p>
                    <p>
                      <span className="font-mono">{formatImporte(p.importe)}</span>
                      {' '}<Semaforo puntos={p.puntos} t={t} /> {p.motivos.join(', ')}
                    </p>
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
        ? <AManoIngreso m={m} t={t} conciliar={conciliar} conceptos={conceptos} idioma={idioma} />
        : <AManoGasto m={m} t={t} conciliar={conciliar} conceptos={conceptos} idioma={idioma} />)}
    </div>
  );
}

/**
 * Selector de concepto (16/12/2026): los activos del sentido del movimiento, en el idioma de la web.
 */
function SelectConcepto({ t, conceptos, idioma, sentido, value, onChange }) {
  const lista = conceptos.filter((k) => k.sentido === sentido && k.activo);
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="select-text text-xs font-bold">{t('concepto', 'Qué es')}</span>
      <select className="input-base w-auto max-w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        {lista.map((k) => <option key={k.id} value={k.codigo}>{nombreConcepto(k, idioma)}</option>)}
      </select>
    </label>
  );
}

const RESERVA_PERDIDA = 'RESERVA_NO_CONFIRMADA';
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

function AManoIngreso({ m, t, conciliar, conceptos, idioma }) {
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
  const contrato = contratos.find((c) => String(c.id) === String(sel.contrato_id));
  // Reserva no confirmada (20/12/2026, petición del usuario): sin contrato; se dice si suma en los ingresos de alquiler.
  const esReserva = sel.concepto === RESERVA_PERDIDA;
  // Al cambiar de contrato, su mes que mejor encaja (15/12/2026). Fianza cobrada: su importe (16/12/2026).
  const ponerImporteFianza = (c, concepto) => {
    if (concepto === 'FIANZA_COBRADA' && c?.fianza_importe > 0) {
      return String(Math.min(Number(m.libre), Number(c.fianza_importe))).replace('.', ',');
    }
    return null;
  };
  const cambiar = (e) => {
    const { name, value } = e.target;
    if (name === 'contrato_id') {
      const c = contratos.find((x) => String(x.id) === String(value));
      setSel((s) => ({ ...s, contrato_id: value, periodo: c?.mejor_periodo || '', importe: ponerImporteFianza(c, s.concepto) ?? s.importe }));
    } else setSel((s) => ({ ...s, [name]: value }));
  };
  const cambiarConcepto = (codigo) => setSel((s) => ({ ...s, concepto: codigo, importe: ponerImporteFianza(contrato, codigo) ?? String(m.libre).replace('.', ',') }));
  const enviar = () => conciliar({
    concepto: sel.concepto, contrato_id: conContrato ? Number(sel.contrato_id) || null : null,
    periodo: destino === 'MENSUALIDAD' ? sel.periodo || null : null,
    importe: aNumero(sel.importe), notas: sel.notas, origen: 'MANUAL',
    ...(esReserva ? { suma_ingresos: sel.suma } : {}),
  });
  const falta = Math.abs(Number(m.libre)) <= 0.004 || (esReserva && sel.suma === null) || (conContrato && !sel.contrato_id) || (destino === 'MENSUALIDAD' && !sel.periodo);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-2">
      <legend className="select-text px-1 text-sm font-black">{t('a_mano', 'Elegir a mano')}</legend>
      <SelectConcepto t={t} conceptos={conceptos} idioma={idioma} sentido="INGRESO" value={sel.concepto} onChange={cambiarConcepto} />
      {conContrato && (
        <label className="flex min-w-0 flex-col gap-1">
          <span className="select-text text-xs font-bold">{t('contrato', 'Contrato')}</span>
          <select className="input-base w-auto max-w-full" name="contrato_id" value={sel.contrato_id} onChange={cambiar}>
            <option value="">—</option>
            {contratos.map((c) => <option key={c.id} value={c.id}>{c.puntos >= 30 ? '★ ' : ''}{c.codigo}{c.inquilinos.length ? ` · ${c.inquilinos.join(', ')}` : ''}{c.motivos?.length && c.puntos >= 30 ? ` — ${c.motivos.join(', ')}` : ''}</option>)}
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
      <label className="flex min-w-0 flex-col gap-1">
        <span className="select-text text-xs font-bold">{t('notas', 'Notas')}</span>
        <input className="input-base" name="notas" value={sel.notas} onChange={cambiar} maxLength={255} />
      </label>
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

function AManoGasto({ m, t, conciliar, conceptos, idioma }) {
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
  const k = conceptos.find((x) => x.codigo === concepto);
  const destino = k?.destino || 'FACTURA';
  const conContrato = destino === 'MENSUALIDAD' || destino === 'CONTRATO';
  useEffect(() => {
    if (q.trim().length < 2 || destino !== 'FACTURA') { setFacturas([]); return undefined; }
    const reloj = setTimeout(() => {
      pedir(`/conciliaciones/facturas?q=${encodeURIComponent(q.trim())}`).then((r) => setFacturas(r.facturas || [])).catch(() => setFacturas([]));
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
      <SelectConcepto t={t} conceptos={conceptos} idioma={idioma} sentido="GASTO" value={concepto} onChange={setConcepto} />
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
      {destino === 'FACTURA' ? (
        <ul className="flex flex-col gap-1">
          {facturas.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2 rounded-md border border-border p-2 text-sm">
              <span className="select-text">
                {f.emisor_nombre}{f.numero_factura ? ` · ${f.numero_factura}` : ''} · {formatFechaCorta(f.fecha)} · {' '}
                {t('pagado', 'pagado {c} de {t}').replace('{c}', formatImporte(f.pagado)).replace('{t}', formatImporte(f.total))}
                {' · '}{t('pendiente_factura', 'Pendiente')} <span className="font-mono">{formatImporte(f.pendiente)}</span>
              </span>
              <Button size="xs" variant="primary" disabled={libre <= 0.004}
                onClick={() => conciliar({ concepto: 'FACTURA', factura_id: f.id, importe: -Math.abs(tocado ? aNumero(importe) : autoDe(f)), origen: 'MANUAL' })}>
                {t('conciliar_importe', 'Conciliar {i}').replace('{i}', formatImporte(tocado ? Math.abs(aNumero(importe)) : autoDe(f)))}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <label className="flex min-w-0 flex-col gap-1">
            <span className="select-text text-xs font-bold">{t('notas', 'Notas')}</span>
            <input className="input-base" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={255} />
          </label>
          <div>
            <Button size="sm" variant="primary" disabled={libre <= 0.004 || aAsignar <= 0.004 || (conContrato && !contratoId) || (destino === 'MENSUALIDAD' && !periodo)}
              onClick={() => conciliar({ concepto, contrato_id: conContrato ? Number(contratoId) : null, periodo: destino === 'MENSUALIDAD' ? periodo : null, importe: -aAsignar, notas, origen: 'MANUAL' })}>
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
function ConceptosModal({ t, idioma, conceptos, onClose, alCambiar }) {
  const [editando, setEditando] = useState(null);   // { id?, nombre_es…, sentido, destino }
  const [error, setError] = useState('');
  const guardar = async () => {
    setError('');
    try {
      const cuerpo = { ...editando };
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
  const destinos = { MENSUALIDAD: t('destino_mensualidad', 'Contrato y mes'), CONTRATO: t('destino_contrato', 'Contrato'), FACTURA: t('destino_factura', 'Factura'), NADA: t('destino_nada', 'Solo notas') };
  const grupo = (sentido) => conceptos.filter((k) => k.sentido === sentido);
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
                  <th className="p-1">{t('activo', 'Activo')}</th>
                  <th className="p-1" />
                </tr>
              </thead>
              <tbody>
                {grupo(sentido).map((k) => (
                  <tr key={k.id} className="border-b border-border">
                    <td className="select-text p-1">{nombreConcepto(k, idioma)}{k.sistema ? '' : ` · ${t('propio', 'propio')}`}</td>
                    <td className="select-text p-1">{destinos[k.destino]}</td>
                    <td className="p-1"><input type="checkbox" checked={Boolean(k.activo)} onChange={() => activar(k)} aria-label={`${t('activo', 'Activo')}: ${nombreConcepto(k, idioma)}`} /></td>
                    <td className="p-1">
                      <Button size="xs" variant="secondary" isIconOnly aria-label={t('editar', 'Editar')} title={t('editar', 'Editar')}
                        onClick={() => setEditando({ id: k.id, sistema: k.sistema, sentido: k.sentido, destino: k.destino, nombre_es: k.nombre_es, nombre_en: k.nombre_en, nombre_ca: k.nombre_ca, nombre_fr: k.nombre_fr })}>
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
          <div><Button variant="primary" size="sm" onClick={() => setEditando({ sentido: 'INGRESO', destino: 'NADA', nombre_es: '', nombre_en: '', nombre_ca: '', nombre_fr: '' })}>{t('nuevo_concepto', 'Nuevo concepto')}</Button></div>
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
            {!editando.sistema && (
              <div className="flex flex-wrap gap-2">
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="select-text text-xs font-bold">{t('tipo', 'Tipo')}</span>
                  <select className="input-base w-auto max-w-full" value={editando.sentido} onChange={(e) => setEditando((x) => ({ ...x, sentido: e.target.value }))}>
                    <option value="INGRESO">{t('tipo_ingreso', 'Ingreso')}</option>
                    <option value="GASTO">{t('tipo_gasto', 'Gasto')}</option>
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="select-text text-xs font-bold">{t('se_enlaza', 'Se enlaza con')}</span>
                  <select className="input-base w-auto max-w-full" value={editando.destino} onChange={(e) => setEditando((x) => ({ ...x, destino: e.target.value }))}>
                    {['NADA', 'CONTRATO', 'MENSUALIDAD'].map((d) => <option key={d} value={d}>{destinos[d]}</option>)}
                  </select>
                </label>
              </div>
            )}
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
