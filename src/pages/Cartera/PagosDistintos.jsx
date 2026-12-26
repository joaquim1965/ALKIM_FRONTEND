/**
 * PagosDistintos.jsx — pagos distintos de la mensualidad de un contrato (14/12/2026, petición del usuario).
 * Meses en que se cobró otro importe sin cambiar el contrato (tabla im_contract_payment).
 * Se ven Mes, Importe cobrado y Motivo. Lo usan Conciliaciones y la declaración.
 * Va dentro del formulario del contrato: sin <form> propio (Intro no envía el contrato).
 */
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useState } from 'react';
import { Trash2 } from 'lucide-react';
import Button from '../../components/UI/Button';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte, textoAImporte } from '../../utils/format';
import { AvisoError, Ayuda, TablaTema, claseFila, TD, BotonFila, FilaVacia, MICRO } from '../../components/UI/TemaPagina';

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : (b.message || `Error ${r.status}`));
  return b;
}
const mesEs = (m) => (m ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : '');

/**
 * 17/12/2026 (petición del usuario): el mes se escribe con número (1-12) y el año aparte, y «Guardar» del contrato
 * añade también lo escrito aquí sin pulsar «Añadir» (`guardarPendiente`, por ref).
 */
const PagosDistintos = forwardRef(function PagosDistintos({ propiedadId, contratoId, puedeEscribir }, ref) {
  const { t } = useTmTr('Contratos');
  const base = `/propiedades/${propiedadId}/contratos/${contratoId}/pagos`;
  const [filas, setFilas] = useState(null);
  const [nuevo, setNuevo] = useState({ mesNum: '', anio: String(new Date().getFullYear()), importe: '', motivo: '' });
  // AAAA-MM a partir de mes y año; null si no es válido.
  const mesDe = (n) => {
    const m = Number(n.mesNum); const a = Number(n.anio);
    return Number.isInteger(m) && m >= 1 && m <= 12 && Number.isInteger(a) && a >= 2000 && a <= 2100 ? `${a}-${String(m).padStart(2, '0')}` : null;
  };
  const listo = Boolean(mesDe(nuevo)) && nuevo.importe !== '';
  const [quitando, setQuitando] = useState(null);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    try { setFilas((await pedir(base)).data || []); } catch (e) { setError(e.message); setFilas([]); }
  }, [base]);
  useEffect(() => { cargar(); }, [cargar]);

  const anadir = async () => {
    if (!listo) return false;
    setOcupado(true); setError('');
    try {
      await pedir(base, { method: 'POST', body: JSON.stringify({ mes: mesDe(nuevo), importe: textoAImporte(nuevo.importe) ?? String(nuevo.importe), motivo: nuevo.motivo }) });
      setNuevo((n) => ({ mesNum: '', anio: n.anio, importe: '', motivo: n.motivo }));
      await cargar();
      return true;
    } catch (e) { setError(e.message); throw e; } finally { setOcupado(false); }
  };
  // Lo llama «Guardar» del contrato: si hay un mes escrito y completo, lo añade; si está a medias, avisa.
  useImperativeHandle(ref, () => ({
    guardarPendiente: async () => {
      const algo = nuevo.mesNum !== '' || nuevo.importe !== '';
      if (!algo) return;
      if (!listo) throw new Error(t('pagos_incompleto', 'Pagos distintos: falta el mes (1-12), el año o el importe del mes que has empezado a escribir.'));
      await anadir();
    },
  }));
  const quitar = async (id) => {
    setOcupado(true); setError('');
    try { await pedir(`${base}/${id}`, { method: 'DELETE' }); setQuitando(null); await cargar(); }
    catch (e) { setError(e.message); } finally { setOcupado(false); }
  };
  const intro = (e) => { if (e.key === 'Enter') { e.preventDefault(); anadir().catch(() => {}); } };
  const cambia = (k) => (e) => setNuevo((n) => ({ ...n, [k]: e.target.value }));

  return (
    <div className="space-y-3 sm:col-span-full">
      <h4 className="font-black tracking-tight text-on-surface2">{t('pagos_titulo', 'Pagos distintos de la mensualidad')}</h4>
      <Ayuda>{t('pagos_ayuda', 'Meses en que se cobró otro importe sin cambiar el contrato. Se usan en Conciliaciones y en la declaración.')}</Ayuda>
      <AvisoError>{error}</AvisoError>
      <TablaTema className="w-fit" columnas={[
        { texto: t('pagos_mes', 'Mes') }, { texto: t('pagos_importe', 'Importe cobrado (€)'), derecha: true }, { texto: t('pagos_motivo', 'Motivo') }, { texto: '' },
      ]}>
        {filas && !filas.length && <FilaVacia columnas={4}>{t('pagos_vacio', 'Ningún mes con otro importe.')}</FilaVacia>}
        {(filas || []).map((x, i) => (
          <tr key={x.id} className={claseFila(i)}>
            <td className={`${TD} font-mono`}>{mesEs(x.mes)}</td>
            <td className={`${TD} text-right font-mono`}>{formatImporte(x.importe, '')}</td>
            <td className={TD}>{x.motivo || ''}</td>
            <td className={`${TD} whitespace-nowrap`}>
              {puedeEscribir && (quitando === x.id ? (
                <span className="inline-flex gap-2">
                  <button type="button" disabled={ocupado} onClick={() => quitar(x.id)}
                    className={`rounded-md border-2 border-destructive bg-destructive px-2 py-1 text-on-destructive ${MICRO}`}>{t('pagos_quitar', 'Quitar')}</button>
                  <button type="button" onClick={() => setQuitando(null)} className={`rounded-md border border-current px-2 py-1 ${MICRO}`}>{t('cancelar', 'Cancelar')}</button>
                </span>
              ) : <BotonFila icono={<Trash2 size={15} />} titulo={`${t('pagos_quitar', 'Quitar')} ${mesEs(x.mes)}`} onClick={() => setQuitando(x.id)} />)}
            </td>
          </tr>
        ))}
      </TablaTema>
      {puedeEscribir && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1"><span className={MICRO}>{t('pagos_mes_num', 'Mes (1-12)')}</span>
            <input type="number" min="1" max="12" step="1" value={nuevo.mesNum} onChange={cambia('mesNum')} onKeyDown={intro} className="input-base w-[7ch] px-3 py-2 text-right text-sm font-mono" />
          </label>
          <label className="flex flex-col gap-1"><span className={MICRO}>{t('pagos_anio', 'Año')}</span>
            <input type="number" min="2000" max="2100" step="1" value={nuevo.anio} onChange={cambia('anio')} onKeyDown={intro} className="input-base w-[8ch] px-3 py-2 text-right text-sm font-mono" />
          </label>
          <label className="flex flex-col gap-1"><span className={MICRO}>{t('pagos_importe', 'Importe cobrado (€)')}</span>
            <input inputMode="decimal" value={nuevo.importe} onChange={cambia('importe')} onKeyDown={intro} className="input-base w-[12ch] px-3 py-2 text-right text-sm font-mono" />
          </label>
          <label className="flex flex-col gap-1"><span className={MICRO}>{t('pagos_motivo', 'Motivo')}</span>
            <input maxLength={255} value={nuevo.motivo} onChange={cambia('motivo')} onKeyDown={intro} className="input-base w-[40ch] px-3 py-2 text-sm" />
          </label>
          <Button type="button" onClick={() => anadir().catch(() => {})} loading={ocupado} disabled={!listo}>{t('pagos_anadir', 'Añadir')}</Button>
        </div>
      )}
    </div>
  );
});

export default PagosDistintos;
