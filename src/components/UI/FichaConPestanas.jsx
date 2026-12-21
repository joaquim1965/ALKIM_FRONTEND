/**
 * FichaConPestanas — ventana de ficha con pestañas (01/10/2026, fase 1).
 *
 * Pieza genérica del Plan core inmobiliaria: propiedades, unidades, contratos…
 * comparten la misma forma: un título, unas pestañas y el contenido de la
 * activa. Las pestañas que necesitan un registro ya guardado (Espacios,
 * Documentos) se marcan con `requiereGuardado` y se ven desactivadas al crear.
 *
 *   <FichaConPestanas
 *     titulo="Pasaje Oliveras" onCerrar={...}
 *     pestanas={[{ id: 'datos', etiqueta: 'Datos', contenido: <...> },
 *                { id: 'docs', etiqueta: 'Documentos', requiereGuardado: true, contenido: <...> }]}
 *     guardado={Boolean(id)} />
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { RastroFicha } from '../../contexts/RastroFicha';

// `activa` + `onActiva` (opcionales, 05/10/2026): la pantalla puede cambiar de
// pestaña ella misma (p. ej. «Alquilar» en Espacios abre Contratos).
// `urlId` (08/12/2026, petición del usuario): id del registro abierto. Si se da, la ficha y su pestaña quedan en la
// dirección (?id=…&pestana=…), así F5 vuelve a la misma ficha y pestaña; al cerrar la ficha se quitan.
export default function FichaConPestanas({ titulo, subtitulo, pestanas, guardado = true, inicial, onCerrar, etiquetaCerrar = 'Cerrar', ancho = 'max-w-5xl', activa: activaFuera, onActiva, rastro, urlId }) {
  const [params, setParams] = useSearchParams();
  const desdeUrl = urlId != null && params.get('id') === String(urlId) ? params.get('pestana') : null;
  const [activaDentro, setActivaDentro] = useState(desdeUrl || inicial || pestanas[0]?.id);
  const activa = activaFuera ?? activaDentro;
  const setActiva = (id) => { setActivaDentro(id); onActiva?.(id); };
  useEffect(() => { if (!pestanas.some((p) => p.id === activa)) setActiva(pestanas[0]?.id); }, [pestanas, activa]);
  const actual = pestanas.find((p) => p.id === activa);
  // La ficha y la pestaña en la dirección (sin añadir pasos al historial).
  const ruta = useRef(typeof window !== 'undefined' ? window.location.pathname : '');
  useEffect(() => {
    if (urlId == null || !activa) return;
    if (params.get('id') === String(urlId) && params.get('pestana') === activa) return;
    setParams((p) => { const n = new URLSearchParams(p); n.set('id', String(urlId)); n.set('pestana', activa); return n; }, { replace: true });
  }, [urlId, activa]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    // Al cerrar (no al cambiar de pantalla: entonces la dirección ya es otra).
    if (urlId == null || window.location.pathname !== ruta.current) return;
    setParams((p) => { const n = new URLSearchParams(p); n.delete('id'); n.delete('pestana'); [...n.keys()].filter((k) => k.startsWith('sub_')).forEach((k) => n.delete(k)); return n; }, { replace: true });
  }, [urlId]); // eslint-disable-line react-hooks/exhaustive-deps
  // `rastro` (01/12/2026): nombre corto de la ficha que las ventanas abiertas desde dentro
  // anteponen a su título (contexts/RastroFicha.jsx). Sin él, no se antepone nada.
  const valorRastro = useMemo(() => ({ ficha: rastro || null, pestana: actual?.etiqueta || null }), [rastro, actual?.etiqueta]);

  return (
    <RastroFicha.Provider value={valorRastro}>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-modal-backdrop/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className={`animate-in zoom-in-95 flex max-h-[92vh] w-full ${ancho} flex-col overflow-hidden rounded-3xl border border-border bg-surface1 shadow-2xl duration-200`}>
        <div className="flex items-start justify-between gap-4 border-b border-border bg-surface2 px-6 pt-5">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-black leading-none tracking-tight text-on-background">{titulo}</h2>
            {subtitulo && <p className="mt-2 text-xs font-bold uppercase tracking-widest text-on-surface2">{subtitulo}</p>}
            <div role="tablist" className="tab-bar mt-4">
              {pestanas.map((p) => {
                const desactivada = p.requiereGuardado && !guardado;
                return (
                  <button
                    key={p.id} type="button" role="tab" aria-selected={p.id === activa} disabled={desactivada}
                    title={desactivada ? p.ayudaDesactivada : undefined}
                    onClick={() => setActiva(p.id)}
                    /* Colores de pestaña del tema (styles/utilities.css, 03/10/2026). */
                    className={`tab-base ${!desactivada && p.id === activa ? 'tab-active' : ''}`}
                  >
                    {p.etiqueta}{p.contador != null ? ` · ${p.contador}` : ''}
                  </button>
                );
              })}
            </div>
          </div>
          <button type="button" onClick={onCerrar} aria-label={etiquetaCerrar} className="mt-1 rounded-full p-2 text-on-surface2 transition-colors hover:bg-surface-hover hover:text-on-surface-hover"><X size={20} /></button>
        </div>
        <div role="tabpanel" className="tab-content custom-scrollbar flex-1 overflow-y-auto rounded-none border-0 p-6">{actual?.contenido}</div>
      </div>
    </div>
    </RastroFicha.Provider>
  );
}
