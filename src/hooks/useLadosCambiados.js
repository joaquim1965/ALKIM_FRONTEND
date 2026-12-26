/**
 * Intercambiar las dos zonas de una pantalla partida en vertical (24/12/2026, petición del usuario): p. ej. datos a la
 * izquierda y documento a la derecha, o al revés. Se recuerda por usuario (y por pantalla) en este navegador.
 *
 *   const [cambiados, alternar] = useLadosCambiados('visor-factura');
 *   <div className={cambiados ? 'md:flex-row-reverse' : 'md:flex-row'}>…</div>
 */
import { useCallback, useState } from 'react';
import { useStore } from './useStore';

export function useLadosCambiados(pantalla) {
  const user = useStore((s) => s.user);
  const clave = `lados.${user?.id ?? user?.uid ?? 'anonimo'}.${pantalla}`;
  const leer = () => { try { return localStorage.getItem(clave) === '1'; } catch { return false; } };
  const [cambiados, setCambiados] = useState(leer);
  const alternar = useCallback(() => {
    setCambiados((v) => {
      const n = !v;
      try { localStorage.setItem(clave, n ? '1' : '0'); } catch { /* sin almacenamiento: solo esta vez */ }
      return n;
    });
  }, [clave]);
  return [cambiados, alternar];
}

export default useLadosCambiados;
