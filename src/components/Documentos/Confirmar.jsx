/**
 * Confirmar.jsx — ventana «¿…?» con Aceptar (elegido; Intro) y Cancelar (Esc) (28/10/2026; en su archivo desde el
 * 11/12/2026, antes dentro de VisorFactura.jsx). La usan el visor de facturas, la edición de etiquetas y el campo
 * «Casilla IRPF».
 */
import React, { useEffect, useRef } from 'react';

/** «¿Guardar cambios?»: Aceptar elegido; Intro = Aceptar, Esc = Cancelar. Exportado (11/12/2026) para otras confirmaciones. */
export default function Confirmar({ texto, onAceptar, onCancelar, t }) {
  const aceptar = useRef(null);
  useEffect(() => {
    aceptar.current?.focus();
    const tecla = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onAceptar(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancelar(); }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [onAceptar, onCancelar]);
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-modal-backdrop/80 p-4" role="alertdialog" aria-modal="true" aria-label={texto}>
      <div className="w-full max-w-md space-y-5 rounded-3xl border border-border bg-surface1 p-6 text-on-surface1 shadow-2xl">
        <p className="text-lg font-black">{texto}</p>
        <div className="flex justify-end gap-2">
          <button ref={aceptar} type="button" onClick={onAceptar}
            className="rounded-xl border-2 border-primary-border bg-primary px-5 py-2 text-sm font-black text-on-primary outline-none ring-offset-2 focus:ring-4 focus:ring-primary">{t('aceptar', 'Aceptar')}</button>
          <button type="button" onClick={onCancelar}
            className="rounded-xl border-2 border-border px-5 py-2 text-sm font-black hover:bg-surface-hover hover:text-on-surface-hover">{t('cancelar', 'Cancelar')}</button>
        </div>
      </div>
    </div>
  );
}

