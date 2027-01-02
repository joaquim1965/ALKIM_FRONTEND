/**
 * Contabilidad ▸ Beneficio anual (22/12/2026, petición del usuario).
 *
 * La cuenta de resultados de un piso (o de todos) en un año con lo conciliado con el banco: ingresos, gastos
 * deducibles, gastos no deducibles y beneficio, con cada línea desplegable hasta el cobro o la factura (PDF y
 * conciliación). Siempre por año fiscal (22/12/2026, petición del usuario). Columnas: importe, % VAR (variación respecto al año anterior, 28/12/2026; antes % de los ingresos), el año anterior y la variación. Debajo: lo que no es gasto ni
 * ingreso (capital del préstamo, fianzas, inversiones…), el resumen con el capital amortizado, la comparación con el
 * rendimiento del IRPF y lo que falta por conciliar. Cálculo: BACKEND services/beneficioAnual.js.
 * Textos: s_dictionary, contexto «Beneficio» (migración 2026.12.22c).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TrendingUp, ChevronRight, ChevronDown, FileText, Link2, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Spinner } from '../../components/UI';
import { CabeceraPagina, Panel, Campo, AvisoError, Ayuda, TablaTema, claseFila, BotonFila, Rotulo } from '../../components/UI/TemaPagina';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte, formatFechaCorta, formatPorcentaje, formatSaldo } from '../../utils/format';
import { ventanaTrasError } from '../../utils/avisoVentana';

const pedir = async (ruta, opciones = {}) => {
  const r = await apiFetch(ruta, { ...opciones, headers: { 'Content-Type': 'application/json', ...authHeaders() } });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok || datos.success === false) throw Object.assign(new Error(datos.message || 'No se pudo completar la operación.'), { code: datos.code });
  return datos;
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (periodo) => (periodo ? `${MESES[Number(periodo.slice(5, 7)) - 1]} ${periodo.slice(0, 4)}` : '');
const anyoActual = new Date().getFullYear();
const ORDEN = ['ingresos', 'deducibles', 'no_deducibles', 'generales'];   // «generales» en su fila (24/12/2026)

/** Celda de importe: siempre a la derecha, con fuente de números. Vacía si no hay importe. */
// entero (28/12/2026, petición del usuario): totales por año y variación sin decimales, redondeados («13.151€»).
const Importe = ({ valor, negrita = false, entero = false }) => (
  <td className={`whitespace-nowrap px-2 py-1.5 text-right font-mono ${negrita ? 'font-black' : ''}`}>
    {valor == null ? '' : entero ? formatSaldo(Math.round(Number(valor)) || 0) : formatImporte(valor)}
  </td>
);

// % VAR (28/12/2026, petición del usuario): cuánto ha cambiado la fila respecto al año anterior, por su tamaño
// (gastos subiendo = +). Sin año anterior (0), nada. Con signo + delante si sube.
const PCT_DIVIDENDO = { MR: { DIVIDENDO_DANI: 6, DIVIDENDO_SOCIOS: 94 } };
const UN_DECIMAL = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: 'always' });
const pctVar = (actual, anterior) => {
  const a = Math.abs(Number(anterior) || 0);
  if (a < 0.005 || actual == null) return '';
  const v = Math.round(((Math.abs(Number(actual)) - a) / a) * 1000) / 10;
  // Siempre un decimal (28/12/2026, petición del usuario): «+12,0 %», no «+12 %».
  return `${v > 0 ? '+' : ''}${UN_DECIMAL.format(v)} %`;
};
const pct = (valor, base) => (base > 0 && valor != null ? formatPorcentaje(Math.round((Math.abs(valor) / base) * 1000) / 10) : '');

/**
 * Indicadores (KPIs) del año (24/12/2026, petición del usuario): cada uno con su término internacional entre paréntesis
 * y una «i» que, al pulsarla, explica qué es y cómo se calcula (texto de verdad, seleccionable).
 */
const KPIS = [
  ['ingresos', 'Ingresos del alquiler', 'Revenue', 'e', 'Lo cobrado por rentas y lo demás que se ingresa del piso en el año (conciliado con el banco).'],
  ['opex', 'Gastos de explotación', 'OPEX', 'e', 'Los gastos para tener el piso alquilado: IBI, comunidad, seguro, reparaciones, suministros, comisiones… Sin intereses del préstamo, sin gastos generales y sin mejoras ni muebles.'],
  ['noi', 'Resultado neto de explotación', 'NOI', 'e', 'Ingresos − gastos de explotación. Lo que rinde el piso por sí mismo, sin cómo se ha financiado. Es la base para valorar un inmueble (valor = NOI ÷ tasa de capitalización).'],
  ['generales', 'Gastos generales (parte del piso)', 'G&A', 'e', 'La parte de los gastos de la entidad (gestoría, dominio, servidor, IA…) que se reparte entre los pisos.'],
  ['ebitda', 'Resultado bruto de explotación', 'EBITDA', 'e', 'NOI − gastos generales. Resultado antes de intereses, impuestos y amortizaciones.'],
  ['amortizacion', 'Amortización (la de la renta)', 'D&A', 'e', 'La amortización fiscal del año: el 3 % del valor de la construcción, y las de mejoras y muebles (casillas 0117, 0131 y 0146 de la renta).'],
  ['ebit', 'Resultado de explotación', 'EBIT', 'e', 'EBITDA − amortización. Resultado antes de intereses e impuestos.'],
  ['intereses', 'Intereses del préstamo', 'Interest', 'e', 'Lo pagado en intereses de las cuotas del año (según el cuadro de amortización).'],
  ['ebt', 'Resultado antes de impuestos', 'EBT', 'e', 'EBIT − intereses. Se parece al rendimiento neto de la renta, antes de la reducción por vivienda.'],
  ['capex', 'Mejoras y muebles', 'CAPEX', 'e', 'Inversión del año en mejoras, ampliaciones, muebles y electrodomésticos. En la renta no son gasto del año: se amortizan.'],
  ['beneficio', 'Beneficio de caja (esta pantalla)', 'Cash profit', 'e', 'EBITDA − intereses − mejoras y muebles. Lo que dice «Beneficio» arriba: cobrado menos pagado, sin amortizaciones.'],
  ['capital', 'Capital del préstamo devuelto', 'Principal repayment', 'e', 'La parte de las cuotas que devuelve el préstamo. No es gasto, pero sale del banco.'],
  ['fcf', 'Flujo de caja libre', 'FCF', 'e', 'Beneficio de caja − capital devuelto. Lo que de verdad queda al propietario en el año después de pagarlo todo.'],
  ['margen_noi', 'Margen de explotación', 'NOI margin', '%', 'NOI ÷ ingresos. Qué parte de lo que se cobra queda tras los gastos del piso.'],
  ['dscr', 'Cobertura de la deuda', 'DSCR', 'x', 'NOI ÷ (intereses + capital). Cuántas veces cubre el piso las cuotas del préstamo; por debajo de 1, el piso no se paga solo.'],
  ['rent_bruta', 'Rentabilidad bruta', 'Gross yield', '%', 'Ingresos ÷ precio de compra.'],
  ['rent_neta', 'Rentabilidad neta', 'Net yield / Cap rate', '%', 'NOI ÷ precio de compra. Comparable con el «cap rate» del mercado.'],
  ['ltv', 'Deuda sobre el precio de compra', 'LTV', '%', 'Capital pendiente del préstamo a 31/12 ÷ precio de compra. Sobre el valor de mercado sería más bajo.'],
];
// Indicadores que dependen de lo conciliado (ingresos, gastos e intereses): llevan ⚠ si el año tiene cargos sin conciliar.
const KPIS_CONCILIADOS = new Set(['ingresos', 'opex', 'noi', 'ebitda', 'ebit', 'intereses', 'ebt', 'beneficio', 'fcf', 'margen_noi', 'dscr', 'rent_bruta', 'rent_neta']);
function Indicadores({ t, k, anio }) {
  const [abierta, setAbierta] = useState(null);
  // ⚠ detrás del importe (26/12/2026, petición del usuario), con el motivo en el globo (y leído en voz alta).
  const aviso = (kx, clave) => {
    if (!kx?.sin_conciliar || !KPIS_CONCILIADOS.has(clave)) return null;
    const faltan = t('kpi_faltan', 'faltan {n} de {m} cargos por conciliar').replace('{n}', kx.sin_conciliar).replace('{m}', kx.cargos);
    const texto = kx.fuente === 'renta'
      ? `${t('no_conciliado', 'No conciliado')}: ${faltan}. ${t('kpi_de_la_renta', 'Importe de la declaración de la Renta (suma de los titulares).')}`
      : `${t('no_conciliado', 'No conciliado')}: ${faltan}.`;
    return <span className="ml-1 cursor-help font-sans" role="img" aria-label={texto} title={texto}>⚠</span>;
  };
  // Importes redondeados a la unidad y «% VAR» con un decimal, como en la pestaña Beneficio (28/12/2026, petición del usuario).
  const valor = (v, tipo) => (v == null ? '—' : tipo === '%' ? formatPorcentaje(v) : tipo === 'x' ? `${String(v).replace('.', ',')} x` : formatSaldo(Math.round(Number(v)) || 0));
  return (
    <section className="space-y-2">
      <Rotulo>{t('kpis', 'Indicadores (KPIs)')}</Rotulo>
      <TablaTema ajustada compacta columnas={[{ texto: '' }, { texto: String(anio), derecha: true }, { texto: t('col_pct_var', '% VAR'), derecha: true }, { texto: String(anio - 1), derecha: true }]}>
        {KPIS.map(([clave, nombre, ingles, tipo, ayuda], i) => {
          const fuerte = ['noi', 'ebitda', 'ebit', 'fcf'].includes(clave);
          return (
            <React.Fragment key={clave}>
              <tr className={claseFila(i)}>
                <td className={`select-text px-2 py-1.5 ${fuerte ? 'font-black' : 'font-bold'}`}>
                  <span className="inline-flex items-center gap-1">
                    {t(`kpi_${clave}`, nombre)} ({ingles})
                    <button type="button" onClick={() => setAbierta((x) => (x === clave ? null : clave))} aria-expanded={abierta === clave}
                      aria-label={`${t('kpi_que_es', 'Qué es')}: ${t(`kpi_${clave}`, nombre)}`} title={t('kpi_que_es', 'Qué es')} className="inline-flex rounded-full p-0.5 hover:opacity-80">
                      <Info size={15} aria-hidden="true" />
                    </button>
                  </span>
                </td>
                <td className={`whitespace-nowrap px-2 py-1.5 text-right font-mono ${fuerte ? 'font-black' : ''}`}>{valor(k.actual?.[clave], tipo)}{aviso(k.actual, clave)}</td>
                <td className={`whitespace-nowrap px-2 py-1.5 text-right font-mono ${fuerte ? 'font-black' : ''}`}>{k.actual?.[clave] == null || k.anterior?.[clave] == null ? '' : pctVar(k.actual[clave], k.anterior[clave])}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono">{valor(k.anterior?.[clave], tipo)}{aviso(k.anterior, clave)}</td>
              </tr>
              {abierta === clave && (
                <tr className={claseFila(i)}>
                  <td colSpan={4} className="select-text px-2 pb-2 text-sm">{t(`kpi_${clave}_ayuda`, ayuda)}</td>
                </tr>
              )}
            </React.Fragment>
          );
        })}
      </TablaTema>
      {k.actual?.amortizacion == null && <p className="select-text text-xs font-bold">⚠ {t('kpi_sin_amort', 'Sin la amortización de la renta de este año no se puede calcular el EBIT ni el EBT.')}</p>}
    </section>
  );
}

export default function BeneficioAnualPage() {
  const { t, language } = useTmTr('Beneficio');
  const idioma = ['es', 'en', 'ca', 'fr'].includes(language) ? language : 'es';
  const [opciones, setOpciones] = useState({ propiedades: [], anios: [] });
  const [filtro, setFiltro] = useState({ propiedad: 'todas', anio: String(anyoActual) });
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [abiertos, setAbiertos] = useState(() => new Set(ORDEN));
  const [pestana, setPestana] = useState(() => { try { return localStorage.getItem('beneficio.pestana') || 'beneficio'; } catch { return 'beneficio'; } });   // pestañas (24/12/2026)
  const elegirPestana = (p) => { setPestana(p); try { localStorage.setItem('beneficio.pestana', p); } catch { /* sin almacenamiento */ } };
  const [verInfo, setVerInfo] = useState(false);   // «i»: cómo se calcula (23/12/2026, petición del usuario)

  useEffect(() => {
    pedir('/beneficio/opciones').then((r) => {
      setOpciones({ propiedades: r.propiedades || [], anios: r.anios || [] });
      if (r.anios?.length && !r.anios.includes(anyoActual)) setFiltro((f) => ({ ...f, anio: String(r.anios[0]) }));
    }).catch((e) => setError(e.message));
  }, []);

  // Solo vale la respuesta de la última petición (24/12/2026): «Todas» tarda más (calcula la renta de cada piso) y, si
  // llegaba después, tapaba la del piso elegido: con MR salían los datos y los pendientes de todos los pisos.
  const ultima = useRef(0);
  const cargar = useCallback(() => {
    const n = ++ultima.current;
    setCargando(true); setError('');
    const q = new URLSearchParams({ propiedad: filtro.propiedad, anio: filtro.anio });
    pedir(`/beneficio?${q}`)
      .then((d) => { if (n === ultima.current) setDatos(d); })
      .catch((e) => { if (n === ultima.current) { setError(e.message); setDatos(null); } })
      .finally(() => { if (n === ultima.current) setCargando(false); });
  }, [filtro]);
  useEffect(() => { cargar(); }, [cargar]);

  const cambiar = (e) => setFiltro((f) => ({ ...f, [e.target.name]: e.target.value }));
  const alternar = (ruta) => setAbiertos((s) => { const n = new Set(s); if (n.has(ruta)) n.delete(ruta); else n.add(ruta); return n; });
  const anio = Number(filtro.anio);
  const anios = useMemo(() => [...new Set([...opciones.anios, anyoActual])].sort((a, b) => b - a), [opciones.anios]);
  // Reparto de los dividendos por acuerdo privado (28/12/2026, petición del usuario; está en las notas del piso MR:
  // Daniel 6 % no oficial, Alex y Kimi 47 % cada uno). Solo con ese piso elegido: en los demás los socios son el 100 %.
  const codigoPiso = opciones.propiedades.find((x) => String(x.id) === String(filtro.propiedad))?.codigo;
  const pctDividendo = PCT_DIVIDENDO[codigoPiso] || {};
  // «Dividendo DANI» solo en el piso MR (28/12/2026, petición del usuario): es un acuerdo privado de ese piso.
  const dividendos = (datos?.secciones?.dividendos?.hijos || []).filter((h) => h.clave !== 'DIVIDENDO_DANI' || codigoPiso === 'MR');
  const nombreDe = (n) => {
    const nombre = n.nombres?.[idioma] || n.nombre || t(n.clave, n.clave);
    return pctDividendo[n.clave] != null ? `${nombre} ${pctDividendo[n.clave]}%` : nombre;
  };
  const base = datos?.resumen?.ingresos || 0;

  // Todas las rutas desplegables, para «Desplegar todo».
  const rutasDe = (n, ruta, out) => { if (n.hijos.length || n.items.length) out.push(ruta); n.hijos.forEach((h) => rutasDe(h, `${ruta}/${h.clave}`, out)); return out; };
  const desplegarTodo = () => {
    if (!datos) return;
    const out = [];
    [...ORDEN, 'caja'].forEach((k) => rutasDe(datos.secciones[k], k, out));
    dividendos.forEach((h) => rutasDe(h, `dividendos/${h.clave}`, out));
    out.push('pend_mov', 'pend_fac');
    setAbiertos(new Set(out));
  };

  const verPdf = async (archivoId) => {
    const ventana = window.open('', '_blank');
    try { const { data } = await pedir(`/files/${archivoId}/descarga?modo=ver`); ventana.opener = null; ventana.location.href = data.url; }
    catch (e) { ventanaTrasError(ventana, e); setError(e.message); }
  };
  // «Pasar los pagos al recibo» (22/12/2026): las cuotas de comunidad del año pasan a pagos de este documento.
  const [aviso, setAviso] = useState('');
  const pasarCuotas = async (facturaId) => {
    setError(''); setAviso('');
    try {
      const x = await pedir('/conciliaciones/pasar-cuotas', { method: 'POST', body: JSON.stringify({ factura_id: facturaId }) });
      setAviso(t('cuotas_pasadas', '{n} pago(s) pasados al recibo ({i}).').replace('{n}', x.pasadas).replace('{i}', formatImporte(x.importe))
        + (x.sin_pasar ? ` ⚠ ${t('cuotas_sin_pasar', '{n} no caben en el recibo: revísalos.').replace('{n}', x.sin_pasar)}` : ''));
      cargar();
    } catch (e) { setError(e.message); }
  };
  const enlaceConciliacion = (it) => `/tesoreria/conciliaciones?cuenta=${it.cuenta_id}&desde=${it.fecha}&hasta=${it.fecha}`;

  /** Filas de un nodo (y, si está abierto, de sus hijos y apuntes). */
  const filasDe = (n, ruta, nivel, filas, conAnterior = true) => {
    const abierto = abiertos.has(ruta);
    const desplegable = n.hijos.length > 0 || n.items.length > 0;
    const faltanMeses = n.meses_contrato != null && n.meses != null && n.meses < n.meses_contrato;
    filas.push(
      <tr key={ruta} className={claseFila(filas.length)}>
        <td className="px-2 py-1.5">
          <div className="flex items-center gap-1" style={{ paddingLeft: `${nivel * 1.25}rem` }}>
            {desplegable ? (
              <button type="button" className="rounded p-0.5 hover:bg-surface-hover" onClick={() => alternar(ruta)} aria-expanded={abierto}
                aria-label={`${nombreDe(n)}: ${abierto ? t('plegar', 'Plegar') : t('desplegar', 'Desplegar')}`}>
                {abierto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              </button>
            ) : <span className="inline-block w-[18px]" />}
            <span className={`select-text ${nivel === 0 ? 'font-black uppercase tracking-wide' : 'font-bold'}`}>{nombreDe(n)}</span>
            {n.meses_contrato != null && (
              <span className="select-text text-xs">· {faltanMeses ? '⚠ ' : ''}{t('meses_de', '{n} de {t} meses').replace('{n}', n.meses).replace('{t}', n.meses_contrato)}</span>
            )}
          </div>
        </td>
        <Importe valor={n.total} negrita={nivel === 0} entero />
        <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono">{conAnterior ? pctVar(n.total, n.anterior) : ''}</td>
        {conAnterior && <Importe valor={n.anterior} entero />}
        {conAnterior && <Importe valor={n.anterior == null ? null : Math.round((n.total - n.anterior) * 100) / 100} entero />}
      </tr>
    );
    if (!abierto) return filas;
    n.hijos.forEach((h) => filasDe(h, `${ruta}/${h.clave}`, nivel + 1, filas, conAnterior));
    n.items.forEach((it, i) => filas.push(
      <tr key={`${ruta}#${it.conciliacion_id}-${i}`} className={claseFila(filas.length)}>
        <td className="px-2 py-1">
          <div className="flex flex-wrap items-center gap-2 text-xs" style={{ paddingLeft: `${(nivel + 1) * 1.25 + 1.1}rem` }}>
            <span className="select-text font-mono">{formatFechaCorta(it.fecha)}</span>
            {it.periodo && <span className="select-text font-bold">{nombreMes(it.periodo)}</span>}
            <span className="select-text">{it.texto}</span>
            {it.archivo_id && <BotonFila icono={<FileText size={13} />} titulo={t('abrir_pdf', 'Abrir el PDF')} onClick={() => verPdf(it.archivo_id)} />}
            {it.cuenta_id && (
              <Link to={enlaceConciliacion(it)} className="rounded p-1 hover:bg-surface-hover" title={t('ir_conciliacion', 'Ir a la conciliación')} aria-label={t('ir_conciliacion', 'Ir a la conciliación')}>
                <Link2 size={13} />
              </Link>
            )}
          </div>
        </td>
        <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-xs">{formatImporte(it.importe)}</td>
        <td />
        {conAnterior && <td />}
        {conAnterior && <td />}
      </tr>
    ));
    return filas;
  };

  const columnas = [
    { texto: t('col_concepto', 'Concepto') }, { texto: `${t('col_importe', 'Importe')} ${anio}`, derecha: true },
    { texto: t('col_pct_var', '% VAR'), derecha: true }, { texto: String(anio - 1), derecha: true }, { texto: t('col_variacion', 'Variación'), derecha: true },
  ];

  const filasResultado = () => {
    if (!datos) return [];
    const filas = [];
    ORDEN.forEach((k) => filasDe(datos.secciones[k], k, 0, filas));
    const r = datos.resumen;
    filas.push(
      <tr key="beneficio" className="border-t-4 border-double border-border bg-table-header text-on-table-header">
        <td className="select-text px-2 py-2 text-base font-black uppercase tracking-wide">{t('beneficio', 'Beneficio')}</td>
        <Importe valor={r.beneficio} negrita entero />
        <td className="whitespace-nowrap px-2 py-2 text-right font-mono font-black">{pctVar(r.beneficio, r.anterior.beneficio)}</td>
        <Importe valor={r.anterior.beneficio} negrita entero />
        <Importe valor={Math.round((r.beneficio - r.anterior.beneficio) * 100) / 100} negrita entero />
      </tr>
    );
    // Dividendos a los socios (23/12/2026, petición del usuario): debajo del beneficio, solo para verlos; no lo cambian.
    dividendos.forEach((h) => filasDe(h, `dividendos/${h.clave}`, 1, filas));
    return filas;
  };

  const p = datos?.pendientes;
  const r = datos?.resumen;
  const h = datos?.hacienda;
  const vacio = datos && !datos.secciones.ingresos.total && !datos.secciones.deducibles.total && !datos.secciones.no_deducibles.total && !datos.secciones.generales?.total && !datos.secciones.caja.total;

  return (
    <div className="space-y-6 p-6 text-on-background">
      <CabeceraPagina icono={<TrendingUp size={22} />} titulo={t('titulo', 'Beneficio anual')} subtitulo={t('subtitulo', 'Ingresos y gastos conciliados con el banco')} />

      <Panel className="p-4">
        <div className="flex flex-wrap items-end gap-4">
          <Campo etiqueta={t('propiedad', 'Propiedad')}>
            <select className="input-base w-auto py-2 text-sm" name="propiedad" value={filtro.propiedad} onChange={cambiar}>
              <option value="todas">{t('todas', 'Todas')}</option>
              {opciones.propiedades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </Campo>
          <Campo etiqueta={t('anio', 'Año')}>
            <select className="input-base w-auto py-2 font-mono text-sm" name="anio" value={filtro.anio} onChange={cambiar}>
              {anios.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Campo>
          <div className="flex gap-2 pb-0.5">
            <button type="button" className="btn-fijo rounded-lg px-3 py-2 text-xs font-black uppercase tracking-widest" onClick={desplegarTodo}>{t('desplegar', 'Desplegar todo')}</button>
            <button type="button" className="btn-fijo rounded-lg px-3 py-2 text-xs font-black uppercase tracking-widest" onClick={() => setAbiertos(new Set())}>{t('plegar', 'Plegar todo')}</button>
          </div>
          {cargando && <span className="flex items-center gap-2 pb-2 text-sm font-bold"><Spinner /> {t('cargando', 'Calculando…')}</span>}
        </div>
      </Panel>

      <AvisoError>{error}</AvisoError>
      {aviso && <p role="status" className="select-text text-sm font-bold">{aviso}</p>}

      {datos && (
        <>
          {vacio && <p className="select-text font-bold">{t('sin_datos', 'No hay nada conciliado en este año.')}</p>}
          {datos.avisos?.map((a) => (
            <p key={a.clave} className="select-text text-sm font-bold">⚠ {t(a.clave, a.clave).replace('{n}', a.n)}</p>
          ))}

          {/* Pestañas (24/12/2026, petición del usuario): Beneficio · BvIRPF · KPIs · Mov. caja. */}
          <div role="tablist" className="tab-bar flex flex-wrap gap-1" aria-label={t('titulo', 'Beneficio anual')}>
            {[['beneficio', t('tab_beneficio', 'Beneficio')], ['irpf', t('tab_bvirpf', 'BvIRPF')], ['kpis', t('tab_kpis', 'KPIs')], ['caja', t('tab_caja', 'Mov. caja')]].map(([id, txt]) => (
              <button key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => elegirPestana(id)}
                className={`tab-base ${pestana === id ? 'tab-active' : ''}`}
                title={id === 'irpf' ? t('tab_bvirpf_ayuda', 'Beneficio versus IRPF: comparación con Hacienda') : undefined}>{txt}</button>
            ))}
          </div>

          {pestana === 'beneficio' && (<>
          {/* Resumen del año: lo primero (23/12/2026, petición del usuario) */}
          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <Rotulo>{t('resumen', 'Resumen del año')}</Rotulo>
              <button type="button" onClick={() => setVerInfo((v) => !v)} aria-expanded={verInfo}
                aria-label={t('info_boton', 'Cómo se calcula el beneficio')} title={t('info_boton', 'Cómo se calcula el beneficio')}
                className="inline-flex rounded-full p-0.5 hover:opacity-80">
                <Info size={18} aria-hidden="true" />
              </button>
            </div>
            {/* Cómo se calcula (23/12/2026, petición del usuario): texto de verdad, seleccionable, para el lector de pantalla. */}
            {verInfo && (
              <div className="select-text space-y-1 rounded-xl border border-white p-3 text-sm">
                <p className="font-black">{t('info_titulo', 'Cómo se calcula el beneficio del año')}</p>
                <p>{t('info_conciliado', 'Solo cuenta lo conciliado con el banco: lo cobrado menos lo pagado en el año (por año fiscal). Lo que no está conciliado no cuenta.')}</p>
                <p>{t('info_sin_amortizacion', 'Aquí no hay amortizaciones: cada pago cuenta entero en el año en que se hace.')}</p>
                <p>{t('info_mejoras', 'Mejoras y ampliaciones: aquí son gasto del año en que se pagan (restan en el beneficio). En la renta no se deducen ese año: se suman al valor del piso y se amortizan con él (3 % al año).')}</p>
                <p>{t('info_muebles', 'Muebles y electrodomésticos: aquí también son gasto del año. En la renta se amortizan (10 % al año, casilla 0117, por los días alquilado).')}</p>
                <p>{t('info_prestamo', 'Préstamo: los intereses son gasto deducible; el capital devuelto no es gasto (va aparte, en «Capital del préstamo amortizado»).')}</p>
                <p>{t('info_otros', 'Gastos sueltos conciliados a mano: con «Gasto del año» marcado restan en el beneficio; sin marcar son solo una nota. Su casilla IRPF dice si además van a la renta.')}</p>
              </div>
            )}
            <TablaTema ajustada compacta columnas={[{ texto: '' }, { texto: String(anio), derecha: true }, { texto: t('col_pct_var', '% VAR'), derecha: true }, { texto: String(anio - 1), derecha: true }]}>
              {[
                ['ingresos', r.ingresos, r.anterior.ingresos],
                ['gastos_deducibles', r.deducibles, r.anterior.deducibles],
                ['gastos_no_deducibles', r.no_deducibles, r.anterior.no_deducibles],
                // Reparto de los gastos generales de la entidad (24/12/2026, petición del usuario): el total, «(1/n)» y la
                // parte de este piso, en su propia fila (no dentro de deducibles / no deducibles). Resta en el beneficio.
                ...(r.generales?.total || r.anterior.generales?.total ? [['resumen_generales', r.generales?.parte || 0, r.anterior.generales?.parte || 0,
                  `${t('reparto_generales', 'Reparto gastos generales de:')} ${formatImporte(r.generales?.total || 0)} (${r.generales?.dentro || 0}/${r.generales?.n || 0})`]] : []),
                // Intereses encima del beneficio (23/12/2026, petición del usuario): el beneficio es después de pagarlos.
                // Ya van dentro de «Gastos deducibles»: la línea solo dice cuánto son, no se restan otra vez.
                ['resumen_intereses', r.intereses, r.anterior.intereses],
                ['beneficio', r.beneficio, r.anterior.beneficio],
                ['resumen_capital', r.capital_amortizado, r.anterior.capital_amortizado],
                // Dividendos (23/12/2026): debajo del beneficio; no lo cambian.
                ...dividendos.map((h) => [`div_${h.clave}`, h.total, h.anterior ?? 0, nombreDe(h)]),
              ].map(([clave, v, va, nombre], i) => (
                <tr key={clave} className={claseFila(i)}>
                  <td className={`select-text px-2 py-1.5 ${clave === 'beneficio' || clave === 'resumen_capital' ? 'font-black' : 'font-bold'}`}>
                    {nombre || t(clave, clave)}
                    {clave === 'resumen_intereses' && (
                      <span className="block text-xs font-bold">{t('intereses_incluidos', 'Ya incluidos en los gastos deducibles')}</span>
                    )}
                    {clave === 'resumen_capital' && r.capital_cuadro != null && Math.abs(r.capital_cuadro - r.capital_amortizado) > 0.01 && (
                      <span className="block text-xs font-bold">{t('capital_cuadro', 'Según el cuadro de amortización: {i}').replace('{i}', formatImporte(r.capital_cuadro))}</span>
                    )}
                  </td>
                  <Importe valor={v} negrita={clave === 'beneficio'} entero />
                  <td className={`whitespace-nowrap px-2 py-1.5 text-right font-mono ${clave === 'beneficio' ? 'font-black' : ''}`}>{pctVar(v, va)}</td>
                  <Importe valor={va} entero />
                </tr>
              ))}
            </TablaTema>
          </section>

          {/* Resultado */}
          <TablaTema columnas={columnas} ajustada compacta>{filasResultado()}</TablaTema>
          </>)}

          {/* Indicadores (24/12/2026, petición del usuario): su pestaña. */}
          {pestana === 'kpis' && (datos.kpis ? <Indicadores t={t} k={datos.kpis} anio={anio} /> : <p className="select-text font-bold">{t('kpi_sin_datos', 'Elige una o varias propiedades.')}</p>)}

          {/* Caja que no es resultado: su pestaña */}
          {pestana === 'caja' && (datos.secciones.caja.hijos.length > 0
            ? <TablaTema ajustada compacta columnas={columnas}>{filasDe(datos.secciones.caja, 'caja', 0, [])}</TablaTema>
            : <p className="select-text font-bold">{t('caja_vacia', 'No hay movimientos de caja este año.')}</p>)}

          {/* Comparación con Hacienda: pestaña BvIRPF */}
          {pestana === 'irpf' && (
          <section className="space-y-2">
            <Rotulo>{t('hacienda', 'Comparación con Hacienda (IRPF)')}</Rotulo>
            {h?.actual || h?.anterior ? (
              <>
                <TablaTema ajustada compacta columnas={[{ texto: '' }, { texto: String(anio), derecha: true }, { texto: String(anio - 1), derecha: true }]}>
                  {[
                    ['h_ingresos', 'ingresos'], ['h_gastos', 'gastos', -1], ['h_amortizaciones', 'amortizaciones', -1], ['h_neto', 'neto'],
                    ['h_reduccion', 'reduccion', -1], ['h_reducido', 'reducido'],
                  ].map(([clave, campo, signo = 1], i) => (
                    <tr key={clave} className={claseFila(i)}>
                      <td className={`select-text px-2 py-1.5 ${campo === 'neto' || campo === 'reducido' ? 'font-black' : 'font-bold'}`}>{t(clave, clave)}</td>
                      <Importe valor={h.actual ? signo * h.actual[campo] : null} />
                      <Importe valor={h.anterior ? signo * h.anterior[campo] : null} />
                    </tr>
                  ))}
                  <tr className={claseFila(6)}>
                    <td className="select-text px-2 py-1.5 font-black">{t('h_beneficio', 'Beneficio real (esta pantalla)')}</td>
                    <Importe valor={r.beneficio} negrita /><Importe valor={r.anterior.beneficio} />
                  </tr>
                  <tr className={claseFila(7)}>
                    <td className="select-text px-2 py-1.5 font-black">{t('h_diferencia', 'Diferencia: beneficio real − rendimiento neto')}</td>
                    <Importe valor={h.actual ? Math.round((r.beneficio - h.actual.neto) * 100) / 100 : null} negrita />
                    <Importe valor={h.anterior ? Math.round((r.anterior.beneficio - h.anterior.neto) * 100) / 100 : null} />
                  </tr>
                </TablaTema>
                <Ayuda className="max-w-3xl select-text">{t('h_nota', '')}</Ayuda>
              </>
            ) : <p className="select-text text-sm font-bold">{t('h_sin_datos', 'No hay declaración calculable para este año.')}</p>}
            {h?.avisos?.map((a) => <p key={a} className="select-text text-xs font-bold">⚠ {a}</p>)}
          </section>
          )}

          {/* Lo que falta por conciliar: al final de la pestaña Beneficio */}
          {pestana === 'beneficio' && p && (p.movimientos.n > 0 || p.facturas.n > 0) && (
            <section className="space-y-2">
              <TablaTema ajustada compacta columnas={[{ texto: t('col_concepto', 'Concepto') }, { texto: t('col_importe', 'Importe'), derecha: true }]}>
                {[['pend_mov', 'pendiente_conciliar', p.movimientos], ['pend_fac', 'facturas_sin_conciliar', p.facturas]].filter(([, , x]) => x.n > 0).flatMap(([ruta, clave, x], i) => {
                  const abierto = abiertos.has(ruta);
                  const filas = [(
                    <tr key={ruta} className={claseFila(i)}>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center gap-1">
                          <button type="button" className="rounded p-0.5 hover:bg-surface-hover" onClick={() => alternar(ruta)} aria-expanded={abierto} aria-label={t(clave, clave)}>
                            {abierto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          </button>
                          <span className="select-text font-bold">⚠ {t(clave, clave)} ({x.n})</span>
                        </div>
                      </td>
                      <Importe valor={x.importe} negrita />
                    </tr>
                  )];
                  if (abierto) x.items.forEach((it, j) => filas.push(
                    <tr key={`${ruta}-${j}`} className={claseFila(i + j + 1)}>
                      <td className="px-2 py-1">
                        <div className="flex flex-wrap items-center gap-2 pl-8 text-xs">
                          <span className="select-text font-mono">{formatFechaCorta(it.fecha)}</span>
                          {it.cuenta && <span className="select-text font-bold">{it.cuenta}</span>}
                          {it.carpeta && <span className="select-text font-bold">{it.carpeta}</span>}
                          <span className="select-text">{it.texto}</span>
                          {it.archivo_id && <BotonFila icono={<FileText size={13} />} titulo={t('abrir_pdf', 'Abrir el PDF')} onClick={() => verPdf(it.archivo_id)} />}
                          {it.cuotas > 0 && (
                            <button type="button" className="btn-fijo rounded-md px-2 py-1 text-[11px] font-black uppercase tracking-widest" onClick={() => pasarCuotas(it.factura_id)}>
                              {t('pasar_cuotas', 'Pasar los pagos al recibo ({n})').replace('{n}', it.cuotas)}
                            </button>
                          )}
                          {it.movimiento_id && (
                            <Link to={enlaceConciliacion(it)} className="rounded p-1 hover:bg-surface-hover" title={t('ir_conciliacion', 'Ir a la conciliación')} aria-label={t('ir_conciliacion', 'Ir a la conciliación')}>
                              <Link2 size={13} />
                            </Link>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2 py-1 text-right font-mono text-xs">{formatImporte(it.importe)}</td>
                    </tr>
                  ));
                  return filas;
                })}
              </TablaTema>
              <Ayuda className="select-text">{t('pendientes_nota', 'No cuentan en el beneficio hasta que se concilian.')}</Ayuda>
            </section>
          )}
        </>
      )}
    </div>
  );
}
