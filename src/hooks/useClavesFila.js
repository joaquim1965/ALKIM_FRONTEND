/**
 * useClavesFila — claves estables para las filas de una lista editable cuyos elementos no tienen id (31/12/2026).
 *
 * Con `key={i}`, al mover o quitar una fila React reutiliza el mismo <tr> para otro elemento, y lo que está en el <tr> (el
 * fondo de fila marcada de utils/filaMarcada.js) se queda en la posición. Las claves van aparte para no guardar nada en
 * los datos. Quien mueve, quita o añade una fila hace la misma operación en las claves con `setClaves`.
 */
import { useState } from 'react';

let ultima = 0;
export const claveNueva = () => { ultima += 1; return `fila-${ultima}`; };
const ajustar = (claves, total) => (claves.length > total ? claves.slice(0, total)
  : [...claves, ...Array.from({ length: total - claves.length }, claveNueva)]);

export function useClavesFila(total) {
  const [claves, setClaves] = useState(() => ajustar([], total));
  // La lista ha cambiado por fuera (otro documento, datos traídos): se completa o se recorta.
  if (claves.length !== total) setClaves(ajustar(claves, total));
  return [claves, setClaves];
}
