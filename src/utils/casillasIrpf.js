/**
 * casillasIrpf.js — casillas del IRPF (capital inmobiliario) que recogen importes de facturas (10/12/2026, petición del
 * usuario). Cada carpeta de facturas de los pisos elige la suya en su etiqueta. Misma lista que
 * BACKEND/services/casillasIrpf.js (DISPONIBLES): mantener las dos iguales.
 */
export const CASILLAS_IRPF = [
  ['0105', 'Intereses de los capitales invertidos en la adquisición o mejora y demás gastos de financiación (de la hipoteca: solo intereses y comisiones)'],
  ['0106', 'Gastos de reparación y conservación del ejercicio'],
  ['0109', 'Gastos de comunidad'],
  ['0110', 'Gastos de formalización del contrato'],
  ['0111', 'Gastos de defensa jurídica'],
  ['0112', 'Otras cantidades devengadas por terceros por servicios personales'],
  ['0113', 'Servicios y suministros (electricidad, agua, internet, gas…)'],
  ['0114', 'Primas de contratos de seguro'],
  ['0115', 'Tributos, recargos y tasas'],
  ['0116', 'Saldos de dudoso cobro'],
  ['0148', 'Otros gastos fiscalmente deducibles'],
  ['NO', 'Gasto no deducible: no va a la renta'],
];

/** «0114 · Primas de contratos de seguro» (o el texto de «Ninguna»). `t`: traducción del contexto Documentos. */
export function nombreCasillaIrpf(codigo, t = (k, d) => d) {
  const c = CASILLAS_IRPF.find(([k]) => k === codigo);
  if (!c) return codigo || '';
  if (codigo === 'NO') return t('casilla_irpf_ninguna', c[1]);
  return `${codigo} · ${c[1]}`;
}

/** Las carpetas de mejoras, muebles o no computables no suman en una casilla: se amortizan o no se deducen. */
export const sinCasillaPropia = (haciendaDefecto) => ['MEJORA', 'ELECTRODOMESTICO', 'NO_ADMITIDO'].includes(haciendaDefecto);

/** Texto de a dónde va una carpeta de facturas (cabecera de la carpeta y lista de tipos). */
export function destinoIrpf(cat, t = (k, d) => d) {
  if (!cat || !cat.en_facturas) return '';
  if (cat.hacienda_defecto === 'MEJORA') return t('casilla_irpf_amortiza_mejora', 'No suma en una casilla: las mejoras se amortizan (valor de adquisición, 3 %).');
  if (cat.hacienda_defecto === 'ELECTRODOMESTICO') return t('casilla_irpf_amortiza_muebles', '0117 · Amortización del mobiliario (10 %, por días alquilado)');
  if (cat.hacienda_defecto === 'NO_ADMITIDO') return t('casilla_irpf_no_admitido', 'No suma en ninguna casilla: no deducible.');
  if (!cat.casilla_irpf_efectiva) return '';
  const base = nombreCasillaIrpf(cat.casilla_irpf_efectiva, t);
  // Sin el añadido «(solo intereses + comisiones…)» en la 0105 (14/12/2026, petición del usuario): repetía lo que ya dice
  // su nombre, «(de la hipoteca: solo intereses y comisiones)».
  return base;
}
