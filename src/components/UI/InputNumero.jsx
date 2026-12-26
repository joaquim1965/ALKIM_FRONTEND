/**
 * **Campo de número** (26/12/2026, petición del usuario): sustituye a `<input type="number">` en importes y
 * porcentajes. Se escribe con coma o con el punto del teclado numérico (que es la coma); el punto de millares no se
 * escribe nunca, se ve: al salir o pulsar Intro, «1374.5» → «1.374,50».
 *
 * Se usa igual que un input: `<InputNumero {...f('importe')} />` o `value` + `onChange(e)`. Al formulario le llega
 * siempre el número con punto decimal («1374.5»), así que `Number(...)`, el JSON y el servidor siguen igual.
 * Lo que no es un número le llega tal cual (la validación de la pantalla o del servidor avisará).
 *   · `dec`: decimales que se ven siempre (importes en €: 2). Sin `dec`: enteros sin decimales.
 *   · `data-sin-formato`: lo formatea él, no el formateo global (hooks/useNumerosAutomaticos.js).
 */
import React, { useEffect, useRef, useState } from 'react';
import { textoAImporte, numeroATexto, valorANumero } from '../../utils/format';

const formatear = (n, dec) => numeroATexto(n, dec != null ? { minimo: dec } : { conDecimales: Math.abs(n) >= 1000 });

export default function InputNumero({ value, onChange, onFocus, onBlur, onKeyDown, dec = null, className = '', ...resto }) {
  const aTexto = (v) => { const n = valorANumero(v); return n == null ? String(v ?? '') : formatear(n, dec); };
  const [texto, setTexto] = useState(() => aTexto(value));
  const enFoco = useRef(false);
  // Si el valor cambia desde fuera (cargar otra ficha, rellenar con la IA…), se enseña; mientras se escribe, no.
  useEffect(() => { if (!enFoco.current) setTexto(aTexto(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const emitir = (t) => {
    const n = textoAImporte(t);
    onChange?.({ target: { value: String(t).trim() === '' ? '' : (n == null ? t : String(n)) } });
  };
  const ordenar = () => { const n = textoAImporte(texto); if (n != null) setTexto(formatear(n, dec)); };
  return (
    <input {...resto} type="text" inputMode="decimal" data-sin-formato value={texto}
      onFocus={(e) => { enFoco.current = true; onFocus?.(e); }}
      onChange={(e) => { setTexto(e.target.value); emitir(e.target.value); }}
      onBlur={(e) => { enFoco.current = false; ordenar(); onBlur?.(e); }}
      onKeyDown={(e) => { if (e.key === 'Enter') ordenar(); onKeyDown?.(e); }}
      className={`${className} text-right`} />
  );
}
