/**
 * utils/format.js
 *
 * Formato compartido de importes y fechas de saldo bancario.
 *
 * Vive aquí y no en cada pantalla porque el saldo aparece en tres sitios
 * (Conta → Bancos, Tesorería → Extractos y el modal de sincronización) y
 * tienen que verse idénticos.
 */

/**
 * Norma del proyecto: **los millares van siempre separados por punto.**
 *
 * `useGrouping: 'always'` no es un adorno. El valor por omisión de `Intl` en
 * español es `'auto'`, que aplica la regla tipográfica de agrupar solo a partir
 * de cinco dígitos: `18.486` llevaba punto y `4538` no. En una columna de
 * saldos, uno al lado del otro, eso se lee como dos formatos distintos y obliga
 * a contar los dígitos para comparar dos cifras (23/08/2026).
 */
const NUMERO_ES = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
  useGrouping: 'always',
});

const NUMERO_ES_DECIMALES = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: 'always',
});

/**
 * Importe con dos decimales y punto de millares: `1.234,56€`.
 *
 * Para movimientos y cuotas, donde los céntimos importan. Para saldos de
 * cabecera está `formatSaldo`, que los redondea.
 */
export const formatImporte = (valor, moneda = '€') => {
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return null;
  return `${NUMERO_ES_DECIMALES.format(numero)}${moneda}`;
};

/**
 * Importe en euros, sin decimales y con punto de millares: `13.151€`.
 *
 * No se usa `style: 'currency'` a propósito: devuelve `13.151,40 €`, con
 * decimales y con un espacio duro antes del símbolo.
 */
export const formatSaldo = (valor) => {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = Number(valor);
  if (!Number.isFinite(numero)) return null;
  return `${NUMERO_ES.format(Math.round(numero))}€`;
};

/**
 * Fecha para MOSTRAR en cualquier pantalla: `16-04-2026` (dd-mm-aaaa, 29/12/2026, norma del usuario).
 * Los campos, filtros y envíos al servidor siguen con AAAA-MM-DD.
 * Con hora «…T22:00:00.000Z» se usa el día LOCAL: cortar el texto daría un día menos.
 * Un texto que no es una fecha se devuelve tal cual.
 */
export const formatFechaDocumento = (valor) => {
  if (!valor) return '';
  if (typeof valor === 'string') {
    const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
    if (!partes) return valor;
    if (!valor.includes('T')) return `${partes[3]}-${partes[2]}-${partes[1]}`;
  }
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
};

/** Fecha y hora locales para mostrar: `16-04-2026 09:05` (con `segundos`, `09:05:30`). */
export const formatFechaHora = (valor, segundos = false) => {
  if (!valor) return '';
  const d = new Date(typeof valor === 'string' ? valor.replace(' ', 'T') : valor);
  if (Number.isNaN(d.getTime())) return String(valor);
  const hora = [d.getHours(), d.getMinutes(), ...(segundos ? [d.getSeconds()] : [])].map((n) => String(n).padStart(2, '0')).join(':');
  return `${formatFechaDocumento(d)} ${hora}`;
};

/** La misma fecha `08-08-2026`, pero null si no hay fecha o no es válida. */
export const formatFechaCorta = (valor) => {
  if (!valor || Number.isNaN(new Date(valor).getTime())) return null;
  return formatFechaDocumento(valor);
};

/**
 * Saldo con su fecha de corte: `13.151€ (08-08-2026)`.
 *
 * La fecha nunca es decorativa: un saldo de extracto es una foto del cierre
 * de ese día, no el saldo en tiempo real. Mostrarlo sin fecha invita a
 * confundir las dos cosas.
 */
export const formatSaldoConFecha = (valor, fecha) => {
  const importe = formatSaldo(valor);
  if (!importe) return null;
  const dia = formatFechaCorta(fecha);
  return dia ? `${importe} (${dia})` : importe;
};

/** Fecha y hora legibles para la próxima ejecución programada. */
export const formatProximaEjecucion = (valor) => {
  if (!valor) return null;
  const fecha = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(fecha.getTime())) return null;
  return fecha.toLocaleString('es-ES', {
    weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
};

/** Hora `HH:MM` a partir de un `TIME` de MySQL (`09:30:00`). */
export const formatHora = (valor) => (valor ? String(valor).slice(0, 5) : null);

/**
 * Porcentaje con hasta tres decimales y punto de millares: `33,333 %`.
 * Para cuotas de titularidad y participaciones (01/10/2026).
 */
const PORCENTAJE_ES = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
  useGrouping: 'always',
});
export const formatPorcentaje = (valor) => {
  const numero = Number(valor);
  if (valor === null || valor === undefined || valor === '' || !Number.isFinite(numero)) return null;
  return `${PORCENTAJE_ES.format(numero)} %`;
};

/**
 * Tamaño de archivo con coma decimal: `1,5 MB`, `820 KB`. `toFixed()` daba
 * `1.5 MB`, con punto decimal inglés (01/10/2026).
 */
const TAMANO_ES = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });
export const formatTamano = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${TAMANO_ES.format(n)} B`;
  if (n < 1048576) return `${TAMANO_ES.format(Math.round(n / 1024))} KB`;
  if (n < 1073741824) return `${TAMANO_ES.format(n / 1048576)} MB`;
  return `${TAMANO_ES.format(n / 1073741824)} GB`;
};

// ─────────────────────────────────────────────────────────────────────────────
// Importes en CAMPOS DE ESCRITURA (09/12/2026, petición del usuario).
//
// Norma del proyecto: la base de datos y el servidor trabajan con PUNTO decimal
// (DECIMAL de MySQL, Number de JS). El usuario ve y escribe SIEMPRE con COMA
// decimal y PUNTO de millares: «1.234,56». Toda pantalla con un campo de importe
// usa este par de funciones y nada más:
//
//   importeATexto(valor)   BBDD/servidor → campo       "1234.5" → "1.234,50"
//   textoAImporte(texto)   campo → servidor            "1.234,56" | "1234,56" | "1234.56" → 1234.56
//
// Cómo usarlas en un formulario:
//   - al cargar el registro: form.total = importeATexto(fila.total)
//   - en el <input>: value={form.total} onChange={(e) => set(e.target.value)}
//     onBlur={() => set(importeATexto(textoAImporte(form.total)))}   ← al salir, formato bonito
//   - al guardar: total: textoAImporte(form.total)
//   No se reformatea en cada tecla (el cursor saltaría): se acepta lo escrito y
//   se ordena al salir del campo. Mientras se escribe valen coma o punto.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Número (o texto con punto de la BBDD) → texto para un campo: «1.234,56».
 * Vacío/null → ''. `decimales` = 2 por defecto (porcentajes: pasar los que toquen).
 */
export const importeATexto = (valor, decimales = 2) => {
  if (valor === null || valor === undefined || valor === '') return '';
  const numero = typeof valor === 'number' ? valor : textoAImporte(valor);
  if (numero === null) return String(valor);
  return new Intl.NumberFormat('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales, useGrouping: 'always' }).format(numero);
};

/**
 * Lo escrito en un campo → número para el servidor. Vacío → null; no numérico → null.
 * Reglas (26/12/2026: «1929,0901» daba 19.290.901 porque solo se aceptaban 1 o 2 decimales):
 *   · Con coma y punto: el que va ÚLTIMO es el decimal («1.234,56» y «1,234.56» → 1234,56).
 *   · Solo coma: una → decimal («1929,0901», «12,5»); varias → millares.
 *   · Solo punto: uno → decimal, porque el punto del teclado numérico es la coma (petición del usuario: «1.374» =
 *     1,374; el punto de millares nunca se escribe, solo se ve); varios → millares («1.250.000»).
 */
export const textoAImporte = (texto) => {
  if (texto === null || texto === undefined) return null;
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null;
  let s = String(texto).trim().replace(/[€%$\s\u00A0]/g, '');
  if (!s) return null;
  const comas = (s.match(/,/g) || []).length;
  const puntos = (s.match(/\./g) || []).length;
  if (comas && puntos) {
    const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const mil = dec === ',' ? '.' : ',';
    s = s.split(mil).join('').replace(dec, '.');
  } else if (comas) {
    s = comas === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (puntos > 1) {
    s = s.replace(/\./g, '');
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/**
 * Número → texto para un campo, como se escribe en España y con punto de millares siempre (26/12/2026):
 * 1374 → «1.374», 964.5 → «964,50», 1929.0901 → «1.929,0901». Enteros sin decimales; con decimales, 2 a 4.
 */
export const numeroATexto = (n, { conDecimales = false, minimo = null } = {}) => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '';
  const x = Number(n);
  // `minimo`: decimales que se enseñan siempre (importes: 2 → «950,00»). Si no se dice: enteros sin decimales
  // (salvo `conDecimales`), y con decimales, 2 a 4.
  const min = minimo != null ? minimo : (Number.isInteger(x) && !conDecimales ? 0 : 2);
  return new Intl.NumberFormat('es-ES', { minimumFractionDigits: min, maximumFractionDigits: Math.max(min, 4), useGrouping: 'always' }).format(x);
};

/** Valor guardado en la BBDD o en un formulario («1374.5», 1374.5, «» …) → número o null. Con punto = decimal. */
export const valorANumero = (v) => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  return /^\s*-?\d+(\.\d+)?\s*$/.test(String(v)) ? Number(v) : textoAImporte(v);
};
