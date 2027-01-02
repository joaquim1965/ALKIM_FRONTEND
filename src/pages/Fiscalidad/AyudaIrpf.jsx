/**
 * AyudaIrpf — «i» junto al título de Fiscalidad ▸ Declaración IRPF (02/01/2027, petición del usuario): abre una ventana que
 * explica, para quien no lo conozca, cómo se calcula la renta de un piso. Textos: translations/AyudaIrpf.js (4 idiomas).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useTmTr } from '../../contexts/TmTrContext';
import { VentanaModal } from '../../components/UI/TemaPagina';

const APARTADOS = [
  ['resumen_t', ['resumen_1', 'resumen_2']],
  ['ingresos_t', ['ingresos_1', 'ingresos_2', 'ingresos_3']],
  ['facturas_t', ['facturas_1', 'facturas_2', 'facturas_3', 'facturas_4']],
  ['dias_t', ['dias_1', 'dias_2', 'dias_3', 'dias_4']],
  ['amort_t', ['amort_1', 'amort_2']],
  ['conc_t', null],   // casos + aviso
  ['limite_t', ['limite_1', 'limite_2']],
  ['revisar_t', ['revisar_1', 'revisar_2', 'revisar_3']],
];
const CASOS = ['conc_abono', 'conc_sin', 'conc_com', 'conc_alq'];

export default function AyudaIrpf() {
  const { t } = useTmTr('AyudaIrpf');
  const [abierta, setAbierta] = useState(false);
  const boton = useRef(null);
  const cerrar = () => { setAbierta(false); boton.current?.focus(); };
  useEffect(() => {
    if (!abierta) return undefined;
    const tecla = (e) => { if (e.key === 'Escape') { setAbierta(false); boton.current?.focus(); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierta]);
  return (
    <>
      <button ref={boton} type="button" onClick={() => setAbierta(true)} aria-haspopup="dialog" aria-label={t('titulo')} title={t('titulo')}
        className="inline-flex shrink-0 rounded-full text-on-background hover:bg-surface-hover hover:text-on-surface-hover"><Info size={20} aria-hidden="true" /></button>
      {abierta && (
        <VentanaModal icono={<Info size={20} />} titulo={t('titulo')} onCerrar={cerrar}>
          <div className="select-text space-y-5 text-sm">
            {APARTADOS.map(([titulo, lineas]) => (
              <section key={titulo} className="space-y-2">
                <h3 className="text-base font-black">{t(titulo)}</h3>
                {lineas ? (
                  <ul className="list-disc space-y-1 pl-5">{lineas.map((l) => <li key={l}>{t(l)}</li>)}</ul>
                ) : (
                  <>
                    <ul className="list-disc space-y-1 pl-5">{CASOS.map((c) => <li key={c}><strong>{t(`${c}_c`)}:</strong> {t(c)}</li>)}</ul>
                    <p className="rounded-2xl border-2 border-warning-border px-4 py-3 font-bold">{t('conc_aviso')}</p>
                  </>
                )}
              </section>
            ))}
          </div>
        </VentanaModal>
      )}
    </>
  );
}
