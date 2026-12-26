/**
 * IrpfInmueble — pestañas «Formulario» y «Cálculos» de Fiscalidad ▸ Documentos IRPF (05/12/2026).
 *
 * Formulario: las casillas del bloque «Inmueble» de la Renta (como el formulario de Hacienda que
 * pasó el usuario), rellenadas con los datos que ya hay, para el titular elegido. Las casillas de
 * dato se pueden corregir a mano (se guardan); las calculadas se recalculan.
 * Cálculos: de dónde sale cada dato y la fórmula, con los números, de cada casilla calculada.
 * Desglose (05/12/2026): las casillas calculadas se despliegan para ver las casillas que usan, como en
 * Renta Web; las de dato con detalle (facturas, contratos), sus líneas.
 * Presentada (05/12/2026): «Guardar como presentada» congela las casillas; se marcan las que cambien
 * después y se adjunta el PDF de Hacienda (tipo «Declaración IRPF» de los documentos del piso).
 * API: GET/PUT /fiscal/irpf-inmueble · POST/DELETE /fiscal/irpf-inmueble/presentar · PUT /fiscal/irpf-inmueble/pdf
 *      · POST /files (subir el PDF) · GET /files/:id/descarga.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, RotateCcw, Check, X, Calculator, FileText, ChevronRight, ChevronDown, Stamp, Upload, Download, Info, ClipboardList } from 'lucide-react';
import Button from '../../components/UI/Button';
import SelectLista from '../../components/UI/SelectLista';
import CampoFecha from '../../components/UI/CampoFecha';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { Panel, AvisoError, CLASE_INPUT, BotonFila, VentanaModal } from '../../components/UI/TemaPagina';
import { formatImporte, textoAImporte } from '../../utils/format';
import VentanaCarga from '../../components/UI/VentanaCarga';

const fechaEs = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');
// Punto de millares también en los miles (es-ES no lo pone en 4 cifras sin 'always'): 7.033,86 (08/12/2026).
const NUM = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' });
const ENTERO = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' });

/** Valor guardado → número: en la BBDD va con punto decimal («1929.0901», «1.375» = uno coma tres siete cinco). */
const deBBDD = (v) => (typeof v === 'number' ? v : /^\s*-?\d+(\.\d+)?\s*$/.test(String(v ?? '')) ? Number(v) : textoAImporte(v));

/** Valor de una casilla tal como sale en el formulario de Hacienda. */
function mostrar(c) {
  const v = c.valor;
  if (v == null || v === '') return '';
  if (c.formato === 'importe' || c.formato === 'pct') {
    const n = deBBDD(v);
    return n != null ? NUM.format(n) : String(v);
  }
  if (c.formato === 'fecha') return /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? fechaEs(v) : String(v);
  return String(v);
}
/** Valor para editar (fecha en AAAA-MM-DD, importes con coma). */
const paraEditar = (c) => {
  if (c.valor == null) return '';
  // Se guardan con punto decimal («1929.0901», 26/12/2026): para editar, con coma.
  if (c.formato === 'importe' || c.formato === 'pct') { const n = deBBDD(c.valor); return n == null ? String(c.valor) : String(n).replace('.', ','); }
  return String(c.valor);
};

/**
 * Ancho de un campo de Datos según lo que puede llevar (letra de ancho fijo: 1ch = 1 carácter):
 * % → «100,00», días → «366», importe → «999.999,99», NIF → 10, referencia catastral → 20, fecha → el
 * campo de fecha del navegador; el resto, lo que ocupe su texto (mínimo 8). Nunca más que la columna.
 */
function anchoCampo(c, valor) {
  const NIF = ['0077', '0091', '0094', '0097', 'N4', 'N5', 'N6', 'N7', 'N8', 'N9'];
  let n;
  if (c.formato === 'fecha') return '10.5rem';
  if (c.formato === 'pct') n = 6;
  else if (c.formato === 'entero') n = 4;
  else if (c.formato === 'importe') n = Math.max(10, String(valor || '').length);
  else if (NIF.includes(c.codigo)) n = 10;
  else if (['0066', '0090'].includes(c.codigo)) n = 20;
  else n = Math.max(8, String(valor || '').length);
  return `calc(${n + 1}ch + 1.75rem)`;
}

/**
 * Un apartado de la hoja de Cálculos (08/12/2026, petición del usuario): nº de fila · total · [parte del titular] · concepto.
 * La parte del titular elegido arriba (Kimi o Alex, según sus cuotas en Titulares) es una columna que se
 * muestra u oculta con la flecha de su cabecera.
 */
/**
 * Casillas de Renta Web en Cálculos (08/12/2026, petición del usuario): el número de casilla a la que va un dato,
 * en un rectángulo, detrás del importe o los días. `separarCasillas` las saca del texto del concepto
 * («Base de amortización (0130)» → texto «Base de amortización» y casillas ['0130']).
 */
const RE_CASILLAS = /\s*\((\d{4}(?:\s*\+\s*\d{4})*)\)/;
function separarCasillas(texto) {
  const m = String(texto || '').match(RE_CASILLAS);
  if (!m) return { texto, casillas: [] };
  return { texto: String(texto).replace(RE_CASILLAS, '').trim(), casillas: m[1].split('+').map((x) => x.trim()) };
}
function CajaCasilla({ codigo, t }) {
  return (
    <span className="ml-2 inline-block border-2 border-current px-1 align-middle font-mono text-[11px] font-black leading-tight"
      title={`${t('casilla_renta', 'Casilla de Renta Web')} ${codigo}`}>{codigo}</span>
  );
}

/** Celda «Final» de un contrato: la fecha como texto (igual que «Inicio»); al pulsarla, un campo para cambiarla. */
function CeldaFinal({ c, t, onCambio }) {
  const [editando, setEditando] = useState(false);
  const valor = c.fin_real || c.fin_defecto || '';
  if (editando && onCambio) {
    return (
      <span className="inline-flex items-center gap-1">
        <CampoFecha value={valor} autoFocus onBlur={() => setTimeout(() => setEditando(false), 200)}
          onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v !== valor) { setEditando(false); onCambio(c.contrato_id, v); } }}
          // Ancho justo para «dd/mm/aaaa» (10 caracteres de fuente fija + el relleno del campo) (08/12/2026, norma del usuario).
          style={{ width: 'calc(10ch + 1.75rem)', minWidth: 0 }}
          className={`${CLASE_INPUT} px-2 py-0.5 text-right font-mono`} aria-label={`${t('alq_final', 'Final')}: ${c.codigo}`} />
        {c.fin_real && <BotonFila icono={<RotateCcw size={14} />} titulo={t('alq_quitar_fin', 'Quitar el fin real (contar hasta el 31/12)')} onClick={() => { setEditando(false); onCambio(c.contrato_id, null); }} />}
      </span>
    );
  }
  return (
    <button type="button" onClick={() => setEditando(true)} disabled={!onCambio}
      title={c.fin_real ? t('alq_final_cambiar', 'Fin real (documento de fin de contrato). Pulsa para cambiarlo.') : t('alq_sin_fin_real_ayuda', 'Sin documento de fin de contrato: se cuenta hasta el 31/12. Pulsa para poner el fin real.')}
      className={`font-mono underline-offset-2 hover:underline ${c.fin_real ? '' : 'font-black'}`}>
      {c.fin_real ? '' : '⚠ '}{fechaEs(valor)}
    </button>
  );
}

function HojaApartado({ ap, n, titular, t, onAnio, onFinContrato }) {
  // La parte del titular es una COLUMNA que se muestra u oculta (08/12/2026, petición del usuario).
  const [verParte, setVerParte] = useState(() => { try { return localStorage.getItem('irpf.verParte') === '1'; } catch { return false; } });
  const alternar = () => setVerParte((x) => { try { localStorage.setItem('irpf.verParte', x ? '0' : '1'); } catch { /* sin almacenamiento */ } return !x; });
  // Detalle de los cobros conciliados del banco de un contrato o espacio (16/12/2026, petición del usuario).
  const [verCobros, setVerCobros] = useState(null);
  // Importes en €; los días (apartado «Días de alquiler», 08/12/2026) sin decimales y con «días».
  const fmt = (x, formato) => (x == null ? '' : formato === 'dias' ? `${ENTERO.format(x)} ${t('dias', 'días')}` : formato === 'numero' ? ENTERO.format(x) : formato === 'pct' ? `${NUM.format(x)} %` : `${NUM.format(x)} €`);
  // Mostrar / ocultar cada apartado con la flecha del título (08/12/2026, petición del usuario); se recuerda.
  const [oculto, setOculto] = useState(() => { try { return JSON.parse(localStorage.getItem('irpf.apartadosOcultos') || '[]').includes(ap.id); } catch { return false; } });
  const alternarOculto = () => setOculto((o) => {
    try {
      const l = new Set(JSON.parse(localStorage.getItem('irpf.apartadosOcultos') || '[]'));
      if (o) l.delete(ap.id); else l.add(ap.id);
      localStorage.setItem('irpf.apartadosOcultos', JSON.stringify([...l]));
    } catch { /* sin almacenamiento */ }
    return !o;
  });
  const titulo = (
    <button type="button" onClick={alternarOculto} aria-expanded={!oculto}
      className="flex items-center gap-2 text-left text-sm font-black uppercase tracking-widest select-text">
      {oculto ? <ChevronRight size={18} /> : <ChevronDown size={18} />}
      {n}. {ap.titulo}
    </button>
  );
  // Días e ingresos de alquileres (08/12/2026): tabla de varias columnas, como el Excel del usuario.
  if (ap.tipo === 'alquileres') {
    const nombreT = titular || t('declarante', 'Declarante');
    const TH = 'px-2 py-1.5 text-right';
    const TD = 'px-2 py-1 text-right font-mono select-text whitespace-nowrap';
    const TDI = 'py-1 pr-2 text-right font-mono select-text whitespace-nowrap';   // ingresos, como «Totales» de la compra
    const TDP = 'py-1 pr-4 text-right font-mono select-text whitespace-nowrap';   // parte del titular, como en la compra
    const tot = ap.totales;
    // «Conciliado» y «S/contrato» (20/12/2026, petición del usuario). Conciliado es lo que va a la declaración (0102): lo
    // cobrado en el banco y, en los meses sin conciliar, la renta del contrato; entonces lleva ⚠ y cuántos meses están
    // conciliados. Al pulsar se abre el detalle mes a mes.
    const COLS = 8;
    const textoMeses = (x) => t('alq_meses_conciliados', '{n} de {m} meses conciliados').replace('{n}', x.meses_banco).replace('{m}', x.meses_total);
    const CeldaBanco = ({ x, clave, contratos, nombre }) => (
      <td className={TDI}>
        <button type="button" onClick={() => setVerCobros((v) => (v?.clave === clave ? null : { clave, contratos, nombre }))}
          aria-expanded={verCobros?.clave === clave} title={t('alq_conciliado_detalle', 'Pulsa para ver cada mes: según contrato, cobrado y movimientos del banco.')}
          className="rounded-md px-1 text-right font-mono underline-offset-2 hover:bg-surface-hover hover:underline">
          {x.meses_contrato > 0 ? '⚠ ' : ''}{fmt(x.ingresos)}
        </button>
        {x.meses_contrato > 0 && <div className="pr-1 text-xs">{textoMeses(x)}</div>}
      </td>
    );
    // Enlace a Conciliaciones con la cuenta del piso y los días en que suele llegar el pago de ese mes (del 25 del
    // anterior al 15 del siguiente), solo ingresos (16/12/2026, petición del usuario).
    const sumarDias = (f, n) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    const enlaceConciliar = (periodo) => `/tesoreria/conciliaciones?${new URLSearchParams({
      ...(ap.cuenta_banco ? { cuenta: String(ap.cuenta_banco) } : {}), desde: sumarDias(periodo, -7), hasta: sumarDias(periodo, 44), tipo: 'ingreso',
    })}`;
    const mesTexto = (periodo) => `${String(periodo).slice(5, 7)}/${String(periodo).slice(0, 4)}`;
    // Mes a mes (16/12/2026; 20/12/2026): según contrato, cobrado en el banco, lo que cuenta en la declaración y los
    // movimientos. Los que cuentan según contrato llevan ⚠ y el enlace para conciliarlos.
    const tablaMeses = (c, conCodigo) => {
      const suma = (k) => NUM.format(c.meses.reduce((acc, x) => acc + x[k], 0));
      return (
        <div key={c.codigo} className="mb-3">
          {conCodigo && <p className="mb-1 select-text font-mono text-xs font-black">{c.codigo}</p>}
          <table className="text-sm">
            <thead>
              <tr className="bg-table-header text-on-table-header text-xs font-black uppercase">
                <th className="px-2 py-1 text-left">{t('alq_cobro_mes', 'Mes')}</th>
                <th className="px-2 py-1 text-right">{t('alq_s_contrato', 'S/contrato')}</th>
                <th className="px-2 py-1 text-right">{t('alq_cobrado', 'Cobrado')}</th>
                <th className="px-2 py-1 text-right">{t('alq_cuenta', 'Cuenta')}</th>
                <th className="px-2 py-1 text-left">{t('alq_cobro_concepto', 'Movimientos del banco')}</th>
              </tr>
            </thead>
            <tbody>
              {c.meses.map((x) => {
                const mal = x.origen === 'CONTRATO';
                return (
                  <tr key={x.periodo} className="bg-table-row text-on-table-row border-t border-current/20">
                    <td className="px-2 py-1 font-mono select-text whitespace-nowrap align-top">
                      {/* ⚠ con enlace al contrato, en otra pestaña (17/12/2026, petición del usuario): para apuntar un pago distinto. */}
                      {mal ? (
                        <a href={`/cartera/propiedades?id=${ap.propiedad_id}&pestana=contratos&contrato=${c.contrato_id}`} target="_blank" rel="noopener noreferrer"
                          title={t('alq_ir_contrato', 'Abre el contrato (para apuntar un pago distinto)')} aria-label={`${t('alq_ir_contrato', 'Abre el contrato (para apuntar un pago distinto)')}: ${c.codigo}`}
                          className="rounded px-0.5 hover:bg-surface-hover">⚠</a>
                      ) : '✓'}{' '}{mesTexto(x.periodo)}
                    </td>
                    <td className="px-2 py-1 text-right font-mono select-text whitespace-nowrap align-top">{NUM.format(x.contrato)}</td>
                    <td className="px-2 py-1 text-right font-mono select-text whitespace-nowrap align-top">{NUM.format(x.cobrado)}</td>
                    <td className="px-2 py-1 text-right font-mono select-text whitespace-nowrap align-top font-black">{NUM.format(x.importe)}</td>
                    <td className="px-2 py-1 select-text align-top">
                      {x.cobros.map((m, i) => (
                        <div key={i}><span className="font-mono">{fechaEs(m.fecha)}</span> · {m.concepto_bancario} · <span className="font-mono">{NUM.format(m.importe)}</span></div>
                      ))}
                      {x.origen === 'PAGO_DISTINTO' && <span className="font-bold">{t('alq_pago_distinto', 'Pago distinto apuntado en el contrato')}</span>}
                      {x.origen === 'CONTRATO' && <span className="font-bold">{x.cobros.length ? t('alq_falta_resto', 'Cobro menor que la renta: cuenta según contrato') : t('alq_sin_cobro_contrato', 'Sin conciliar: cuenta según contrato')}</span>}
                      {mal && (
                        <Link to={enlaceConciliar(x.periodo)} className="ml-2 font-bold underline underline-offset-2"
                          title={t('alq_ir_conciliar_ayuda', 'Abre Conciliaciones con la cuenta del piso y los ingresos de esos días')}>
                          {t('alq_ir_conciliar', 'Conciliar')} →
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-table-row text-on-table-row border-t-2 border-current font-black">
                <td className="px-2 py-1">{t('alq_total', 'Total')}</td>
                <td className="px-2 py-1 text-right font-mono">{suma('contrato')}</td>
                <td className="px-2 py-1 text-right font-mono">{suma('cobrado')}</td>
                <td className="px-2 py-1 text-right font-mono">{suma('importe')}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      );
    };
    const filaCobros = (clave) => (verCobros?.clave === clave ? (
      <tr className="bg-table-row text-on-table-row border-b border-current/20">
        <td colSpan={COLS} className="px-2 py-2">
          <p className="mb-1 select-text text-xs font-black uppercase">{t('alq_detalle_meses', 'Mes a mes de {c}').replace('{c}', verCobros.nombre)}</p>
          {verCobros.contratos.length === 0 ? <p className="select-text text-sm">{t('alq_sin_contratos', 'Sin contratos este año')}</p>
            : verCobros.contratos.map((c) => tablaMeses(c, verCobros.contratos.length > 1))}
        </td>
      </tr>
    ) : null);
    return (
      <Panel className="overflow-hidden">
        <div className="overflow-x-auto p-4">
          <h3 className={oculto ? '' : 'mb-2'}>{titulo}</h3>
          {!oculto && (
            <table className="min-w-full border-collapse text-sm">
              <thead>
                <tr className="bg-table-header text-on-table-header border-b-2 border-current text-xs font-black uppercase">
                  <th className="px-2 py-1.5 text-left">{t('alq_espacio', 'Espacio / contrato')}</th>
                  {/* Mismo espacio que en el cálculo de la compra (08/12/2026): «Ingresos» w-32 + pr-2 y la columna del titular w-32 (o w-10 oculta) + pr-4. */}
                  <th className={`${verParte ? 'w-32' : 'w-10'} py-1.5 pr-4 text-right`}>
                    <button type="button" onClick={alternar} aria-expanded={verParte}
                      title={verParte ? `${t('plegar', 'Ocultar')}: ${nombreT}` : `${t('ver_parte', 'Ver la parte del titular')}: ${nombreT}`}
                      className="inline-flex items-center gap-1 rounded-md px-1 hover:bg-surface-hover">
                      {verParte ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      {verParte && <span>{nombreT}</span>}
                    </button>
                  </th>
                  <th className="w-32 py-1.5 pr-2 text-right" title={t('alq_conciliado_0102', 'Lo que va a la declaración: lo cobrado en el banco y, en los meses sin conciliar, la renta del contrato.')}>{t('alq_conciliado', 'Conciliado')}</th>
                  <th className="w-32 py-1.5 pr-2 text-right" title={t('alq_s_contrato_ayuda', 'Renta del contrato por los días del año, sin mirar lo cobrado.')}>{t('alq_s_contrato', 'S/contrato')}</th>
                  <th className={TH}>{t('alq_dias', 'Días')}</th>
                  {/* Solo inicio y fin real (08/12/2026, petición del usuario): el fin del contrato no cuenta; el real sale del documento de fin de contrato. */}
                  <th className={TH}>{t('alq_inicio', 'Inicio')}</th>
                  <th className={TH}>{t('alq_final', 'Final')}</th>
                  <th className="px-2 py-1.5 text-left">{t('alq_inquilino', 'Inquilino')}</th>
                </tr>
              </thead>
              <tbody>
                {ap.grupos.map((g) => (
                  <React.Fragment key={g.codigo || g.nombre}>
                    <tr className="bg-table-row-striped text-on-table-row-striped border-b border-current/40 font-black">
                      {/* Solo el nombre corto del espacio (08/12/2026); el nombre largo, al pasar el ratón. */}
                      <td className="px-2 py-1.5 text-left select-text" title={g.nombre}>{g.codigo || g.nombre}</td>
                      <td className={TDP}>{verParte ? fmt(g.ingresos_parte) : ''}</td>
                      <CeldaBanco x={g} clave={`g-${g.codigo || g.nombre}`} nombre={g.codigo || g.nombre} contratos={g.contratos} />
                      <td className={TDI}>{fmt(g.s_contrato)}</td>
                      <td className={TD}>
                        {g.solape && (
                          <span className="mr-1 font-black" title={t('alq_solape', 'Los contratos de este espacio se solapan: suman {s} días, pero solo hubo contrato {d} días del año. Seguramente falta el fin real del anterior (sus días e ingresos se cuentan dos veces).').replace('{s}', g.suma_dias_contratos).replace('{d}', g.dias_con_contrato)}>⚠</span>
                        )}
                        {g.dias == null ? '' : ENTERO.format(g.dias)}
                      </td>
                      <td colSpan={3} />
                    </tr>
                    {filaCobros(`g-${g.codigo || g.nombre}`)}
                    {g.contratos.length === 0 && (
                      <tr className="bg-table-row text-on-table-row border-b border-current/20"><td className="py-1 pl-8 text-left text-xs font-bold" colSpan={COLS}>{t('alq_sin_contratos', 'Sin contratos este año')}</td></tr>
                    )}
                    {/* Contratos por su sufijo (lo que sigue al código del espacio: «MR-H1-2024-01» → «2024-01»), de menor a mayor (08/12/2026). */}
                    {g.contratos.map((c) => ({ ...c, sufijo: g.codigo && c.codigo.startsWith(`${g.codigo}-`) ? c.codigo.slice(g.codigo.length + 1) : c.codigo }))
                      .sort((a, b) => a.sufijo.localeCompare(b.sufijo, undefined, { numeric: true })).map((c) => (
                      <React.Fragment key={c.codigo}>
                      <tr className="bg-table-row text-on-table-row border-b border-current/20">
                        <td className="py-1 pl-8 pr-2 text-left font-mono select-text" title={c.codigo}>{c.sufijo}<div className="text-xs">{NUM.format(c.renta_mensual)} €/{t('mes', 'mes')}</div></td>
                        <td className={TDP}>{verParte ? fmt(c.ingresos_parte) : ''}</td>
                        <CeldaBanco x={c} clave={`c-${c.codigo}`} nombre={c.codigo} contratos={[c]} />
                        <td className={TDI}>{fmt(c.s_contrato)}</td>
                        <td className={TD}>{ENTERO.format(c.dias)}</td>
                        <td className={TD}>{fechaEs(c.fecha_inicio)}</td>
                        {/* Final (08/12/2026): fecha de fin real, del mismo ancho que «Inicio». Sin documento de fin de contrato,
                            el 31/12 por defecto, con ⚠. Clic en la fecha para ponerla a mano. */}
                        <td className={TD}>
                          <CeldaFinal c={c} t={t} onCambio={onFinContrato} />
                        </td>
                        <td className="px-2 py-1 text-left select-text whitespace-nowrap">
                          {c.inquilinos.length ? c.inquilinos.map((q, k) => (
                            <span key={q.documento || k} title={`${q.nombre || ''}${q.documento ? ` · ${q.documento}` : ''}`}>{k ? ' · ' : ''}{q.corto || q.nombre}</span>
                          )) : '—'}
                        </td>
                      </tr>
                      {filaCobros(`c-${c.codigo}`)}
                      </React.Fragment>
                    ))}
                  </React.Fragment>
                ))}
                {/* Fianzas retenidas (17/12/2026, petición del usuario): lo no devuelto de la fianza de los contratos liquidados
                    este año; suma en los ingresos (0102). */}
                {(ap.fianzas_retenidas || []).length > 0 && (
                  <tr className="bg-table-row-striped text-on-table-row-striped border-b border-current/40 font-black">
                    <td className="px-2 py-1.5 text-left select-text" colSpan={COLS}>{t('alq_fianzas_retenidas', 'Fianzas retenidas (no devueltas): ingreso del año')}</td>
                  </tr>
                )}
                {(ap.fianzas_retenidas || []).map((x) => (
                  <tr key={`fz-${x.contrato_id}`} className="bg-table-row text-on-table-row border-b border-current/20">
                    <td className="py-1 pl-8 pr-2 text-left font-mono select-text">{x.codigo}
                      <div className="text-xs">{NUM.format(x.cobrada)} − {NUM.format(x.devuelta)}</div></td>
                    <td className={TDP}>{verParte ? fmt(x.retenida_parte) : ''}</td>
                    <td className={TDI}>{fmt(x.retenida)}</td>
                    <td />
                    <td colSpan={4} />
                  </tr>
                ))}
                {/* Reservas no confirmadas con «Sumar a ingresos de alquiler: Sí» (20/12/2026, petición del usuario); suman en la 0102. */}
                {(ap.reservas || []).length > 0 && (
                  <tr className="bg-table-row-striped text-on-table-row-striped border-b border-current/40 font-black">
                    <td className="px-2 py-1.5 text-left select-text" colSpan={COLS}>{t('alq_reservas', 'Reservas no confirmadas: ingreso del año')}</td>
                  </tr>
                )}
                {(ap.reservas || []).map((x) => (
                  <tr key={`rs-${x.id}`} className="bg-table-row text-on-table-row border-b border-current/20">
                    <td className="py-1 pl-8 pr-2 text-left select-text" title={x.concepto_bancario}><span className="font-mono">{fechaEs(x.fecha)}</span>
                      <div className="text-xs">{x.notas || x.concepto_bancario}</div></td>
                    <td className={TDP}>{verParte ? fmt(x.parte) : ''}</td>
                    <td className={TDI}>{fmt(x.importe)}</td>
                    <td colSpan={5} />
                  </tr>
                ))}
                {/* Una única fila de totales (08/12/2026, petición del usuario): ingresos (0102); en «Días», la media de los
                    espacios (casilla 0101); y en la columna de inquilinos, los días totales de todos los espacios. */}
                <tr className="bg-table-row text-on-table-row border-t-2 border-current font-black">
                  <td className="px-2 py-1.5 text-left">{t('alq_total_anio', 'Total del año:')}</td>
                  <td className={TDP}>{verParte ? fmt(tot.ingresos_parte) : ''}</td>
                  <td className={TDI}>{tot.meses_contrato > 0 ? '⚠ ' : ''}{fmt(tot.ingresos)}<CajaCasilla codigo="0102" t={t} />
                    {tot.meses_contrato > 0 && <div className="text-xs">{textoMeses(tot)}</div>}
                  </td>
                  <td className={TDI}>{fmt(tot.s_contrato)}</td>
                  <td className={TD} title={tot.espacios > 0 ? `${t('alq_media', 'Media de los espacios')}: ${tot.suma_dias} ÷ ${tot.espacios}` : undefined}>{ENTERO.format(tot.dias)}<CajaCasilla codigo="0101" t={t} /></td>
                  <td colSpan={2} />
                  <td className="px-2 py-1.5 text-left font-mono select-text whitespace-nowrap">{t('alq_dias_totales', 'Días totales')}: {ENTERO.format(tot.suma_dias)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </Panel>
    );
  }
  // Amortización del mobiliario (12/12/2026, petición del usuario): Total · Días · Amort. (10 %).
  if (ap.tipo === 'amort_mob') {
    const nombreT = titular || t('declarante', 'Declarante');
    const TD = 'px-2 py-1 text-right font-mono select-text whitespace-nowrap';
    // Sin el símbolo € en los datos de esta tabla (12/12/2026, petición del usuario).
    const fmt = (x) => (x == null ? '' : NUM.format(x));
    // Columnas (12/12/2026, petición del usuario): Facturas · parte del titular (con la flecha) · Amort. · Total · Días ·
    // Fecha de compra · Pendiente · Último año. La fecha ya no va en la descripción.
    const COLS = 9;
    const filaMob = (x, key, nivel = 0) => (
      <tr key={key} className="bg-table-row text-on-table-row border-b border-current/20">
        <td className="py-1 pr-2 text-left select-text" style={{ paddingLeft: `${8 + nivel * 16}px` }}>
          {x.concepto}{x.n > 1 ? ` (${x.n})` : ''}
          {x.fin && <span className="block text-xs font-bold">{t('mob_amortizado', 'Ya amortizado del todo')}</span>}
        </td>
        <td className={TD}>{verParte ? fmt(x.amort_parte) : ''}</td>
        <td className={TD}>{fmt(x.amort)}</td>
        <td className={TD}>{fmt(x.total)}</td>
        <td className={TD} title={x.dias_anyo ? `${x.dias} / ${x.dias_anyo}` : undefined}>{ENTERO.format(x.dias)}</td>
        <td className={TD}>{x.fecha ? fechaEs(x.fecha) : ''}</td>
        <td className={TD}>{fmt(x.pendiente)}</td>
        {/* Si el fin estimado pasa del límite legal, aviso: lo que quede a partir de ahí no se podrá deducir. */}
        <td className={TD} title={x.ultimo > x.limite ? t('mob_pasa_limite', 'Pasa del límite legal: lo que quede después de {l} no se podrá deducir.').replace('{l}', x.limite) : undefined}>
          {x.ultimo > x.limite && <span className="mr-1 font-black">⚠</span>}{x.ultimo}
        </td>
        <td className={TD} title={x.limite_fecha ? `${t('mob_limite_hasta', 'Hasta el')} ${fechaEs(x.limite_fecha)}` : undefined}>{x.limite}</td>
      </tr>
    );
    return (
      <Panel className="overflow-hidden">
        <div className="overflow-x-auto p-4">
          <h3 className={oculto ? '' : 'mb-2'}>{titulo}</h3>
          {/* La explicación de las compras del año, debajo del título (12/12/2026, petición del usuario). */}
          {!oculto && !ap.vacio && ap.delAnio.length > 0 && (
            <p className="mb-2 text-sm font-bold select-text">{t('mob_este_anio', 'Compras de {a} (con la fecha de compra: si es posterior al inicio del primer contrato, cuentan menos días)').replace('{a}', ap.anio)}</p>
          )}
          {!oculto && (ap.vacio ? (
            <p className="text-sm font-bold select-text">{t('sin_mobiliario', 'No hay facturas de muebles o electrodomésticos con datos (tipo «Muebles y electrodomésticos»).')}</p>
          ) : (
            <table className="min-w-full border-collapse text-sm">
              <thead>
                <tr className="bg-table-header text-on-table-header border-b-2 border-current text-xs font-black uppercase">
                  <th className="px-2 py-1.5 text-left">{t('mob_concepto', 'Facturas')}</th>
                  {/* Parte del titular delante de «Amort.» (12/12/2026, petición del usuario); se muestra u oculta con la flecha. */}
                  <th className={`${verParte ? 'w-32' : 'w-16'} px-2 py-1.5 text-right`}>
                    <button type="button" onClick={alternar} aria-expanded={verParte}
                      title={verParte ? `${t('plegar', 'Ocultar')}: ${nombreT}` : `${t('ver_parte', 'Ver la parte del titular')}: ${nombreT}`}
                      className="inline-flex items-center gap-1 rounded-md px-1 hover:bg-surface-hover">
                      {verParte ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      {verParte && <span>{nombreT}</span>}
                    </button>
                  </th>
                  <th className="w-32 px-2 py-1.5 text-right">{t('mob_amort', 'Amort.')}</th>
                  <th className="w-32 px-2 py-1.5 text-right">{t('mob_total', 'Total')}</th>
                  <th className="w-20 px-2 py-1.5 text-right">{t('alq_dias', 'Días')}</th>
                  <th className="w-28 px-2 py-1.5 text-right">{t('mob_fecha_compra', 'Fecha compra')}</th>
                  <th className="w-32 px-2 py-1.5 text-right">{t('mob_pendiente', 'Pendiente')}</th>
                  <th className="w-24 px-2 py-1.5 text-right" title={t('mob_ultimo_ayuda', 'Último año de amortización, estimado con años enteros alquilados al % de este año')}>{t('mob_ultimo_est', 'Último año (estimado)')}</th>
                  <th className="w-20 px-2 py-1.5 text-right" title={t('mob_limite_ayuda', 'Plazo máximo legal: 20 años desde la fecha de compra. Se muestra el último año entero; al pasar el ratón, la fecha exacta.')}>{t('mob_limite', 'Límite legal')}</th>
                </tr>
              </thead>
              <tbody>
                {ap.anteriores.length > 0 && (
                  <tr className="bg-table-row-striped text-on-table-row-striped font-black"><td className="px-2 py-1.5 text-left" colSpan={COLS}>{t('mob_anios_anteriores', 'Compras de años anteriores (total de cada año)')}</td></tr>
                )}
                {ap.anteriores.map((x) => filaMob(x, `a-${x.concepto}`, 1))}
                {ap.delAnio.length > 0 && (
                  <tr className="bg-table-row-striped text-on-table-row-striped font-black"><td className="px-2 py-1.5 text-left" colSpan={COLS}>{t('mob_este_anio_corto', 'Compras de {a}').replace('{a}', ap.anio)}</td></tr>
                )}
                {ap.delAnio.map((x, i) => filaMob(x, `d-${i}`, 1))}
                {/* Una sola fila de total (12/12/2026, petición del usuario): en la columna del titular, su parte con la casilla 0117. */}
                <tr className="bg-table-row text-on-table-row border-t-2 border-current font-black">
                  <td className="px-2 py-1.5 text-left">{t('total_mobiliario_anio', 'Amortización')}</td>
                  <td className={TD}>{verParte ? fmt(ap.total_amort_parte) : ''}<CajaCasilla codigo="0117" t={t} /></td>
                  <td className={TD}>{fmt(ap.total_amort)}</td>
                  <td className={TD} />
                  <td className={TD} />
                  <td className={TD} />
                  <td className={TD}>{fmt(ap.total_pendiente)}</td>
                  <td className={TD}>{ap.ultimo}</td>
                  <td className={TD} />
                </tr>
                {/* Fórmula de la 0117 (12/12/2026, petición del usuario): la amortización de cada factura ya va por los días
                    alquilados (desde su compra, si es de este año); la casilla es la suma × % de propiedad. */}
                <tr className="bg-table-row text-on-table-row">
                  <td className="py-1.5 pr-2 text-left select-text" colSpan={COLS}>
                    {t('mob_formula_0117', 'Amortización = Σ Amort. (Total × {pct} × días alquilado / {d} días) × {p} % de propiedad = {a} × {p} % = {r}')
                      .replace('{pct}', `${(ap.tasa * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`).replace('{d}', ap.dias_anyo || '')
                      .split('{p}').join((ap.k * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })).replace('{a}', fmt(ap.total_amort)).replace('{r}', fmt(ap.total_amort_parte))}
                  </td>
                </tr>
              </tbody>
            </table>
          ))}
        </div>
      </Panel>
    );
  }

  // Intereses del préstamo (08/12/2026): cuota a cuota, con la cuota total (exenta de IVA), los intereses, la parte del
  // titular según los titulares del préstamo y el cargo del banco que la justifica.
  if (ap.tipo === 'intereses') {
    const nombreT = titular || t('declarante', 'Declarante');
    const TDn = 'py-1 pr-2 text-right font-mono select-text whitespace-nowrap';
    return (
      <Panel className="overflow-hidden">
        <div className="overflow-x-auto p-4">
          <h3 className={oculto ? '' : 'mb-2'}>{titulo}</h3>
          {!oculto && ap.prestamos.map((l) => (
            <div key={l.id} className="mb-4">
              <p className="mb-1 text-sm font-black select-text">
                {l.alias} · {t('int_titulares', 'Titulares del préstamo')}: {l.titulares.map((x) => `${x.nombre} ${NUM.format(x.porcentaje)} %`).join(' · ')}
                {' · '}{t('int_iva', 'IVA: exento')}
              </p>
              <table className="w-full max-w-5xl border-collapse text-sm">
                <thead>
                  <tr className="bg-table-header text-on-table-header border-b-2 border-current text-xs font-black uppercase">
                    <th className="w-28 py-1.5 pr-2 text-right">{t('int_fecha', 'Fecha')}</th>
                    <th className="w-32 py-1.5 pr-2 text-right">{t('int_cuota', 'Cuota total')}</th>
                    <th className={`${verParte ? 'w-32' : 'w-10'} py-1.5 pr-4 text-right`}>
                      <button type="button" onClick={alternar} aria-expanded={verParte}
                        title={verParte ? `${t('plegar', 'Ocultar')}: ${nombreT}` : `${t('ver_parte', 'Ver la parte del titular')}: ${nombreT}`}
                        className="inline-flex items-center gap-1 rounded-md px-1 hover:bg-surface-hover">
                        {verParte ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        {verParte && <span>{nombreT}</span>}
                      </button>
                    </th>
                    <th className="w-32 py-1.5 pr-2 text-right">{t('int_intereses', 'Intereses')}</th>
                    <th className="w-28 py-1.5 pr-2 text-right">{t('int_capital', 'Capital')}</th>
                    <th className="py-1.5 text-left">{t('int_justificante', 'Cargo en el banco')}</th>
                  </tr>
                </thead>
                <tbody>
                  {l.cuotas.map((q) => (
                    <tr key={q.numero} className="bg-table-row text-on-table-row border-b border-current/30">
                      <td className={TDn}>{fechaEs(q.fecha)}</td>
                      <td className={TDn} title={q.banco?.distinto ? `${t('int_cuadro', 'Cuota del cuadro')}: ${NUM.format(q.cuota_cuadro)} €` : undefined}>
                        {q.banco?.distinto && <span className="mr-1 font-black">⚠</span>}{fmt(q.cuota)}
                      </td>
                      <td className="py-1 pr-4 text-right font-mono select-text whitespace-nowrap">{verParte ? fmt(q.interes_titular) : ''}</td>
                      <td className={TDn}>{fmt(q.interes)}</td>
                      <td className={TDn}>{fmt(q.capital)}</td>
                      <td className="py-1 text-left text-xs select-text">
                        {q.banco
                          ? <span title={q.banco.concepto}>{fechaEs(q.banco.fecha)} · {q.banco.concepto}</span>
                          : <span className="font-bold">{t('int_sin_banco', 'Sin cargo en los extractos: cuota del cuadro de amortización')}</span>}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-table-row text-on-table-row border-t-2 border-current font-black">
                    <td className="py-1.5 pr-2 text-left">{t('alq_total_anio', 'Total del año:')}</td>
                    <td className={TDn}>{fmt(l.total_cuotas)}</td>
                    <td className="py-1.5 pr-4 text-right font-mono select-text whitespace-nowrap">{verParte ? <>{fmt(l.total_intereses_titular)}<CajaCasilla codigo="0105" t={t} /></> : ''}</td>
                    <td className={TDn}>{fmt(l.total_intereses)}</td>
                    <td colSpan={2} className="py-1.5 text-left text-xs">
                      {!verParte && <>{nombreT}: {fmt(l.total_intereses_titular)}<CajaCasilla codigo="0105" t={t} /></>}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ))}
          {/* Certificado fiscal del banco (08/12/2026): si hay, manda sobre el cuadro de amortización. */}
          {!oculto && ap.certificados?.length > 0 && (
            <div className="mb-3 text-sm select-text">
              {ap.certificados.map((c) => (
                <p key={c.archivo_id} className="font-bold">
                  {t('int_certificado', 'Certificado fiscal del banco')}: {c.emisor} · {t('int_prestamo', 'préstamo')} {c.prestamo}
                  {' · '}{t('int_pagado', 'pagado')} {fmt(c.pagado)} · {t('int_intereses_t', 'intereses de su parte')}{c.porcentaje ? ` (${NUM.format(c.porcentaje)} %)` : ''}: {fmt(c.intereses)}
                </p>
              ))}
              <p className="font-black">
                {t('int_se_usa', 'Se usa el certificado')}: {fmt(ap.intereses_certificado)}<CajaCasilla codigo="0105" t={t} />
                {ap.intereses_cuadro > 0 && Math.abs(ap.intereses_cuadro - ap.intereses_certificado) > 1 && (
                  <span className="ml-2 font-bold">⚠ {t('int_cuadro_distinto', 'El cuadro de amortización da')} {fmt(ap.intereses_cuadro)}: {t('int_revisa_cuadro', 'revisa el préstamo')}</span>
                )}
              </p>
            </div>
          )}
          {!oculto && ap.facturas_0105 > 0 && (
            <p className="text-sm font-bold select-text">{t('int_facturas', 'Además, facturas «Gastos de la hipoteca» de su parte')}: {fmt(ap.facturas_0105)} (0105)</p>
          )}
        </div>
      </Panel>
    );
  }

  // Datos de compra (08/12/2026): solo se despliegan en el año de la declaración en que se usan.
  if (ap.plegado) {
    return (
      <Panel className="flex flex-wrap items-center gap-3 p-4">
        <h3 className="text-sm font-black uppercase tracking-widest select-text">{n}. {ap.titulo}</h3>
        <Button size="sm" variant="secondary" onClick={() => onAnio && onAnio(ap.anio_uso)}>
          {t('ver_compra_en', 'Ver datos de compra en el año {a}').replace('{a}', ap.anio_uso)}
        </Button>
      </Panel>
    );
  }
  const nombreParte = titular || t('declarante', 'Declarante');   // solo el nombre (08/12/2026)
  return (
    <Panel className="overflow-hidden">
      <div className="overflow-x-auto p-4">
        <h3 className={oculto ? '' : 'mb-2'}>{titulo}</h3>
        {!oculto && (
        <table className="w-auto border-collapse text-sm">
          <thead>
            <tr className="bg-table-header text-on-table-header border-b-2 border-current text-xs font-black uppercase">
              <th className="w-10 py-1.5 pr-2 text-right">#</th>
              <th className="py-1.5 pr-4 text-left">{t('concepto', 'Concepto')}</th>
              <th className={`${verParte ? 'w-32' : 'w-10'} py-1.5 pr-4 text-right`}>
                <button type="button" onClick={alternar} aria-expanded={verParte}
                  title={verParte ? `${t('plegar', 'Ocultar')}: ${nombreParte}` : `${t('ver_parte', 'Ver la parte del titular')}: ${nombreParte}`}
                  className="inline-flex items-center gap-1 rounded-md px-1 hover:bg-surface-hover">
                  {verParte ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  {verParte && <span>{nombreParte}</span>}
                </button>
              </th>
              <th className="w-32 py-1.5 pr-2 text-right">{t('totales', 'Totales')}</th>
            </tr>
          </thead>
          <tbody>
            {ap.filas.map((f, i) => {
              const sc = separarCasillas(f.concepto);
              // Fórmula con números de fila (08/12/2026): {id} → su número (#); si falta alguna fila, no se muestra.
              let formula = null;
              if (f.formula) {
                let falta = false;
                formula = f.formula.replace(/\{([^}]+)\}/g, (m0, id) => { const n2 = ap.filas.findIndex((x) => x.id === id); if (n2 < 0) falta = true; return String(n2 + 1); });
                if (falta) formula = null;
              }
              return (
              <tr key={i} className={`bg-table-row text-on-table-row border-b border-current/30 ${f.total_fila ? 'font-black' : ''}`}>
                <td className="py-1.5 pr-2 text-right font-mono text-xs select-text">{i + 1}</td>
                <td className="py-1.5 pr-4 select-text" style={{ paddingLeft: `${f.nivel * 2}rem` }}>
                  {sc.texto}
                  {f.texto && f.total != null && <span className="ml-2 text-xs font-bold">({f.texto})</span>}
                  {formula && <span className="ml-3 whitespace-nowrap font-mono text-xs font-bold">{formula}</span>}
                </td>
                <td className="py-1.5 pr-4 text-right font-mono select-text">{verParte ? (f.total == null ? '' : fmt(f.declarante, f.formato)) : ''}</td>
                <td className="whitespace-nowrap py-1.5 pr-2 text-right font-mono select-text">
                  {f.total == null ? (f.texto ? fechaEs(f.texto) || f.texto : '') : fmt(f.total, f.formato)}
                  {f.total != null && sc.casillas.map((k) => <CajaCasilla key={k} codigo={k} t={t} />)}
                </td>
              </tr>
            ); })}
          </tbody>
        </table>
        )}
      </div>
    </Panel>
  );
}

/**
 * Amortizaciones como apartados de la hoja de cálculo (08/12/2026, petición del usuario): en filas, igual que el
 * coste de compra. Los importes son la parte del titular (casillas 0126…0131 y 0117).
 */
function apartadosAmort(am, t, pct) {
  if (!am) return [];
  const i = am.inmueble;
  // Los importes de las amortizaciones son la parte del titular: la columna «Totales» es la del piso
  // (parte ÷ % del titular) y la parte va en la columna que se muestra con la flecha (08/12/2026).
  const k = Number(pct) > 0 ? Number(pct) / 100 : 1;
  const r2 = (x) => Math.round(x * 100) / 100;
  // `id` y `formula` (08/12/2026): la fórmula se escribe con {id} de otras filas, que se ven como su número (#).
  const f = (concepto, parte, o = {}) => {
    const sinReparto = o.formato === 'pct' || parte == null;
    return { concepto, total: sinReparto ? parte : r2(parte / k), declarante: sinReparto ? null : parte, nivel: o.nivel || 0, total_fila: Boolean(o.total), texto: o.texto || null, formato: o.formato || null, id: o.id || null, formula: o.formula || null };
  };
  const pctAnio = (x) => `${(x.tasa * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %`;
  const delAnio = i.anios[i.anios.length - 1];
  const anteriores = i.anios.slice(0, -1);
  // Último año de amortización (12/12/2026, petición del usuario): estimado con años enteros alquilados al % de este año,
  // como en el mobiliario: año de la declaración + ⌈pendiente / (base × %)⌉.
  const tasaInm = delAnio ? delAnio.tasa : (i.anios[0]?.tasa ?? 0.03);
  const finInm = delAnio && i.base > 0 && i.pendiente > 0.005 ? delAnio.anio + Math.ceil(i.pendiente / (i.base * tasaInm) - 1e-9) : (delAnio ? delAnio.anio : null);
  const inm = {
    // El % anual al final del título (12/12/2026, petición del usuario), como en el mobiliario.
    id: 'amort_inmueble', titulo: `${t('amort_inmueble_t2', 'Amortización del inmueble')} (${(tasaInm * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %)`,
    filas: [
      f(t('fecha_compra', 'Fecha de compra'), null, { texto: i.fecha_compra }),
      f(t('importe_adq', 'Importe de adquisición + gastos (0126 + 0127)'), i.importe_adquisicion, { id: 'adq' }),
      f(t('pct_constr', '% de construcción (0125)'), i.pct_construccion, { formato: 'pct', id: 'pct' }),
      f(t('coste_constr', 'Coste de la construcción'), i.coste_construccion, { id: 'coste', formula: '= {adq} × {pct}' }),
      f(t('vc_construccion', 'Valor catastral de la construcción (0124)'), i.valor_catastral_construccion, { id: 'vc' }),
      f(t('mayor_dos', 'El mayor de los dos'), Math.max(i.coste_construccion || 0, i.valor_catastral_construccion || 0), { total: true, id: 'mayor', formula: '= máx({coste}, {vc})' }),
      f(t('mejoras', 'Mejoras (0128 + 0129)'), i.mejoras || 0, { id: 'mej' }),
      f(t('base_amort_c', 'Base de amortización (0130)'), i.base, { total: true, id: 'base', formula: '= {mayor} + {mej}' }),
      // Años anteriores y, al final, el de la declaración con su casilla (0131): sin fila aparte «Este año» (08/12/2026).
      ...anteriores.map((a) => f(`${t('amort_anio', 'Amortización')} ${a.anio}`, a.cuota, { id: `a${a.anio}`, formula: `= {base} × ${pctAnio(a)} × ${a.dias} / ${a.dias_anyo} ${t('dias', 'días')}` })),
      f(t('amortizado_antes', 'Amortizado en años anteriores'), i.amortizado_antes, { id: 'antes', formula: anteriores.length ? `= ${anteriores.map((a) => `{a${a.anio}}`).join(' + ')}` : null }),
      ...(delAnio ? [f(`${t('amort_anio', 'Amortización')} ${delAnio.anio} (0131)`, i.del_anyo, { total: true, id: 'este', formula: `= {base} × ${pctAnio(delAnio)} × ${delAnio.dias} / ${delAnio.dias_anyo} ${t('dias', 'días')}` })] : []),
      f(t('pendiente_amort', 'Pendiente de amortizar'), i.pendiente, { id: 'pend', formula: delAnio ? '= {base} − {antes} − {este}' : '= {base} − {antes}' }),
      ...(finInm ? [f(t('fin_amort_inm', 'Último año de amortización (estimado)'), null, {
        texto: String(finInm),
        formula: i.pendiente > 0.005 ? `= ${delAnio.anio} + ⌈{pend} / ({base} × ${pctAnio(delAnio)})⌉` : null,
      })] : []),
    ],
  };
  // Mobiliario (12/12/2026, petición del usuario): tabla con columnas Total · Días · Amort. (10 %). Las compras de años
  // anteriores, agrupadas por año de compra (el total de ese año); las del año de la declaración, una a una con su
  // fecha de compra al final: si se compraron después del inicio del primer contrato, cuentan menos días.
  const m = am.mobiliario;
  const anio = delAnio ? delAnio.anio : null;
  const cuotaAnio = (e) => e.anios.find((a) => a.anio === anio) || null;
  const anteriorAnio = m.elementos.filter((e) => Number(String(e.fecha).slice(0, 4)) < anio);
  const delAnyoCompra = m.elementos.filter((e) => Number(String(e.fecha).slice(0, 4)) >= anio);
  const porAnio = new Map();
  for (const e of anteriorAnio) {
    const y = String(e.fecha).slice(0, 4);
    if (!porAnio.has(y)) porAnio.set(y, []);
    porAnio.get(y).push(e);
  }
  const tasaE = (e) => cuotaAnio(e)?.tasa ?? e.anios[e.anios.length - 1]?.tasa ?? 0.1;
  const ultimoAnio = (e) => {
    if (e.pendiente > 0.005) return anio + Math.ceil(e.pendiente / (e.importe * tasaE(e)) - 1e-9);
    const conCuota = e.anios.filter((a) => a.cuota > 0);
    return conCuota.length ? conCuota[conCuota.length - 1].anio : anio;
  };
  // Fin del plazo de 20 años: la fecha de compra + 20 años − 1 día («2023-11-24» → «2043-11-23»).
  const finPlazo = (f) => {
    const d = new Date(`${String(f).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return null;
    d.setUTCFullYear(d.getUTCFullYear() + 20); d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };
  const fila = (concepto, lista) => {
    const ca = lista.map(cuotaAnio).filter(Boolean);
    const dias = ca.length ? Math.max(...ca.map((a) => a.dias)) : 0;
    return {
      concepto, n: lista.length,
      total: r2(lista.reduce((a, e) => a + e.importe, 0) / k), total_parte: r2(lista.reduce((a, e) => a + e.importe, 0)),
      dias, dias_anyo: ca[0]?.dias_anyo || null,
      amort: r2(ca.reduce((a, x) => a + x.cuota, 0) / k), amort_parte: r2(ca.reduce((a, x) => a + x.cuota, 0)),
      // Ya amortizado del todo (no le queda nada): se avisa.
      fin: lista.every((e) => e.pendiente <= 0.005 && (cuotaAnio(e)?.cuota || 0) === 0),
      // Pendiente después de este año y último año de amortización (12/12/2026, petición del usuario). El último año se
      // estima con años enteros alquilados al % de este año: ceil(pendiente / (importe × %)) años más.
      pendiente: r2(lista.reduce((a, e) => a + e.pendiente, 0) / k), pendiente_parte: r2(lista.reduce((a, e) => a + e.pendiente, 0)),
      ultimo: Math.max(...lista.map(ultimoAnio)),
      // Límite legal (12/12/2026, petición del usuario): 20 años desde la fecha de compra (art. 14.2.b RIRPF); se muestra el
      // último año entero (año de compra + 19) y, al pasar el ratón, la fecha exacta en que acaba (la más temprana del grupo).
      limite: Math.min(...lista.map((e) => Number(String(e.fecha).slice(0, 4)) + 19)),
      limite_fecha: lista.map((e) => finPlazo(e.fecha)).sort()[0] || null,
    };
  };
  const tasa = delAnio ? m.elementos.map(cuotaAnio).find(Boolean)?.tasa ?? 0.1 : 0.1;
  const mob = {
    // El % va al final del título (12/12/2026, petición del usuario), no en la columna.
    id: 'amort_mobiliario', titulo: `${t('amort_mobiliario_t2', 'Amortización del mobiliario y electrodomésticos')} (${(tasa * 100).toLocaleString('es-ES', { maximumFractionDigits: 2 })} %)`, tipo: 'amort_mob',
    anio, tasa, k,
    anteriores: [...porAnio.keys()].sort().map((y) => fila(`${t('mob_compras', 'Compras de')} ${y}`, porAnio.get(y))),
    delAnio: delAnyoCompra.map((e) => ({ ...fila(e.concepto || e.nombre, [e]), fecha: e.fecha })),
    total_amort: r2(m.del_anyo / k), total_amort_parte: m.del_anyo, antes: m.antes, pendiente: m.pendiente,
    dias_anyo: m.elementos.map(cuotaAnio).find(Boolean)?.dias_anyo || null,
    total_pendiente: r2(m.pendiente / k), ultimo: m.elementos.length ? Math.max(...m.elementos.map(ultimoAnio)) : null,
    vacio: !m.elementos.length,
    // No se pintan (tabla propia), pero dicen que la 0117 está en Cálculos (como antes, para la pestaña Datos).
    filas: [{ concepto: t('total_mobiliario', 'Total mobiliario este año (0117)') }],
  };
  // Orden de Renta Web (12/12/2026, petición del usuario): primero el mobiliario (0117) y después el inmueble (0118-0131).
  return [mob, inm];
}

/** Zona de comentarios de la declaración: se guarda al salir del campo o con el botón. */
function Comentarios({ nota, t, onGuardar }) {
  const inicial = nota?.texto || '';
  const [texto, setTexto] = useState(inicial);
  const [guardado, setGuardado] = useState(inicial);
  const [cuando, setCuando] = useState(nota?.actualizado_en || null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const cambiado = texto !== guardado;
  const guardar = async () => {
    if (!cambiado || guardando) return;
    setGuardando(true); setError('');
    try { const n = await onGuardar(texto); setGuardado(texto); setCuando(n?.actualizado_en || null); }
    catch (e) { setError(e.message); }
    finally { setGuardando(false); }
  };
  return (
    <Panel className="p-4">
      <label className="block space-y-2">
        <span className="text-sm font-black uppercase tracking-widest">{t('comentarios', 'Cambios y comentarios')}</span>
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={guardar} rows={4} maxLength={10000}
          placeholder={t('comentarios_ayuda', 'Notas de esta declaración (piso, titular y año): dudas, lo que falta, lo que se habló con la gestoría…')}
          className={`${CLASE_INPUT} min-h-24 resize-y font-sans text-sm`} />
      </label>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
        <span className="select-text">
          {cambiado ? t('sin_guardar', 'Cambios sin guardar') : (cuando ? t('guardado_el', 'Guardado el {f}').replace('{f}', `${cuando.slice(8, 10)}/${cuando.slice(5, 7)}/${cuando.slice(0, 4)} ${cuando.slice(11, 16)}`) : '')}
        </span>
        <Button size="sm" onClick={guardar} disabled={!cambiado} loading={guardando}>{t('guardar', 'Guardar')}</Button>
      </div>
      <AvisoError>{error}</AvisoError>
    </Panel>
  );
}

/** Campo de texto, número o fecha de la pestaña Datos: se guarda al salir del campo o con Intro. */
/**
 * Línea de detalle de una casilla (09/12/2026, petición del usuario): con el mismo formato que la casilla madre:
 * el texto a la izquierda y el importe (sin el signo €; el % sí) con su marco en la columna del campo, y detrás «Auto».
 * «1. Pendiente …: 0103 0,00 € − 0104 0,00 € = 0,00 €» → texto «1. Pendiente …: 0103 0,00 € − 0104 0,00 €» e importe «0,00».
 */
function partirDetalle(d) {
  // También líneas que acaban en porcentaje («… 50 %»), para el detalle de las casillas de facturas (09/12/2026).
  // Importes de 4 cifras sin punto de miles («1082,89 €», así los da es-ES en Node): antes se partían en
  // texto «…: 1» e importe «082,89» (10/12/2026). Ahora vale con o sin punto de miles.
  const m = String(d).match(/^(.*?)(-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?)\s*(€|%)\s*$/);
  if (!m) return { texto: String(d), importe: null, unidad: '' };
  return { texto: m[1].trim().replace(/[=:]\s*$/, '').trim(), importe: m[2], unidad: m[3] };
}
function LineaDetalle({ d, t }) {
  const { texto, importe, unidad } = partirDetalle(d);
  return (
    <div className="flex flex-nowrap items-center gap-3 py-0.5">
      <span className="min-w-0 flex-1 text-xs select-text">{texto}</span>
      <div className="flex w-56 shrink-0 justify-end">
        {importe != null && (
          /* Dos caracteres de margen: con el ancho justo, «2.655,80 €» se veía cortado por la izquierda (09/12/2026). */
          /* Sin el signo € (10/12/2026, petición del usuario): solo el número; el % sí se ve. */
          <span style={{ width: anchoCampo({ formato: 'importe' }, `${importe}${unidad === '%' ? ' %' : ''}  `) }}
            className={`${CLASE_INPUT} max-w-full py-1 text-right font-mono select-text`}>{importe}{unidad === '%' ? ' %' : ''}</span>
        )}
      </div>
      <span className="flex w-[8.5rem] shrink-0 items-center gap-1">
        {importe != null && (
          <span className="inline-flex items-center gap-1 rounded-md border border-current px-2 py-1 text-[11px] font-black uppercase tracking-widest"
            title={t('calculado_auto', 'Calculado automáticamente')}>
            <span className="inline-block w-[15px]" /><span>{t('auto', 'Auto')}</span>
          </span>
        )}
      </span>
      <span className="inline-block w-5 shrink-0" />
    </div>
  );
}

/**
 * Reducción por alquiler de vivienda, art. 23.2 de la Ley del IRPF (17/12/2026, petición del usuario): debajo de la
 * casilla 0150, las opciones del Manual práctico de Renta de la AEAT. Se escribe qué parte del rendimiento neto va a
 * cada porcentaje (tienen que sumar 100 %), se ve el resultado al momento y «Guardar» lo deja para el piso y el año
 * (clave R232 en im_irpf_info); entonces la 0150 se calcula con ese reparto.
 */
const TIPOS_232 = [90, 70, 60, 50];
function Reduccion232({ c, t, guardando, onGuardar }) {
  const r = c.reduccion232;
  // Lo guardado ahora (cambia tras cada guardado; el componente no se vuelve a montar, así no se pierde el foco).
  const inicial = Object.fromEntries(TIPOS_232.map((k) => [k, String(r.reparto?.[k] ?? 0).replace('.', ',')]));
  const [partes, setPartes] = useState(inicial);
  const num = (x) => textoAImporte(x) ?? 0;
  const suma = Math.round(TIPOS_232.reduce((a, k) => a + num(partes[k]), 0) * 100) / 100;
  const neto = Number(r.neto) || 0;
  const pct = TIPOS_232.reduce((a, k) => a + (k * num(partes[k])) / 100, 0);
  // Como Renta Web: al céntimo, y el medio céntimo exacto hacia abajo (igual que el servidor).
  const resultado = r.aplicable ? Math.round(neto * pct - 1e-6) / 100 : 0;
  const cambiado = TIPOS_232.some((k) => num(partes[k]) !== num(inicial[k]));
  const bloqueada = guardando || c.revisada;
  // Sin botón (17/12/2026, petición del usuario): al salir de un campo (Tab, Intro o clic fuera), si las partes suman
  // 100 % y algo ha cambiado, se guarda y la 0150 se recalcula.
  const aplicar = () => { if (!c.revisada && cambiado && Math.abs(suma - 100) <= 0.01) onGuardar(TIPOS_232.map((k) => `${k}:${num(partes[k])}`).join(';')); };
  const OPC = {
    90: [t('r232_90_t', '90 % · Nuevo contrato en zona tensionada con rebaja de la renta'),
      t('r232_90_d', 'El mismo arrendador firma un nuevo contrato de una vivienda en zona de mercado residencial tensionado y la renta inicial es más de un 5 % inferior a la última del contrato anterior (tras su actualización anual).')],
    70: [t('r232_70_t', '70 % · Primer alquiler a jóvenes en zona tensionada, o vivienda social'),
      t('r232_70_d', 'Si no se cumple lo anterior: primera vez que el arrendador alquila la vivienda, en zona tensionada, a inquilinos de 18 a 35 años (con varios inquilinos, solo la parte de los que tienen esa edad). O arrendada a una Administración pública o entidad sin ánimo de lucro para vivienda social o personas vulnerables.')],
    60: [t('r232_60_t', '60 % · Vivienda rehabilitada, o contrato anterior al 26/05/2023'),
      t('r232_60_d', 'Si no se cumple lo anterior: obras de rehabilitación terminadas en los dos años anteriores a la fecha del contrato. También el 60 % se aplica a los contratos firmados antes del 26/05/2023.')],
    50: [t('r232_50_t', '50 % · En cualquier otro caso'), t('r232_50_d', 'Regla general para contratos de vivienda firmados desde el 26/05/2023.')],
  };
  return (
    <div className="mt-1 space-y-3 py-2">
      <p className="text-sm font-black select-text">{t('r232_titulo', 'Opciones de la AEAT para calcular la reducción (art. 23.2 de la Ley del IRPF)')}</p>
      <p className="text-xs font-bold select-text">{t('r232_ayuda', 'Escribe qué parte del rendimiento neto va a cada porcentaje (en total, 100 %). Si todos los contratos del año cumplen lo mismo, pon 100 en esa opción. Si cada habitación o contrato es distinto, reparte según su parte de los ingresos. No se aplica a alquileres de temporada ni turísticos.')}</p>
      {TIPOS_232.map((k) => (
        <div key={k} className="flex flex-nowrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-black select-text">{OPC[k][0]}</p>
            <p className="text-xs select-text">{OPC[k][1]}</p>
          </div>
          <label className="flex shrink-0 items-center gap-1 pt-1 text-sm font-bold">
            <input inputMode="decimal" value={partes[k]} disabled={c.revisada} aria-label={`${t('r232_parte', 'Parte del rendimiento al')} ${k} %`}
              onChange={(e) => setPartes((x) => ({ ...x, [k]: e.target.value.replace(/[^\d,.]/g, '') }))}
              onBlur={aplicar} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
              style={{ width: '7ch' }} className={`${CLASE_INPUT} py-1 text-right font-mono`} />
            <span>%</span>
          </label>
          <span className="w-28 shrink-0 pt-2 text-right font-mono text-sm select-text">{formatImporte(Math.round(neto * num(partes[k]) * k / 100) / 100, '€')}</span>
        </div>
      ))}
      <div className={`flex flex-wrap items-center gap-4 border-t-2 border-current pt-2 text-sm font-black select-text ${Math.abs(suma - 100) > 0.01 ? 'text-destructive' : ''}`}>
        <span>{t('r232_suma', 'Suma')}: {suma.toLocaleString('es-ES')} %</span>
        <span>{t('r232_neto', 'Rendimiento neto (0149)')}: {formatImporte(neto, '€')}</span>
        <span>{t('r232_pct', 'Reducción media')}: {pct.toLocaleString('es-ES', { maximumFractionDigits: 2 })} %</span>
        <span>{t('r232_resultado', 'Resultado (0150)')}: {formatImporte(resultado, '€')}</span>
      </div>
      {!r.aplicable && <p className="text-xs font-black select-text">⚠ {t('r232_no_aplica', 'Ahora no se aplica: hace falta la marca de la 0100 y un rendimiento neto positivo.')}</p>}
      {Math.abs(suma - 100) > 0.01 && <p className="text-xs font-black select-text">⚠ {t('r232_suma_100', 'Las partes tienen que sumar 100 %.')}</p>}
      <p className="text-xs font-bold select-text">{guardando ? t('r232_guardando', 'Aplicando a la 0150…') : t('r232_auto', 'Se aplica a la 0150 al salir de cada campo, cuando las partes suman 100 %.')}</p>
      {r.guardado && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={bloqueada} onClick={() => { setPartes({ 90: '0', 70: '0', 60: '0', 50: '100' }); onGuardar(null); }}>{t('r232_quitar', 'Volver al 50 %')}</Button>
        </div>
      )}
      {c.revisada && <p className="text-xs font-bold select-text">{t('bloqueada_ok', 'Dada por buena: quita el OK para cambiarla')}</p>}
    </div>
  );
}

/**
 * Parte de la casilla 0103 (09/12/2026, petición del usuario): reparación o intereses, de años anteriores o del año
 * anterior. Se escribe como una casilla (importe con marco, «Auto»/«Manual» y ↺); con el OK de la 0103, bloqueada.
 */
function LineaParte({ x, madre, t, onGuardar, guardando }) {
  const c = { codigo: x.codigo, etiqueta: x.etiqueta, formato: 'importe', valor: x.valor, revisada: madre.revisada };
  const bloqueo = madre.revisada ? t('bloqueada_ok_0103', 'La 0103 está dada por buena: quítale el OK para cambiar sus partes') : undefined;
  return (
    <div className="flex flex-nowrap items-center gap-3 py-0.5">
      <span className="min-w-0 flex-1 text-xs select-text" title={x.origen || undefined}>{x.etiqueta}</span>
      <span className="flex w-56 shrink-0 justify-end" title={bloqueo}>
        <CampoDato key={`${x.codigo}-${x.valor ?? ''}-${madre.revisada ? 'ok' : ''}`} c={c} onGuardar={onGuardar} disabled={guardando || madre.revisada} />
      </span>
      <span className="flex w-[8.5rem] shrink-0 items-center gap-1">
        <span title={x.origen || undefined}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-black uppercase tracking-widest ${x.manual ? 'border-success-border bg-success-border text-black' : 'border-current'}`}>
          <span className="inline-block w-[15px]" /><span>{x.manual ? t('manual', 'Manual') : t('auto', 'Auto')}</span>
        </span>
        {x.manual && <BotonFila icono={<RotateCcw size={16} />} titulo={bloqueo || `${t('restaurar', 'Volver al valor automático')}: ${x.etiqueta}`} onClick={() => onGuardar(null)} disabled={guardando || madre.revisada} />}
      </span>
      <span className="inline-block w-5 shrink-0" />
    </div>
  );
}

// NIF de los arrendatarios en pestañas (21/12/2026, petición del usuario): en vez de 18 filas (NIF y «de otro país»
// de los arrendatarios 1 a 9), un solo bloque con una pestaña por arrendatario. Se ven las pestañas con NIF y, en
// Datos, una más vacía para añadir el siguiente.
const PARES_NIF = [['0091', '0092'], ['0094', '0095'], ['0097', '0098'], ['N4', 'P4'], ['N5', 'P5'], ['N6', 'P6'], ['N7', 'P7'], ['N8', 'P8'], ['N9', 'P9']];
const CODIGOS_NIF = new Set(PARES_NIF.flat());
function agruparNif(lista) {
  const pares = PARES_NIF.map(([n, p], i) => ({ n: i + 1, nif: lista.find((c) => c.codigo === n), pais: lista.find((c) => c.codigo === p) }))
    .filter((x) => x.nif || x.pais);
  if (!pares.length) return lista;
  const salida = [];
  let puesto = false;
  for (const c of lista) {
    if (!CODIGOS_NIF.has(c.codigo)) { salida.push(c); continue; }
    if (!puesto) { salida.push({ codigo: 'grupo-nif', grupoNif: true, pares }); puesto = true; }
  }
  return salida;
}

function PestanasNif({ g, t, render, soloConValor = false }) {
  const tiene = (x) => String(x.nif?.valor ?? '').trim() !== '';
  const ultimo = Math.max(0, ...g.pares.filter(tiene).map((x) => x.n));
  const visibles = g.pares.filter((x) => x.n <= Math.max(1, soloConValor ? ultimo : ultimo + 1));
  const [activa, setActiva] = useState(1);
  const sel = visibles.find((x) => x.n === activa) || visibles[0];
  const nombre = (x) => `${t('arrendatario', 'Arrendatario')} ${x.n}`;
  return (
    <div className="py-2">
      <div role="tablist" aria-label={t('arrendatarios_nif', 'NIF de los arrendatarios')} className="flex flex-wrap gap-1 border-b-2 border-current">
        {visibles.map((x) => {
          const aviso = [x.nif, x.pais].some((c) => c && c.tipo === 'dato' && c.falta && !c.revisada);
          const etiqueta = `${nombre(x)}${tiene(x) ? `: ${x.nif.valor}` : ''}`;
          return (
            <button key={x.n} type="button" role="tab" aria-selected={x.n === sel.n} onClick={() => setActiva(x.n)}
              title={etiqueta} aria-label={etiqueta}
              className={`-mb-0.5 border-2 px-3 py-1 text-xs font-black uppercase tracking-widest ${x.n === sel.n ? 'border-current border-b-transparent' : 'border-transparent hover:bg-surface-hover'}`}>
              {aviso ? '⚠ ' : ''}{nombre(x)}{tiene(x) ? <Check size={13} className="ml-1 inline align-[-2px]" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" aria-label={nombre(sel)} className="border-2 border-t-0 border-current px-2">{[sel.nif, sel.pais].filter(Boolean).map((c) => render(c))}</div>
    </div>
  );
}

function CampoDato({ c, onGuardar, disabled }) {
  // Importes con punto de millares (7.033,86; 1.250.000,00) (08/12/2026, petición del usuario).
  const inicial = c.valor == null || c.valor === '' ? '' : (c.formato === 'importe' ? mostrar(c) : c.formato === 'pct' ? String(c.valor).replace('.', ',') : String(c.valor));
  const [valor, setValor] = useState(inicial);
  // Los números se guardan como número de verdad (26/12/2026): «7.033,86» → «7033.86», «1929,0901» → «1929.0901».
  const numerica = ['importe', 'pct', 'entero'].includes(c.formato);
  const normalizar = (v) => {
    const x = v.trim().replace(/\s/g, '');
    if (!numerica || x === '-') return x;
    const n = textoAImporte(x);
    return n == null ? x : String(n);
  };
  const guardar = () => { if (valor !== inicial) onGuardar(valor.trim() === '' ? null : normalizar(valor)); };
  // Ancho justo para lo que cabe en la casilla (08/12/2026, petición del usuario), a la derecha de su columna.
  const ancho = anchoCampo(c, valor);
  return (
    <input value={valor} disabled={disabled} onChange={(e) => setValor(e.target.value)} onBlur={guardar} inputMode={numerica ? 'decimal' : undefined}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardar(); } }}
      type={c.formato === 'fecha' ? 'date' : 'text'} aria-label={c.etiqueta}
      style={{ width: ancho }} className={`${CLASE_INPUT} max-w-full py-1 text-right font-mono ${c.revisada ? 'bloqueada-ok' : ''}`} />
  );
}

export default function IrpfInmueble({ piso, anio, vista, onAnio }) {
  const { t } = useTmTr('DocumentosIrpf');
  const [titular, setTitular] = useState(() => { try { return localStorage.getItem('irpf.titular') || ''; } catch { return ''; } });
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(null);   // { codigo, valor }
  const [guardando, setGuardando] = useState(false);
  const [abiertas, setAbiertas] = useState(() => new Set());   // casillas desplegadas
  const [cargaPdf, setCargaPdf] = useState(false);   // popup para adjuntar el PDF (arrastrar o elegir, 15/12/2026)
  const [presentando, setPresentando] = useState(null);         // fecha mientras se guarda como presentada
  const [cerradas, setCerradas] = useState(() => new Set());     // secciones plegadas
  const [explicar, setExplicar] = useState(null);               // casilla del popup «i»
  const alternarSeccion = (id) => setCerradas((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const alternar = (codigo) => setAbiertas((a) => { const n = new Set(a); if (n.has(codigo)) n.delete(codigo); else n.add(codigo); return n; });

  // Llamada a la API que devuelve el formulario entero.
  const enviar = async (ruta, opciones) => {
    setGuardando(true); setError('');
    try {
      const r = await apiFetch(ruta, { headers: { ...authHeaders(), 'Content-Type': 'application/json' }, ...opciones });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setDatos(b.data);
      return true;
    } catch (e) { setError(e.message); return false; }
    finally { setGuardando(false); }
  };
  const base = () => ({ propiedad_id: Number(piso), titular_id: datos.titular_id, anio });
  // Pestaña Datos: guarda un dato del piso y el año (null = volver al automático).
  // El servidor guarda los datos del piso y el año (usos…) en im_irpf_info y el resto, del titular, en im_irpf.
  const guardarDato = (casilla, valor) => enviar('/fiscal/irpf-inmueble', { method: 'PUT', body: JSON.stringify({ ...base(), casilla, valor }) });
  const revisarCasilla = (casilla, revisada) => enviar('/fiscal/irpf-inmueble/revisar', { method: 'POST', body: JSON.stringify({ ...base(), casilla, revisada }) });
  const presentar = async () => { if (await enviar('/fiscal/irpf-inmueble/presentar', { method: 'POST', body: JSON.stringify({ ...base(), fecha: presentando }) })) setPresentando(null); };
  const quitarPresentada = () => enviar(`/fiscal/irpf-inmueble/presentar?propiedad_id=${piso}&titular_id=${datos.titular_id}&anio=${anio}`, { method: 'DELETE' });
  // PDF: se sube a los documentos del piso (tipo «Declaración IRPF») y se enlaza con la presentada.
  const subirPdf = async (fichero) => {
    if (!fichero) return;
    if (!/\.pdf$/i.test(fichero.name) && fichero.type !== 'application/pdf') { setError('Solo se admiten ficheros PDF.'); return; }
    setGuardando(true); setError('');
    try {
      const rc = await apiFetch('/files/categorias?objeto=im_property', { headers: authHeaders() });
      const cat = ((await rc.json()).data || []).find((c) => c.codigo === 'DECLARACION_IRPF');
      if (!cat) throw new Error('Falta el tipo de documento «Declaración IRPF»: reinicia el servidor para aplicar la migración.');
      const fd = new FormData();
      fd.append('archivo', fichero); fd.append('objeto_tabla', 'im_property'); fd.append('objeto_id', String(piso));
      fd.append('categoria_id', String(cat.id)); fd.append('ejercicio', String(anio));
      const r = await apiFetch('/files', { method: 'POST', headers: authHeaders(), body: fd });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setGuardando(false);
      await enviar('/fiscal/irpf-inmueble/pdf', { method: 'PUT', body: JSON.stringify({ ...base(), archivo_id: b.data?.id }) });
    } catch (e) { setError(e.message); setGuardando(false); }
  };
  const bajarPdf = async () => {
    try {
      const r = await apiFetch(`/files/${datos.presentada.archivo_id}/descarga`, { headers: authHeaders() });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      const a = document.createElement('a'); a.href = b.data.url; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { setError(e.message); }
  };

  const cargar = useCallback(async () => {
    if (!piso) return;
    setCargando(true); setError('');
    try {
      const r = await apiFetch(`/fiscal/irpf-inmueble?propiedad_id=${piso}&anio=${anio}${titular ? `&titular_id=${titular}` : ''}`, { headers: authHeaders() });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setDatos(b.data);
    } catch (e) { setDatos(null); setError(e.message); }
    finally { setCargando(false); }
  }, [piso, anio, titular]);
  // PDA de una factura (10/12/2026; casilla 0112): '1' proporcional a los días, '0' entero. Después se recarga el formulario.
  const cambiarPda = async (archivoId, v) => {
    setGuardando(true); setError('');
    try {
      const r = await apiFetch(`/propiedades/${piso}/facturas/${archivoId}/pda`, { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ pda: Number(v) }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
    } catch (e) { setError(e.message); }
    finally { setGuardando(false); }
    await cargar();
  };
  useEffect(() => { cargar(); }, [cargar]);

  const cambiarTitular = (v) => { setTitular(String(v)); try { localStorage.setItem('irpf.titular', String(v)); } catch { /* sin almacenamiento */ } };

  const guardar = async (codigo, valor) => {
    setGuardando(true); setError('');
    try {
      const r = await apiFetch('/fiscal/irpf-inmueble', {
        method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ propiedad_id: Number(piso), titular_id: datos.titular_id, anio, casilla: codigo, valor }),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setDatos(b.data); setEditando(null);
    } catch (e) { setError(e.message); }
    finally { setGuardando(false); }
  };

  if (cargando && !datos) return <p className="py-10 text-center text-xs font-bold uppercase tracking-widest">{t('cargando', 'Cargando…')}</p>;

  // Cabecera de todas las pestañas (07/12/2026): «Titular: Nombre · MR · 1.MIQUEL ROMEU · 2025», todo del mismo tamaño.
  const cabecera = datos ? (
    <div className="flex items-center gap-3 whitespace-nowrap text-xl font-black">
      {datos.titulares?.length > 0 && (
        <>
          <span className="shrink-0 select-text">{t('titular', 'Titular')}:</span>
          {/* Una sola línea (07/12/2026): el selector, de ancho para unos 8 caracteres */}
          <div className="w-40 shrink-0">
            <SelectLista value={String(datos.titular_id || '')} onChange={cambiarTitular} ariaLabel={t('titular', 'Titular')}
              className={`${CLASE_INPUT} py-1 text-xl font-black`}
              opciones={datos.titulares.map((x) => ({ value: String(x.id), label: x.nombre }))} />
          </div>
        </>
      )}
      <span className="min-w-0 truncate select-text">· {datos.propiedad.codigo} · {datos.propiedad.nombre} · {datos.anio}</span>
    </div>
  ) : null;

  const porCodigo = Object.fromEntries((datos?.casillas || []).map((c) => [c.codigo, c]));
  // Casillas cuyo detalle ya está en Cálculos (09/12/2026, petición del usuario): en Datos, sin flecha ni detalle.
  const enCalculos = new Set();
  for (const ap of [...(datos?.hoja || []), ...(datos ? apartadosAmort(datos.amortizaciones, t, (datos.hoja || [])[0]?.porcentaje) : [])]) {
    if (ap.tipo === 'alquileres') { enCalculos.add('0101'); enCalculos.add('0102'); }
    if (ap.tipo === 'intereses') enCalculos.add('0105');
    for (const f of ap.filas || []) separarCasillas(f.concepto).casillas.forEach((k) => enCalculos.add(k));
  }
  // 0150 (17/12/2026): siempre con flecha, para las opciones de la AEAT de la reducción.
  const conDetalle = (c) => Boolean(c.reduccion232) || c.partes?.length > 0 || (c.detalle?.length > 0 && !enCalculos.has(c.codigo));
  const hoy = new Date().toISOString().slice(0, 10);

  // Barra de la declaración presentada (solo en Formulario).
  const barraPresentada = datos?.casillas?.length ? (
    <div className="flex flex-wrap items-center gap-3">
      {datos.presentada ? (
        <>
          <span className="inline-flex items-center gap-2 text-sm font-black select-text"><Stamp size={16} />{t('presentada_el', 'Presentada el {f}').replace('{f}', fechaEs(datos.presentada.fecha))}</span>
          {datos.presentada.archivo_id ? (
            <Button variant="secondary" size="sm" leftIcon={<Download size={14} />} onClick={bajarPdf}>{t('ver_pdf', 'Descargar el PDF de la declaración')}</Button>
          ) : (
            <Button variant="secondary" size="sm" leftIcon={<Upload size={14} />} onClick={() => setCargaPdf(true)} disabled={guardando}>{t('subir_pdf', 'Adjuntar el PDF de la declaración')}</Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setPresentando(datos.presentada.fecha)} disabled={guardando}>{t('presentar', 'Guardar como presentada')}</Button>
          <Button variant="secondary" size="sm" onClick={quitarPresentada} disabled={guardando}>{t('quitar_presentada', 'Quitar la marca de presentada')}</Button>
          {cargaPdf && (
            <VentanaCarga titulo={t('subir_pdf', 'Adjuntar el PDF de la declaración')} accept="application/pdf,.pdf"
              textoPrincipal={t('arrastra_pdf', 'Arrastra aquí el PDF de la declaración')}
              onCargar={subirPdf} onCerrar={() => setCargaPdf(false)} />
          )}
        </>
      ) : (
        presentando == null && <Button size="sm" leftIcon={<Stamp size={14} />} onClick={() => setPresentando(hoy)}>{t('presentar', 'Guardar como presentada')}</Button>
      )}
      {presentando != null && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); presentar(); }}>
          <label className="flex items-center gap-2 text-xs font-black uppercase tracking-widest">{t('fecha_presentacion', 'Fecha de presentación')}
            <input type="date" value={presentando} onChange={(e) => setPresentando(e.target.value)} className={`${CLASE_INPUT} w-44 py-1`} required />
          </label>
          <Button type="submit" size="sm" loading={guardando}>{t('guardar', 'Guardar')}</Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setPresentando(null)}>{t('cancelar_presentar', 'Cancelar')}</Button>
          <span className="w-full text-xs font-bold select-text">{t('presentar_ayuda', 'Se guardan todas las casillas tal como están ahora. Si después cambia algún dato, se marcará la casilla.')}</span>
        </form>
      )}
    </div>
  ) : null;

  const avisos = datos?.avisos?.length ? (
    <Panel className="p-4">
      <h3 className="mb-2 text-xs font-black uppercase tracking-widest">{t('avisos', 'Avisos')}</h3>
      <ul className="list-disc space-y-1 pl-5 text-sm font-bold select-text">{datos.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
    </Panel>
  ) : null;

  return (
    <div className="space-y-5 pt-4">
      {cabecera}
      {/* Comentarios (08/12/2026, petición del usuario): al principio de Resultado, por piso, titular y año */}
      {vista === 'resultado' && datos?.casillas?.length > 0 && (
        <Comentarios key={`${datos.propiedad.id}-${datos.anio}-${datos.titular_id}`} nota={datos.nota} t={t}
          onGuardar={async (texto) => {
            const r = await apiFetch('/fiscal/irpf-inmueble/nota', { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ propiedad_id: datos.propiedad.id, titular_id: datos.titular_id, anio: datos.anio, texto }) });
            const b = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
            setDatos((d) => ({ ...d, nota: b.data }));
            return b.data;
          }} />
      )}
      {vista === 'resultado' && barraPresentada}
      <AvisoError>{error}</AvisoError>

      {datos && vista === 'resultado' && (
        <Panel className="overflow-hidden">
          <div className="divide-y divide-current/20 px-4 pb-4">
            {/* Secciones de Renta Web (05/12/2026): cada una se ve solo si su uso está marcado (p. ej. Arrendamiento, 0075) y se pliega con la flecha */}
            {(datos.secciones || [{ id: 'todo', titulo: '', activa: true }]).filter((sec) => sec.activa).map((sec) => (
              <div key={sec.id}>
                {sec.titulo && (
                  <button type="button" onClick={() => alternarSeccion(sec.id)} aria-expanded={!cerradas.has(sec.id)}
                    className="mt-3 flex w-full items-center gap-2 border-b-2 border-current py-2 text-left text-sm font-black uppercase tracking-widest">
                    {cerradas.has(sec.id) ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    <span className="select-text">{sec.titulo}</span>
                    {sec.uso && <span className="ml-1 border border-current px-1 font-mono text-xs">{sec.uso}</span>}
                  </button>
                )}
                {!cerradas.has(sec.id) && agruparNif(datos.casillas.filter((c) => (sec.id === 'todo' || c.seccion === sec.id))).map(function filaResultado(c) { if (c.grupoNif) return <PestanasNif key={c.codigo} g={c} t={t} render={filaResultado} soloConValor />; return (
              // Orden de la fila (05/12/2026, petición del usuario): botones · casilla · importe · descripción.
              <div key={c.codigo} className="py-1.5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex w-14 shrink-0 items-center gap-1">
                    {/* Casilla calculada (05/12/2026): la calculadora, primer icono */}
                    {c.tipo === 'calculo' ? <Calculator size={15} className="shrink-0" aria-label={t('calculada', 'Calculada')} /> : <span className="inline-block w-[15px]" />}
                    {/* Casilla con subcasillas (05/12/2026): «>» cerrada, «v» abierta */}
                    {(c.componentes?.length || c.detalle?.length) ? (
                      <BotonFila icono={abiertas.has(c.codigo) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        titulo={`${abiertas.has(c.codigo) ? t('plegar', 'Ocultar') : t('desplegar', 'Ver las casillas que se usan')}: ${c.codigo}`} onClick={() => alternar(c.codigo)} />
                    ) : <span className="inline-block w-[23px]" />}
                  </span>
                  <span className="w-14 shrink-0 border border-current px-1 text-center font-mono text-xs font-black select-text" title={t('casilla', 'Casilla')}>{/^[NP]\d$/.test(c.codigo) ? '\u00a0' : c.codigo}</span>
                  {/* Resultado (07/12/2026): solo lectura; los datos se cambian en la pestaña Datos */}
                  {editando?.codigo === c.codigo ? (
                    <form className="flex shrink-0 items-center gap-1" onSubmit={(e) => { e.preventDefault(); guardar(c.codigo, editando.valor); }}>
                      <input autoFocus value={editando.valor} onChange={(e) => setEditando({ ...editando, valor: e.target.value })}
                        inputMode={['importe', 'pct', 'entero'].includes(c.formato) ? 'decimal' : undefined}
                        type={c.formato === 'fecha' ? 'date' : 'text'} className={`${CLASE_INPUT} w-56 py-1 text-right font-mono`} aria-label={c.etiqueta} />
                      <BotonFila icono={<Check size={15} />} titulo={t('guardar', 'Guardar')} type="submit" disabled={guardando} />
                      <BotonFila icono={<X size={15} />} titulo={t('cancelar', 'Cancelar')} onClick={() => setEditando(null)} />
                    </form>
                  ) : (
                    <span className={`w-44 shrink-0 text-right font-mono text-base select-text ${c.formato === 'texto' && String(c.valor || '').length > 18 ? 'w-auto min-w-44' : ''} ${c.manual ? 'font-black underline' : 'font-bold'}`}>{mostrar(c) || '—'}</span>
                  )}
                  <span className="min-w-0 flex-1 text-sm select-text">
                    {c.etiqueta}
                    {/* «i» (07/12/2026): de dónde se obtiene el valor */}
                    <button type="button" onClick={() => setExplicar(c)} title={`${t('de_donde', 'De dónde se obtiene')}: ${c.codigo}`} aria-label={`${t('de_donde', 'De dónde se obtiene')}: ${c.etiqueta}`}
                      className="ml-2 inline-flex align-middle rounded-full hover:bg-surface-hover"><Info size={20} /></button>
                    {c.por_confirmar && <span className="ml-2 text-xs font-black uppercase">({t('por_confirmar', 'Casilla por confirmar')})</span>}
                    {c.cambiada && (
                      <span className="mt-0.5 block text-xs font-black">⚠ {t('cambiada', 'Ha cambiado desde que se presentó: entonces {v}').replace('{v}', mostrar({ ...c, valor: c.presentado }) || '—')}</span>
                    )}
                  </span>
                </div>
                {/* Desglose, como en Renta Web: solo las casillas que usa o el detalle del dato (la fórmula, en Cálculos) */}
                {abiertas.has(c.codigo) && (
                  <div className="mt-1 ml-[4.25rem] space-y-0.5 border-l-2 border-current pl-3">
                    {(c.componentes || []).map((k) => porCodigo[k]).filter(Boolean).map((x) => (
                      <div key={x.codigo} className="flex flex-wrap items-center gap-3 text-sm">
                        {/* Subcasilla (05/12/2026): marco doble y amarillo del tema (--color-warning-border) */}
                        <span className="w-14 shrink-0 border-2 border-warning-border px-1 text-center font-mono text-xs font-black select-text">{x.codigo}</span>
                        <span className="w-44 shrink-0 text-right font-mono font-bold select-text">{mostrar(x) || '—'}</span>
                        <span className="min-w-0 flex-1 select-text">{x.etiqueta}</span>
                      </div>
                    ))}
                    {(c.detalle || []).map((d) => <p key={d} className="font-mono text-xs select-text">· {d}</p>)}
                  </div>
                )}
              </div>
                ); })}
              </div>
            ))}
            {!datos.casillas.length && <p className="p-4 text-center text-sm font-bold">{(datos.avisos || [])[0]}</p>}
          </div>
        </Panel>
      )}

      {/* Pestaña Casillas (11/12/2026, petición del usuario): para cada casilla, los documentos que suman en ella, con su
          carpeta, de dónde sale la casilla (su carpeta o la propia de la factura), el importe y lo que suma para este titular. */}
      {datos && vista === 'casillas' && (() => {
        const docs = datos.casillas_docs || [];
        if (!docs.length) return <Panel className="p-4"><p className="text-sm font-bold">{t('casillas_sin_docs', 'No hay facturas de gastos de este año en ninguna casilla.')}</p></Panel>;
        const grupos = new Map();
        for (const d of docs) { const k = d.casilla || 'SIN'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(d); }
        const orden = [...grupos.keys()].sort((a, b) => (a === 'SIN' ? 1 : b === 'SIN' ? -1 : a.localeCompare(b)));
        const casilla = (k) => (datos.casillas || []).find((c) => c.codigo === k);
        const origenTxt = (o) => ({ propia: t('casillas_origen_propia', 'Propia de la factura'), carpeta: t('casillas_origen_carpeta', 'De su carpeta'), amortizacion: t('casillas_origen_amort', 'Amortización') }[o] || o);
        const fecha = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');
        return (
          <div className="space-y-4">
            <p className="text-sm font-bold select-text">{t('casillas_ayuda', 'Cada documento, en la casilla donde suma. la columna con el nombre del titular es lo que le aporta (su parte) y «Total», el importe de la factura; en las casillas PDA la declaración aplica después los días alquilados, y en la 0105 y la 0106 el tope de ingresos.')}</p>
            {orden.map((k) => {
              const lista = grupos.get(k);
              const c = k === 'SIN' ? null : casilla(k);
              const suma = lista.reduce((a, d) => a + Number(d.su_parte || 0), 0);
              const sumaTotal = lista.reduce((a, d) => a + Number(d.importe || 0), 0);
              return (
                <Panel key={k} className="overflow-hidden">
                  <div className="flex flex-wrap items-baseline gap-3 border-b border-border px-4 py-2">
                    <span className="font-mono text-sm font-black">{k === 'SIN' ? '—' : k}</span>
                    <span className="flex-1 text-sm font-black select-text">{k === 'SIN' ? t('casillas_sin_casilla', 'Sin casilla: no suman en el IRPF (ponlas a mano o elige su casilla)') : (c?.etiqueta || k)}</span>
                    {c && <span className="text-xs font-bold select-text">{t('casillas_valor', 'En la declaración')}: <span className="font-mono">{c.valor != null && c.valor !== '' ? formatImporte(c.valor, '') : '—'}</span></span>}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead><tr className="bg-table-header text-on-table-header font-black uppercase tracking-widest">
                        {/* Orden (12/12/2026, petición del usuario): documento, su parte (nombre del titular), total y el resto. */}
                        <th className="px-4 py-1">{t('casillas_col_doc', 'Documento')}</th>
                        <th className="px-2 py-1 text-right">{(datos.titulares || []).find((x) => x.id === datos.titular_id)?.nombre || t('casillas_col_suma', 'Su parte')}</th>
                        <th className="px-2 py-1 text-right">{t('casillas_col_total', 'Total')}</th>
                        <th className="px-2 py-1">{t('casillas_col_carpeta', 'Carpeta')}</th>
                        <th className="px-2 py-1">{t('casillas_col_origen', 'Casilla de')}</th><th className="px-4 py-1">{t('casillas_col_fecha', 'Fecha')}</th>
                      </tr></thead>
                      <tbody>
                        {lista.map((d) => (
                          <tr key={`${k}-${d.archivo_id}`} className="bg-table-row text-on-table-row border-t border-border select-text">
                            <td className="px-4 py-1 font-bold">{d.nombre}{d.nota ? <span className="block font-normal">{d.nota}</span> : null}</td>
                            <td className="px-2 py-1 text-right font-mono font-black">{formatImporte(d.su_parte, '')}</td>
                            <td className="px-2 py-1 text-right font-mono">{formatImporte(d.importe, '')}</td>
                            <td className="px-2 py-1">{d.carpeta || ''}</td>
                            <td className="px-2 py-1">{origenTxt(d.origen)}</td>
                            <td className="px-4 py-1 font-mono">{fecha(d.fecha)}</td>
                          </tr>
                        ))}
                        <tr className="bg-table-row text-on-table-row border-t-2 border-current font-black">
                          <td className="px-4 py-1">{t('casillas_total', 'Total')} ({lista.length})</td>
                          <td className="px-2 py-1 text-right font-mono">{formatImporte(suma, '')}</td>
                          <td className="px-2 py-1 text-right font-mono">{formatImporte(sumaTotal, '')}</td>
                          <td className="px-4 py-1" colSpan={3} />
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </Panel>
              );
            })}
          </div>
        );
      })()}
      {datos && vista === 'calculos' && (
        <>
          {/* Hoja de cálculo por apartados (08/12/2026, petición del usuario; como su hoja Excel). Apartado 1: valor de adquisición. */}
          {/* Amortizaciones (08/12/2026): en filas, como apartados de la misma hoja; cada apartado se oculta con su flecha. */}
          {[...(datos.hoja || []), ...apartadosAmort(datos.amortizaciones, t, (datos.hoja || [])[0]?.porcentaje)].map((ap, n) => <HojaApartado key={ap.id} ap={ap} n={n + 1} titular={(datos.titulares || []).find((x) => x.id === datos.titular_id)?.nombre} t={t} onAnio={onAnio}
            onFinContrato={guardando ? undefined : (contratoId, fecha) => enviar('/fiscal/irpf-inmueble/fin-contrato', { method: 'PUT', body: JSON.stringify({ ...base(), contrato_id: contratoId, fecha }) })} />)}
        </>
      )}
      {/* Servidor sin reiniciar (07/12/2026): sin «secciones» el backend es de una versión anterior */}
      {datos && datos.casillas?.length > 0 && !datos.secciones && (
        <AvisoError>{t('reiniciar_servidor', 'El servidor tiene una versión anterior de la Declaración IRPF: reinícialo con A-RESTART+IA++++.bat para ver los datos.')}</AvisoError>
      )}
      {/* Pestaña Datos (07/12/2026): la información del inmueble en el año, como en Renta Web */}
      {datos && vista === 'datos' && datos.casillas?.length > 0 && (
        <Panel className="overflow-hidden">
          <div className="pb-4 pl-4 pr-2">
            <p className="pt-3 text-sm font-bold select-text">{t('datos_ayuda2', 'Las casillas que se rellenan en Renta Web, ya con los datos que hay. Las de número amarillo se pueden cambiar; las demás se calculan. Según los usos marcados salen unas secciones u otras, y todo lo que cambies aquí cambia el Resultado.')}</p>
            <p className="text-sm font-bold select-text">{t('datos_pda', 'PDA: proporcional a los días de alquiler.')}</p>
            {/* «PDA según caso» (10/12/2026): la proporción depende del gasto; se explica en la «i» */}
            <p className="text-sm font-bold select-text">{t('datos_pda_depende', 'PDA según caso: según el tipo de gasto (anual o puntual); lo explica la «i» de la casilla.')}</p>
            {(() => {
              const activas = new Set((datos.secciones || []).filter((x) => x.activa).map((x) => x.id));
              const ed = datos.casillas.filter((c) => c.tipo === 'dato' && activas.has(c.seccion));
              const pend = ed.filter((c) => c.falta && !c.revisada).length;
              const rev = ed.filter((c) => c.revisada).length;
              return (
                <p className="mt-2 flex flex-wrap gap-4 text-sm font-black select-text">
                  <span className="border-l-4 border-l-warning-border pl-2">{t('pendientes_repasar', 'Por repasar')}: {pend}</span>
                  <span className="border-l-4 border-l-success-border pl-2">{t('repasadas', 'Repasadas')}: {rev}</span>
                </p>
              );
            })()}
            {(datos.secciones || []).filter((sec) => sec.activa && datos.casillas.some((c) => c.seccion === sec.id)).map((sec) => (
              <div key={sec.id}>
                <h3 className="mt-4 border-b-2 border-current py-2 text-sm font-black uppercase tracking-widest select-text">{sec.titulo}</h3>
                {agruparNif(datos.casillas.filter((c) => c.seccion === sec.id)).map(function filaDato(c) { if (c.grupoNif) return <PestanasNif key={c.codigo} g={c} t={t} render={filaDato} />; return (
                  <div key={c.codigo} className={`border-b border-current/20 py-1.5 ${c.tipo === 'dato' ? (c.revisada ? 'border-l-4 border-l-success-border pl-2' : c.falta ? 'border-l-4 border-l-warning-border pl-2' : 'border-l-4 border-l-transparent pl-2') : 'border-l-4 border-l-transparent pl-2'}`}>
                  {/* Una sola línea (07/12/2026): casilla · concepto · valor · OK · «i» · automático/a mano */}
                  <div className="flex flex-nowrap items-center gap-3">
                    {/* Flecha para ver sus componentes o su detalle (08/12/2026, p. ej. 0103): «›» cerrada, «v» abierta */}
                    {conDetalle(c) ? (
                      <BotonFila icono={abiertas.has(c.codigo) ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        titulo={`${abiertas.has(c.codigo) ? t('plegar', 'Ocultar') : t('ver_componentes', 'Ver de qué se compone')}: ${c.codigo}`} onClick={() => alternar(c.codigo)} />
                    ) : <span className="inline-block w-[23px] shrink-0" />}
                    {/* Casilla que se rellena (como las amarillas de Renta Web): número con fondo amarillo del tema y texto negro */}
                    <span className={`w-14 shrink-0 border-2 px-1 text-center font-mono text-xs font-black select-text ${c.tipo === 'dato' ? 'border-warning-border bg-warning-border text-black' : 'border-current'}`}
                      title={c.tipo === 'dato' ? t('se_rellena', 'Se rellena') : t('calculada', 'Calculada')}>{/^[NP]\d$/.test(c.codigo) ? '\u00a0' : c.codigo}</span>
                    {/* (PDA de <importe>) al final: proporcional a los días de alquiler, sobre ese importe, sin € (10/12/2026, petición del usuario) */}
                    <span className="min-w-0 flex-1 text-sm select-text">{c.etiqueta}{c.pda ? ` (${c.pda_depende ? 'PDA según caso' : 'PDA'}${c.pda_base != null ? ` de ${formatImporte(c.pda_base, '')}` : ''})` : ''}</span>
                    <div className="flex w-56 shrink-0 justify-end">
                      {c.tipo !== 'dato' ? (
                        <span className="w-full text-right font-mono text-base font-bold select-text">{mostrar(c) || '—'}</span>
                      ) : c.suma_partes ? (
                        // 0103 (09/12/2026): la suma de sus 4 partes; no se escribe directamente.
                        <span title={t('suma_partes', 'Suma de sus partes: se cambian abriendo la flecha')} style={{ width: anchoCampo(c, mostrar(c) || '') }}
                          className={`${CLASE_INPUT} max-w-full py-1 text-right font-mono select-text ${c.revisada ? 'bloqueada-ok' : ''}`}>{mostrar(c) || '\u00a0'}</span>
                      ) : c.opciones && c.formato !== 'sino' ? (
                        // Valores fijos (07/12/2026): se eligen de la lista (solo el valor; qué es cada uno, en la «i»); no se puede escribir otro.
                        // Ancho justo para el valor más largo de la lista (0065: un carácter), a la derecha.
                        <div style={{ width: `calc(${Math.max(1, ...c.opciones.map((o) => o.valor.length))}ch + 3.25rem)` }}>
                          <SelectLista value={String(c.valor ?? '')} onChange={(v) => guardarDato(c.codigo, v || null)} ariaLabel={c.etiqueta} disabled={guardando || c.revisada}
                            className={`${CLASE_INPUT} py-1 font-mono ${c.revisada ? 'bloqueada-ok' : ''}`}
                            opciones={[...(c.valor == null ? [{ value: '', label: '—' }] : []), ...c.opciones.map((o) => ({ value: o.valor, label: o.valor }))]} />
                        </div>
                      ) : ['marca', 'sino'].includes(c.formato) ? (
                        <button type="button" disabled={guardando || c.revisada} title={c.revisada ? t('bloqueada_ok', 'Dada por buena: quita el OK para cambiarla') : undefined}
                          onClick={() => guardarDato(c.codigo, c.formato === 'sino' ? (String(c.valor || '').toUpperCase().startsWith('S') ? 'NO' : 'SI') : (c.valor === 'X' ? '-' : 'X'))}
                          className={`flex h-7 min-w-[3rem] items-center justify-center border-2 px-1 font-mono text-sm font-black ${c.revisada ? 'cursor-not-allowed border-success-border' : 'border-current'}`} aria-label={c.etiqueta}>
                          {c.formato === 'sino' ? (String(c.valor || '').toUpperCase().startsWith('S') ? 'SI' : 'NO') : (c.valor === 'X' ? 'X' : '\u00a0')}
                        </button>
                      ) : (
                        // Con el OK (dada por buena) no se puede cambiar: primero se quita el OK (08/12/2026, seguridad).
                        <span title={c.revisada ? t('bloqueada_ok', 'Dada por buena: quita el OK para cambiarla') : undefined} className="flex justify-end">
                          <CampoDato key={`${c.codigo}-${c.valor ?? ''}-${c.revisada ? 'ok' : ''}`} c={c} onGuardar={(valor) => guardarDato(c.codigo, valor)} disabled={guardando || c.revisada} />
                        </span>
                      )}
                    </div>
                    {/* Repaso (07/12/2026): «Manual» si se cambió a mano, «Auto» si es el automático; fondo verde claro del tema
                        (el del OK) si está cambiada a mano o dada por buena. Después, volver al automático y la «i». */}
                    <span className="flex w-[8.5rem] shrink-0 items-center gap-1">
                      {c.tipo === 'dato' && (() => {
                        const aMano = c.en_datos ? c.guardado : c.manual;
                        return (
                          <>
                            <button type="button" onClick={() => revisarCasilla(c.codigo, !c.revisada)} disabled={guardando}
                              title={c.revisada ? `${t('quitar_ok', 'Quitar el OK')}: ${c.etiqueta}` : `${t('dar_ok', 'Dar por bueno')}: ${c.etiqueta}`}
                              aria-label={c.revisada ? `${t('quitar_ok', 'Quitar el OK')}: ${c.etiqueta}` : `${t('dar_ok', 'Dar por bueno')}: ${c.etiqueta}`}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-black uppercase tracking-widest disabled:cursor-not-allowed ${(c.revisada || aMano) ? 'border-success-border bg-success-border text-black' : 'border-current hover:bg-surface-hover'}`}>
                              {c.revisada ? <Check size={15} /> : <span className="inline-block w-[15px]" />}
                              <span>{aMano ? t('manual', 'Manual') : t('auto', 'Auto')}</span>
                            </button>
                            {aMano && !c.suma_partes && <BotonFila icono={<RotateCcw size={16} />} titulo={c.revisada ? t('bloqueada_ok', 'Dada por buena: quita el OK para cambiarla') : `${t('restaurar', 'Volver al valor automático')}: ${c.etiqueta}`} onClick={() => guardarDato(c.codigo, null)} disabled={guardando || c.revisada} />}
                          </>
                        );
                      })()}
                    </span>
                    <button type="button" onClick={() => setExplicar(c)} title={`${t('de_donde', 'De dónde se obtiene')}: ${c.codigo}`} aria-label={`${t('de_donde', 'De dónde se obtiene')}: ${c.etiqueta}`}
                      className="inline-flex shrink-0 rounded-full hover:bg-surface-hover"><Info size={20} /></button>
                  </div>
                  {c.tipo === 'dato' && c.falta && !c.revisada && (
                    <p className="mt-1 pl-[6rem] text-xs font-black select-text">⚠ {c.falta}</p>
                  )}
                  {abiertas.has(c.codigo) && conDetalle(c) && (
                    <div className="mt-1 ml-[6rem] space-y-0.5 border-l-2 border-current pl-3">
                      {c.reduccion232
                        ? <Reduccion232 key={`${anio}-${datos.titular_id}`} c={c} t={t} guardando={guardando} onGuardar={(valor) => guardarDato('R232', valor)} />
                        : c.partes?.length
                          ? c.partes.map((x) => <LineaParte key={x.codigo} x={x} madre={c} t={t} guardando={guardando} onGuardar={(valor) => guardarDato(x.codigo, valor)} />)
                          : c.detalle.map((d) => <LineaDetalle key={d} d={d} t={t} />)}
                      {/* PDA por factura (10/12/2026, petición del usuario; 0112): cada gasto, proporcional a los días o entero */}
                      {c.facturas_pda?.length > 0 && (
                        <div className="mt-2 space-y-1">
                          <p className="text-xs font-black select-text">{t('pda_facturas', 'Cada gasto: proporcional a los días (anual) o entero (puntual)')}</p>
                          {c.facturas_pda.map((f) => (
                            <div key={f.archivo_id} className="flex flex-nowrap items-center gap-3 py-0.5">
                              <span className="min-w-0 flex-1 text-xs select-text">{f.nombre}{f.fecha ? ` · ${String(f.fecha).split('-').reverse().join('/')}` : ''}</span>
                              <span className="shrink-0 font-mono text-xs select-text">{formatImporte(f.importe, '')}</span>
                              <span className="w-44 shrink-0">
                                <SelectLista value={f.pda === 0 ? '0' : '1'} onChange={(v) => cambiarPda(f.archivo_id, v)} disabled={guardando}
                                  ariaLabel={`${t('pda_de_factura', 'Proporcional a los días o entero')}: ${f.nombre}`}
                                  opciones={[{ value: '1', label: t('pda_opcion_si', 'PDA (anual)') }, { value: '0', label: t('pda_opcion_no', 'Entero (puntual)') }]} />
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {c.tipo === 'dato' && c.revisada_antes !== undefined && !c.revisada && (
                    <p className="mt-0.5 pl-[6rem] text-xs font-bold select-text">{t('revisada_otro', 'Se dio por bueno con otro valor ({v}): vuelve a repasarla.').replace('{v}', c.revisada_antes || '—')}</p>
                  )}
                  </div>
                ); })}
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* Popup «i»: de dónde se obtiene el valor de la casilla */}
      {explicar && (
        <VentanaModal ancho="max-w-xl" icono={<Info size={20} />} titulo={`${explicar.codigo} · ${explicar.etiqueta}`} onCerrar={() => setExplicar(null)}>
          <div className="mt-4 space-y-3 text-sm select-text">
            <p className="font-mono text-base font-black">{mostrar(explicar) || '—'}</p>
            {/* «Qué es» (14/12/2026, petición del usuario): el concepto de la casilla, cuando lo hay */}
            {explicar.concepto && (<><h4 className="text-xs font-black uppercase tracking-widest">{t('que_es', 'Qué es')}</h4><p>{explicar.concepto}</p></>)}
            {explicar.origen && (<><h4 className="text-xs font-black uppercase tracking-widest">{t('origen', 'De dónde sale')}</h4><p>{explicar.origen}</p></>)}
            {/* «PDA depende» (10/12/2026, petición del usuario): cuándo se reparte por días y cuándo no */}
            {explicar.nota_pda && (<><h4 className="text-xs font-black uppercase tracking-widest">{explicar.pda_depende ? t('pda_depende_titulo', 'PDA según caso: cuándo se reparte por días') : t('pda_titulo', 'PDA: cómo se reparte por días')}</h4><p>{explicar.nota_pda}</p></>)}
            {/* Calculadas (08/12/2026): la fórmula de Renta Web, con las casillas; los números, en la pestaña Cálculos */}
            {explicar.tipo === 'calculo' && (explicar.formula_rw || explicar.formula) && (<><h4 className="text-xs font-black uppercase tracking-widest">{t('formula_rw', 'Fórmula de Renta Web')}</h4><p className="font-mono">{explicar.formula_rw || explicar.formula}</p></>)}
            {explicar.tipo === 'calculo' && (explicar.componentes || []).length > 0 && (
              <p className="text-xs">{t('usa_casillas', 'Usa las casillas')}: {explicar.componentes.join(', ')}</p>
            )}
            {/* Posibles valores (07/12/2026) */}
            {(explicar.opciones || (explicar.formato === 'marca' ? [{ valor: 'X', texto: 'Marcada' }, { valor: '', texto: 'Vacía: no marcada' }] : null)) && (
              <>
                <h4 className="text-xs font-black uppercase tracking-widest">{t('posibles', 'Posibles valores')}</h4>
                <ul className="space-y-1">
                  {(explicar.opciones || [{ valor: 'X', texto: t('marcada', 'Marcada') }, { valor: '', texto: t('no_marcada', 'Vacía: no marcada') }]).map((o) => {
                    const actual = String(explicar.valor ?? '') === o.valor;
                    return (
                      <li key={o.valor || 'vacio'} className={`flex gap-2 ${actual ? 'font-black' : ''}`}>
                        <span className="w-6 shrink-0">{actual ? '✓' : ''}</span>
                        <span className="w-24 shrink-0 font-mono">{o.valor || '—'}</span>
                        <span>{o.texto}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {(explicar.detalle || []).length > 0 && (<ul className="list-disc space-y-0.5 pl-5 font-mono text-xs">{explicar.detalle.map((d) => <li key={d}>{d}</li>)}</ul>)}
            {explicar.cambiada && <p className="font-black">⚠ {t('cambiada', 'Ha cambiado desde que se presentó: entonces {v}').replace('{v}', mostrar({ ...explicar, valor: explicar.presentado }) || '—')}</p>}
          </div>
        </VentanaModal>
      )}
      {avisos}
    </div>
  );
}
