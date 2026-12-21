/**
 * utils/excelHipoteca.js — Excel de una hipoteca (14/12/2026, petición del usuario).
 *
 * Dos hojas:
 *  · Real: ficha (importe, años, inicio, fin, banco, titulares), los tipos de cada periodo con su bonificación
 *    (ban_loan_rate) y el cuadro anual del banco: Año · Interés % · Bonif. % · Total % · Cuota · Interés ·
 *    Ahorro (lo que se ahorra por la bonificación) · Capital · Capital restante · intereses de cada titular ·
 *    Real / Previsto.
 *  · Teoría: lo mismo sin bonificación, con fórmulas. La columna «Bonif. %» de cada año se puede cambiar y todo
 *    se recalcula (cuadro mensual a la derecha). La bonificación solo afecta a los tramos bonificables (los que
 *    no son un tramo fijo de la escritura sin bonificar).
 * Se genera al descargarlo, con los datos de ese momento (cuadro y tipos de la base de datos).
 */
import * as XLSX from 'xlsx';

const r2 = (n) => Math.round(Number(n) * 100) / 100;
const iso = (d) => String(d || '').slice(0, 10);
const fechaEs = (d) => { const s = iso(d); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : ''; };
const NUM = '#,##0.00';
const PCT = '0.00';

/** Periodo de tipos vigente en una fecha (el último con «desde» anterior o igual). */
function periodoEn(tipos, fecha, tipoPorDefecto) {
  const p = tipos.filter((x) => iso(x.desde) <= iso(fecha)).pop() || tipos[0];
  if (!p) return { tipo_contrato: Number(tipoPorDefecto || 0), tipo_aplicado: Number(tipoPorDefecto || 0), bonificable: false };
  const bonificable = p.origen !== 'ESCRITURA' || Number(p.tipo_contrato) !== Number(p.tipo_aplicado);
  return { ...p, tipo_contrato: Number(p.tipo_contrato), tipo_aplicado: Number(p.tipo_aplicado), bonificable };
}

/** Cuota francesa redondeada (como ROUND(PMT(...), 2) de Excel). */
const pmt = (pendiente, tipo, n) => {
  const r = tipo / 1200;
  return r2(r === 0 ? pendiente / n : (pendiente * r) / (1 - (1 + r) ** -n));
};

/**
 * Cuadro teórico mes a mes con el tipo de la escritura menos la bonificación de cada año (`bonifAnyo`), igual
 * que las fórmulas de la hoja Teoría: la cuota se recalcula cuando cambia el tipo; la última deja el pendiente a 0.
 */
function cuadroTeorico(cuotas, tipos, importe, tipoPorDefecto, bonifAnyo = {}) {
  const filas = [];
  let pend = r2(importe); let cuota = null; let tipoAnt = null;
  cuotas.forEach((q, i) => {
    const per = periodoEn(tipos, q.fecha, tipoPorDefecto);
    const anyo = iso(q.fecha).slice(0, 4);
    const bonif = per.bonificable ? Number(bonifAnyo[anyo] || 0) : 0;
    const tipo = Math.max(0, per.tipo_contrato - bonif);
    const n = cuotas.length - i;
    if (cuota === null || tipo !== tipoAnt) cuota = pmt(pend, tipo, n);
    const interes = r2(pend * tipo / 1200);
    const ultima = i === cuotas.length - 1;
    const capital = ultima ? pend : r2(cuota - interes);
    const fila = { numero: q.numero, fecha: iso(q.fecha), anyo, contrato: per.tipo_contrato, bonificable: per.bonificable, bonif, tipo, cuota: ultima ? r2(pend + interes) : cuota, interes, capital, pendiente: r2(pend - capital) };
    pend = fila.pendiente; tipoAnt = tipo;
    filas.push(fila);
  });
  return filas;
}

/** «2,75» o «2,75 / 3,75» si cambia dentro del año (para la hoja Real). */
const valoresDelAnyo = (lista) => {
  const unicos = [...new Set(lista.map((x) => r2(x)))];
  return unicos.length === 1 ? unicos[0] : unicos.map((x) => x.toLocaleString('es-ES', { minimumFractionDigits: 2 })).join(' / ');
};

const celda = (v, z) => (v === null || v === undefined || v === '' ? null : (typeof v === 'number' ? { t: 'n', v, z } : { t: 's', v: String(v) }));

/** Hoja con filas de celdas ({t,v,z,f} o null), en la posición (fila, columna) indicada. */
function poner(ws, fila, col, valores) {
  valores.forEach((c, j) => {
    if (c === null || c === undefined) return;
    ws[XLSX.utils.encode_cell({ r: fila, c: col + j })] = typeof c === 'object' ? c : celda(c);
  });
}

function ficha(ws, l, cuotasN, titulo) {
  poner(ws, 0, 0, [{ t: 's', v: titulo }]);
  const titulares = (l.duenos || []).map((d) => `${d.titular_nombre} ${Number(d.porcentaje).toLocaleString('es-ES')} %`).join(' · ');
  const filas = [
    ['Préstamo (importe concedido)', celda(Number(l.importe_concedido), NUM)],
    ['Años de amortización', celda(r2(cuotasN / 12), '0.##')],
    ['Fecha de inicio', fechaEs(l.fecha_inicio)],
    ['Fecha de fin', fechaEs(l.fecha_vencimiento)],
    ['Banco', l.banco_nombre || ''],
    ['Titulares', titulares],
  ];
  filas.forEach((f, i) => poner(ws, 2 + i, 0, f));
  return 2 + filas.length + 1;
}

export function excelHipoteca(l, hoy = new Date().toISOString().slice(0, 10)) {
  const tipos = (l.tipos || []).slice().sort((a, b) => iso(a.desde).localeCompare(iso(b.desde)));
  const todas = (l.cuadro || []).slice().sort((a, b) => Number(a.numero) - Number(b.numero));
  const carencia = todas.filter((q) => Number(q.numero) < 1);       // intereses de carencia (sin capital)
  const cuotas = todas.filter((q) => Number(q.numero) >= 1);
  const duenos = l.duenos || [];
  const teoria0 = cuadroTeorico(cuotas, tipos, l.importe_concedido, l.tipo_interes);
  const anyos = [...new Set(todas.map((q) => iso(q.fecha).slice(0, 4)))];
  const wb = XLSX.utils.book_new();

  // ── Hoja Real ──
  const real = {};
  let f = ficha(real, l, cuotas.length, `Hipoteca: ${l.alias} · Real (lo cobrado por el banco)`);
  poner(real, f, 0, [{ t: 's', v: 'Tipos de interés y bonificaciones' }]); f += 1;
  poner(real, f, 0, ['Desde', 'Hasta', 'Interés escritura %', 'Bonif. %', 'Total aplicado %', 'Cuota €', 'Origen']); f += 1;
  tipos.forEach((t, i) => {
    const sig = tipos[i + 1];
    const hasta = sig ? fechaEs(new Date(Date.parse(`${iso(sig.desde)}T12:00:00Z`) - 86400000).toISOString()) : fechaEs(l.fecha_vencimiento);
    poner(real, f, 0, [fechaEs(t.desde), hasta, celda(Number(t.tipo_contrato), PCT), celda(r2(Number(t.tipo_contrato) - Number(t.tipo_aplicado)), PCT),
      celda(Number(t.tipo_aplicado), PCT), t.cuota == null ? null : celda(Number(t.cuota), NUM),
      { ESCRITURA: 'Escritura', EXTRACTO: 'Extracto del banco', MANUAL: 'A mano' }[t.origen] || t.origen]);
    f += 1;
  });
  if (!tipos.length) { poner(real, f, 0, ['Sin periodos guardados: se usa el interés del préstamo.']); f += 1; }
  f += 1;
  poner(real, f, 0, [{ t: 's', v: 'Cuadro de amortización anual' }]); f += 1;
  const cabReal = ['Año', 'Interés %', 'Bonif. %', 'Total %', 'Cuota €', 'Interés €', 'Ahorro €', 'Capital €', 'Capital restante €',
    ...duenos.map((d) => `Interés ${d.titular_nombre} €`), 'Estado'];
  poner(real, f, 0, cabReal); f += 1;
  const totReal = { cuota: 0, interes: 0, ahorro: 0, capital: 0, duenos: duenos.map(() => 0) };
  for (const a of anyos) {
    const delAnyo = todas.filter((q) => iso(q.fecha).startsWith(a));
    const conTipo = delAnyo.filter((q) => Number(q.numero) >= 1).map((q) => periodoEn(tipos, q.fecha, l.tipo_interes));
    const cuota = r2(delAnyo.reduce((s, q) => s + Number(q.cuota), 0));
    const interes = r2(delAnyo.reduce((s, q) => s + Number(q.interes), 0));
    const capital = r2(delAnyo.reduce((s, q) => s + Number(q.capital), 0));
    const interesTeo = r2(teoria0.filter((x) => x.anyo === a).reduce((s, x) => s + x.interes, 0) + carencia.filter((q) => iso(q.fecha).startsWith(a)).reduce((s, q) => s + Number(q.interes), 0));
    const ahorro = r2(interesTeo - interes);
    const restante = Number(delAnyo[delAnyo.length - 1].pendiente);
    const ultimo = iso(delAnyo[delAnyo.length - 1].fecha);
    const estado = ultimo <= hoy ? 'Real' : (iso(delAnyo[0].fecha) <= hoy ? 'Real hasta hoy · resto previsto' : 'Previsto');
    const deDuenos = duenos.map((d) => r2(interes * Number(d.porcentaje) / 100));
    const v = (lista) => { const x = valoresDelAnyo(lista); return typeof x === 'number' ? celda(x, PCT) : x; };
    poner(real, f, 0, [celda(Number(a), '0'), conTipo.length ? v(conTipo.map((p) => p.tipo_contrato)) : '', conTipo.length ? v(conTipo.map((p) => p.tipo_contrato - p.tipo_aplicado)) : '',
      conTipo.length ? v(conTipo.map((p) => p.tipo_aplicado)) : '', celda(cuota, NUM), celda(interes, NUM), celda(ahorro, NUM), celda(capital, NUM), celda(restante, NUM),
      ...deDuenos.map((x) => celda(x, NUM)), estado]);
    Object.assign(totReal, { cuota: totReal.cuota + cuota, interes: totReal.interes + interes, ahorro: totReal.ahorro + ahorro, capital: totReal.capital + capital });
    deDuenos.forEach((x, i) => { totReal.duenos[i] += x; });
    f += 1;
  }
  poner(real, f, 0, ['Total', null, null, null, celda(r2(totReal.cuota), NUM), celda(r2(totReal.interes), NUM), celda(r2(totReal.ahorro), NUM), celda(r2(totReal.capital), NUM), null,
    ...totReal.duenos.map((x) => celda(r2(x), NUM))]);
  f += 2;
  poner(real, f, 0, ['Ahorro €: intereses sin bonificación (hoja Teoría) menos los intereses reales de cada año. Los años «Previsto» siguen con el último tipo conocido.']);
  real['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: f, c: cabReal.length - 1 } });
  real['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, ...duenos.map(() => ({ wch: 16 })), { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, real, 'Real');

  // ── Hoja Teoría (con fórmulas) ──
  const teo = {};
  let g = ficha(teo, l, cuotas.length, `Hipoteca: ${l.alias} · Teoría (sin bonificación)`);
  poner(teo, g, 0, ['Cambia la «Bonif. %» de un año (puntos que se restan al interés de la escritura en los tramos bonificables) y el cuadro se recalcula.']); g += 2;
  poner(teo, g, 0, [{ t: 's', v: 'Cuadro de amortización anual' }]); g += 1;
  const cabA = g;
  poner(teo, g, 0, ['Año', 'Bonif. %', 'Cuota €', 'Interés €', 'Capital €', 'Capital restante €', 'Interés real €', 'Diferencia €']); g += 1;
  const filaAnyo1 = g;
  // Cuadro mensual a la derecha (columnas K…T). Primera fila de datos = filaM1 (base 0).
  const C0 = 10; const filaM1 = cabA + 1;
  const col = (c) => XLSX.utils.encode_col(C0 + c);
  const nM = cuotas.length; const filaMUlt = filaM1 + nM - 1;
  const rango = (c) => `$${col(c)}$${filaM1 + 1}:$${col(c)}$${filaMUlt + 1}`;
  const anyosTeo = [...new Set(cuotas.map((q) => iso(q.fecha).slice(0, 4)))];
  const tablaAnyos = `$A$${filaAnyo1 + 1}:$B$${filaAnyo1 + anyosTeo.length}`;
  for (const a of anyosTeo) {
    const fx = g + 1;
    const filas = teoria0.filter((x) => x.anyo === a);
    const realInt = r2(cuotas.filter((q) => iso(q.fecha).startsWith(a)).reduce((s, q) => s + Number(q.interes), 0));
    const sum = (k) => r2(filas.reduce((s, x) => s + x[k], 0));
    poner(teo, g, 0, [celda(Number(a), '0'), celda(0, PCT),
      { t: 'n', v: sum('cuota'), z: NUM, f: `SUMIF(${rango(2)},A${fx},${rango(6)})` },
      { t: 'n', v: sum('interes'), z: NUM, f: `SUMIF(${rango(2)},A${fx},${rango(7)})` },
      { t: 'n', v: sum('capital'), z: NUM, f: `SUMIF(${rango(2)},A${fx},${rango(8)})` },
      { t: 'n', v: filas[filas.length - 1].pendiente, z: NUM, f: `LOOKUP(2,1/(${rango(2)}=A${fx}),${rango(9)})` },
      celda(realInt, NUM),
      { t: 'n', v: r2(sum('interes') - realInt), z: NUM, f: `D${fx}-G${fx}` }]);
    g += 1;
  }
  const filaTot = g + 1; const a1 = filaAnyo1 + 1; const aN = g;
  poner(teo, g, 0, ['Total', null,
    { t: 'n', v: r2(teoria0.reduce((s, x) => s + x.cuota, 0)), z: NUM, f: `SUM(C${a1}:C${aN})` },
    { t: 'n', v: r2(teoria0.reduce((s, x) => s + x.interes, 0)), z: NUM, f: `SUM(D${a1}:D${aN})` },
    { t: 'n', v: r2(teoria0.reduce((s, x) => s + x.capital, 0)), z: NUM, f: `SUM(E${a1}:E${aN})` }, null,
    { t: 'n', v: r2(cuotas.reduce((s, q) => s + Number(q.interes), 0)), z: NUM, f: `SUM(G${a1}:G${aN})` },
    { t: 'n', v: r2(teoria0.reduce((s, x) => s + x.interes, 0) - cuotas.reduce((s, q) => s + Number(q.interes), 0)), z: NUM, f: `D${filaTot}-G${filaTot}` }]);
  g += 2;
  if (carencia.length) { poner(teo, g, 0, [`Sin contar los intereses de carencia (${carencia.map((q) => `${fechaEs(q.fecha)}: ${Number(q.interes).toLocaleString('es-ES', { minimumFractionDigits: 2 })} €`).join('; ')}).`]); g += 1; }

  poner(teo, cabA - 1, C0, [{ t: 's', v: 'Cuadro mensual' }]);
  poner(teo, cabA, C0, ['Nº', 'Fecha', 'Año', 'Interés escritura %', 'Bonificable', 'Tipo %', 'Cuota €', 'Interés €', 'Capital €', 'Pendiente €']);
  teoria0.forEach((x, i) => {
    const r = filaM1 + i + 1;                  // fila Excel (base 1)
    const prevPend = i === 0 ? `${Number(l.importe_concedido)}` : `${col(9)}${r - 1}`;
    const ultima = i === nM - 1;
    const tipoF = `IF(${col(4)}${r}="Sí",MAX(0,${col(3)}${r}-IFERROR(VLOOKUP(${col(2)}${r},${tablaAnyos},2,FALSE),0)),${col(3)}${r})`;
    const cuotaF = ultima ? `${prevPend}+${col(7)}${r}`
      : (i === 0 ? `ROUND(PMT(${col(5)}${r}/1200,${nM - i},-${prevPend}),2)`
        : `IF(${col(5)}${r}<>${col(5)}${r - 1},ROUND(PMT(${col(5)}${r}/1200,${nM - i},-${prevPend}),2),${col(6)}${r - 1})`);
    poner(teo, filaM1 + i, C0, [celda(Number(x.numero), '0'), fechaEs(x.fecha), celda(Number(x.anyo), '0'), celda(x.contrato, PCT), x.bonificable ? 'Sí' : 'No',
      { t: 'n', v: x.tipo, z: PCT, f: tipoF },
      { t: 'n', v: x.cuota, z: NUM, f: cuotaF },
      { t: 'n', v: x.interes, z: NUM, f: `ROUND(${prevPend}*${col(5)}${r}/1200,2)` },
      { t: 'n', v: x.capital, z: NUM, f: ultima ? prevPend : `${col(6)}${r}-${col(7)}${r}` },
      { t: 'n', v: x.pendiente, z: NUM, f: `${prevPend}-${col(8)}${r}` }]);
  });
  teo['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(g, filaMUlt), c: C0 + 9 } });
  teo['!cols'] = [{ wch: 30 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 14 }, { wch: 13 }, { wch: 4 }, { wch: 4 },
    { wch: 6 }, { wch: 11 }, { wch: 6 }, { wch: 18 }, { wch: 11 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, teo, 'Teoría');
  wb.Workbook = { ...(wb.Workbook || {}), CalcPr: { fullCalcOnLoad: true } };

  // Nombre de archivo: solo letras, números, espacios y . _ - (norma de archivos entregados).
  const nombre = `${/^hipoteca\b/i.test(String(l.alias || '').trim()) ? '' : 'Hipoteca '}${l.alias || ''}`.normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  XLSX.writeFile(wb, `${nombre}.xlsx`);
  return { wb, teoria: teoria0 };
}

export const _pruebas = { cuadroTeorico, periodoEn, pmt };
