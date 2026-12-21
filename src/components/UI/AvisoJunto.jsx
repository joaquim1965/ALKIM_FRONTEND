/**
 * AvisoJunto.jsx — los avisos de la app salen al lado de lo que se ha pulsado (17/12/2026, petición del usuario).
 *
 * Antes, cada `window.alert(...)` de la app sacaba la ventana del navegador arriba del todo, lejos del botón
 * pulsado (p. ej. la papelera de «Borrar tipo»), y el usuario no la veía. Este componente sustituye
 * `window.alert` en toda la app (se monta en MainLayout): guarda dónde fue el último clic (o qué elemento
 * tenía el foco, si fue con el teclado) y dibuja el aviso pegado a ese elemento, recolocado para que el
 * mensaje se vea entero dentro de la pantalla. Texto seleccionable y leído en voz alta (role="alertdialog").
 * «Aceptar», Intro o Esc lo cierran y el foco vuelve al botón pulsado.
 *
 * `window.confirm` sigue siendo el del navegador: tiene que devolver sí/no en el acto y no se puede sustituir
 * sin cambiar cada llamada.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { useTmTr } from '../../contexts/TmTrContext';

const MARGEN = 8;      // distancia mínima al borde de la pantalla
const SEPARACION = 10; // distancia al elemento pulsado

export default function AvisoJunto() {
  const { t } = useTmTr('AvisoJunto');
  const [aviso, setAviso] = useState(null);   // { texto, ancla: DOMRect | null, origen: Element | null }
  const [pos, setPos] = useState(null);
  const caja = useRef(null);
  const boton = useRef(null);
  const ultimo = useRef(null);                 // último elemento pulsado

  // Último elemento pulsado o con foco: el aviso sale a su lado.
  useEffect(() => {
    const anotar = (e) => { if (e.target instanceof Element && !caja.current?.contains(e.target)) ultimo.current = e.target; };
    document.addEventListener('pointerdown', anotar, true);
    document.addEventListener('keydown', anotar, true);
    const original = window.alert;
    window.alert = (mensaje) => {
      const origen = (ultimo.current?.isConnected && ultimo.current) || document.activeElement || null;
      const el = origen?.closest?.('button, a, [role="button"], input, select, label') || origen;
      setAviso({ texto: String(mensaje ?? ''), ancla: el?.getBoundingClientRect?.() || null, origen: el });
    };
    return () => {
      document.removeEventListener('pointerdown', anotar, true);
      document.removeEventListener('keydown', anotar, true);
      window.alert = original;
    };
  }, []);

  // Colocación: a la derecha del elemento; si no cabe, a la izquierda; y si tampoco, debajo o encima.
  // Siempre dentro de la pantalla, para que el mensaje se lea entero.
  useLayoutEffect(() => {
    if (!aviso || !caja.current) { setPos(null); return; }
    const w = caja.current.offsetWidth; const h = caja.current.offsetHeight;
    const vw = window.innerWidth; const vh = window.innerHeight;
    const a = aviso.ancla;
    let left; let top;
    if (!a || (!a.width && !a.height)) { left = (vw - w) / 2; top = (vh - h) / 3; }
    else if (a.right + SEPARACION + w <= vw - MARGEN) { left = a.right + SEPARACION; top = a.top + a.height / 2 - h / 2; }
    else if (a.left - SEPARACION - w >= MARGEN) { left = a.left - SEPARACION - w; top = a.top + a.height / 2 - h / 2; }
    else if (a.bottom + SEPARACION + h <= vh - MARGEN) { left = a.left + a.width / 2 - w / 2; top = a.bottom + SEPARACION; }
    else { left = a.left + a.width / 2 - w / 2; top = a.top - SEPARACION - h; }
    left = Math.max(MARGEN, Math.min(left, vw - w - MARGEN));
    top = Math.max(MARGEN, Math.min(top, vh - h - MARGEN));
    setPos({ left, top });
  }, [aviso]);

  useEffect(() => { if (pos) boton.current?.focus(); }, [pos]);

  if (!aviso) return null;
  const cerrar = () => { const o = aviso.origen; setAviso(null); if (o?.isConnected) o.focus?.(); };
  const teclas = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); cerrar(); } };

  return createPortal(
    <div className="fixed inset-0 z-[10000]" onPointerDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div
        ref={caja}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="aviso-junto-texto"
        onKeyDown={teclas}
        style={{ position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', maxWidth: `min(28rem, calc(100vw - ${MARGEN * 2}px))`, maxHeight: `calc(100vh - ${MARGEN * 2}px)` }}
        className="flex flex-col gap-3 overflow-auto rounded-2xl border-2 border-destructive bg-surface1 p-4 text-on-surface1 shadow-xl select-text"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle size={22} className="mt-0.5 shrink-0 text-destructive" aria-hidden="true" />
          <p id="aviso-junto-texto" className="whitespace-pre-line font-bold leading-snug">{aviso.texto}</p>
        </div>
        <div className="flex justify-end">
          <button ref={boton} type="button" onClick={cerrar}
            className="rounded-xl bg-primary px-5 py-2 font-bold text-on-primary hover:bg-primary-hover focus:outline-none focus:ring-2 focus:ring-ring">
            {t('aceptar', 'Aceptar')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
