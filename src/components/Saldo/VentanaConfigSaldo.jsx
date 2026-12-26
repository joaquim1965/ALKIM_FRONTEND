import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Toggle } from '../UI';
import EditorGrupos from './EditorGrupos';
import InputNumero from '../UI/InputNumero';

/**
 * Configuración del panel de Saldo.
 *
 * Hasta el 13/12/2026 la parte de abajo era el JSON de la configuración, para
 * editarlo a mano (idea del 26/08/2026: «el orden es el orden del fichero»).
 * Petición del usuario: agrupar y ordenar las cuentas con controles, no
 * escribiendo texto. Ahora todo se hace con controles:
 *
 *   - límites, periodo y días de aviso (como antes);
 *   - «Mostrar las cuentas desactivadas» (Toggle);
 *   - grupos: el mismo editor que la vista «Grupos» del panel (EditorGrupos.jsx):
 *     grupo de cada cuenta, ▲ ▼ para ordenarlas, crear, ordenar y borrar grupos.
 *
 * La lista de «bancos que piden código» se quitó el mismo día: el botón ⟳ ya lanza
 * todas las cuentas por la tanda y el popup de descargas pide el código si hace falta.
 *
 * Aquí nada se guarda hasta pulsar «Guardar»: el editor de grupos trabaja sobre
 * la copia de la ventana. La configuración sigue siendo el mismo JSON en
 * `s_setting` (clave «panel.saldo», BACKEND services/situacionConfig.js).
 */

export default function VentanaConfigSaldo({ config, cuentas = [], t, onCerrar, onGuardar, guardando }) {
  const [dicho, setDicho] = useState(config);

  useEffect(() => { setDicho(config); }, [config]);

  const cambiado = useMemo(() => JSON.stringify(dicho) !== JSON.stringify(config), [dicho, config]);

  const cambiar = (campo, valor) => setDicho((previo) => (campo === 'limites'
    ? { ...previo, limites: { ...previo.limites, ...valor } }
    : { ...previo, [campo]: valor }));

  const numero = (valor) => Math.max(0, Number(valor) || 0);

  const cerrar = () => onCerrar();

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-modal-backdrop/80 p-5"
      onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}
      role="dialog" aria-modal="true" aria-label={t('configurar')}
    >
      <div className="flex h-[min(760px,100%)] w-[min(700px,100%)] flex-col overflow-hidden rounded-2xl border-2 border-border bg-surface1 text-on-surface1 shadow-shadow">
        <header className="flex items-center gap-2 border-b-2 border-border px-4 py-3">
          <h2 className="flex-1 text-lg font-black">{t('configurar')}</h2>
          <button type="button" onClick={cerrar} title={t('cerrar')} aria-label={t('cerrar')}
                  className="grid h-8 w-8 place-items-center rounded-lg border-2 border-border bg-surface2 hover:border-primary">
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {/* Los tres límites, en una fila */}
          <div className="flex flex-wrap gap-3 border-b-2 border-border px-4 py-3">
            {[
              { id: 'rojo',  et: t('limite_rojo'),  color: 'bg-destructive-border' },
              { id: 'ambar', et: t('limite_ambar'), color: 'bg-warning-border' },
              { id: 'alto',  et: t('limite_alto'),  color: 'bg-info-border' },
            ].map((campo) => (
              <label key={campo.id} className="flex min-w-0 flex-col gap-1 text-xs font-black">
                <span className="flex items-center gap-2 truncate">
                  <i className={`h-3 w-3 shrink-0 rounded ${campo.color}`} />{campo.et}
                </span>
                <InputNumero dec={2}
                  value={dicho?.limites?.[campo.id] ?? 0}
                  onChange={(e) => cambiar('limites', { [campo.id]: numero(e.target.value) })}
                  className="w-[8rem] rounded-lg border-2 border-border bg-surface2 px-2 py-1.5 text-right font-mono text-base font-black text-on-surface2 outline-none focus:border-primary"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-3 border-b-2 border-border px-4 py-3">
            <label className="flex flex-col gap-1 text-xs font-black">
              {t('periodo')}
              <select
                value={dicho?.periodo || 'mes'}
                onChange={(e) => cambiar('periodo', e.target.value)}
                className="w-[12rem] rounded-lg border-2 border-border bg-surface2 px-2 py-1.5 text-sm font-bold text-on-surface2 outline-none focus:border-primary"
              >
                <option value="mes">{t('periodo_mes')}</option>
                <option value="mes_anterior">{t('periodo_mes_anterior')}</option>
                <option value="30dias">{t('periodo_30dias')}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-black">
              {t('dias_atraso')}
              <input
                type="number" min="0" step="1"
                value={dicho?.dias_atraso ?? 2}
                onChange={(e) => cambiar('dias_atraso', numero(e.target.value))}
                className="w-[5rem] rounded-lg border-2 border-border bg-surface2 px-2 py-1.5 text-right font-mono text-base font-black text-on-surface2 outline-none focus:border-primary"
              />
            </label>
            <Toggle
              className="mb-1"
              checked={dicho?.mostrar_desactivadas !== false}
              onChange={(si) => cambiar('mostrar_desactivadas', Boolean(si))}
              label={t('mostrar_desactivadas', 'Mostrar las cuentas desactivadas')}
            />
          </div>

          {/* Grupos y orden de las cuentas */}
          <section className="px-1 pt-3">
            <h3 className="px-3 text-xs font-black">{t('grupos_y_orden', 'Grupos y orden de las cuentas')}</h3>
            <p className="px-3 text-xs text-on-surface2">{t('grupos_ayuda', 'Elige el grupo de cada cuenta y ordénalas con ▲ ▼. Los grupos salen en el panel en el orden de su número.')}</p>
            <EditorGrupos
              config={dicho} cuentas={cuentas} t={t}
              guardando={guardando} onGuardar={(nuevo) => setDicho(nuevo)}
            />
          </section>
        </div>

        <footer className="flex items-center gap-3 border-t-2 border-border px-4 py-3">
          <span className={`flex-1 text-sm font-black text-on-surface2`}>
            {cambiado ? `⚠ ${t('sin_guardar')}` : ''}
          </span>
          <button
            type="button" disabled={!cambiado || guardando}
            onClick={() => onGuardar(dicho)}
            className="rounded-lg border-2 border-primary-border bg-primary px-4 py-2 text-sm font-black text-on-primary disabled:opacity-40"
          >
            {t('guardar')}
          </button>
        </footer>
      </div>
    </div>
  );
}
