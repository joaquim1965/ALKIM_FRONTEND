/**
 * useParamUrl — un estado guardado en la dirección (?nombre=valor) (08/12/2026, petición del usuario).
 *
 * Para pestañas y subpestañas: al pulsar F5, o al compartir el enlace, se vuelve a la misma.
 * Cambia la dirección sin añadir pasos al historial (replace). Si el valor de la dirección no
 * está entre los `validos` (cuando se dan), se usa el `inicial`.
 *
 *   const [vista, setVista] = useParamUrl('sub_contratos', 'datos', ['datos', 'documentos']);
 *
 * Los nombres que empiezan por «sub_» son de una ficha: FichaConPestanas los quita al cerrarse.
 */
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useParamUrl(nombre, inicial, validos = null) {
  const [params, setParams] = useSearchParams();
  const leido = params.get(nombre);
  const valor = leido != null && (!validos || validos.includes(leido)) ? leido : inicial;
  const setValor = useCallback((nuevo) => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      const x = typeof nuevo === 'function' ? nuevo(p.get(nombre) ?? inicial) : nuevo;
      if (x == null || x === '') n.delete(nombre); else n.set(nombre, String(x));
      return n;
    }, { replace: true });
  }, [nombre, inicial, setParams]);
  return [valor, setValor];
}

export default useParamUrl;
