/**
 * PopupVerificacion.jsx — aviso de extractos que no cuadran (14/12/2026, petición del usuario).
 *
 * Tras cada tanda de descargas y cada carga manual, el backend comprueba la cadena de saldos de todas
 * las cuentas (BACKEND services/verificaExtractos.js). Si todo cuadra, no sale nada. Si alguna cuenta
 * falla, sale esta ventana con la cuenta, el día y qué parece (repetido, hueco o diferencia con el
 * banco). «Entendido» la cierra hasta la próxima verificación que vuelva a fallar.
 * Se monta en MainLayout (sale en cualquier pantalla). Todo el texto es seleccionable.
 */
import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../UI';
import { apiFetch, authHeaders } from '../../services/api';
import { useStore } from '../../hooks/useStore';
import { useTmTr } from '../../contexts/TmTrContext';
import { VentanaModal } from '../UI/TemaPagina';
import { formatFechaDocumento } from '../../utils/format';

const LLAVE_VISTO = 'alkim.verificacion.vista';
const CADA = 60 * 1000;
const fechaEs = formatFechaDocumento;
const euros = (n) => `${Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

const PopupVerificacion = () => {
  const { isAuthenticated, can } = useStore();
  const { t } = useTmTr('VerificaExtractos');
  const puedeVer = isAuthenticated && can('ban_transaction', 'Read');
  const [resultado, setResultado] = useState(null);
  const [visto, setVisto] = useState(() => { try { return window.localStorage.getItem(LLAVE_VISTO); } catch { return null; } });

  useEffect(() => {
    if (!puedeVer) return undefined;
    let vivo = true;
    const consultar = async () => {
      try {
        const r = await apiFetch('/bancos/verificacion', { headers: authHeaders() });
        const b = await r.json().catch(() => ({}));
        if (vivo && r.ok) setResultado(b.data || null);
      } catch { /* sin conexión: se reintenta */ }
    };
    consultar();
    const id = setInterval(consultar, CADA);
    return () => { vivo = false; clearInterval(id); };
  }, [puedeVer]);

  if (!puedeVer || !resultado?.id || !(resultado.fallos || []).length || visto === resultado.id) return null;

  const cerrar = () => {
    try { window.localStorage.setItem(LLAVE_VISTO, resultado.id); } catch { /* modo privado */ }
    setVisto(resultado.id);
  };
  const tipo = (x) => t(`tipo_${x}`, { REPETIDO: 'Movimiento repetido', HUECO: 'Faltan movimientos', BANCO: 'No coincide con el banco' }[x] || x);

  return (
    <VentanaModal titulo={t('titulo', 'Extractos que no cuadran')} icono={<AlertTriangle size={22} />} ancho="max-w-2xl" onCerrar={cerrar}>
      <div className="space-y-4">
        <p className="font-bold">{t('intro', 'Al comprobar la cadena de saldos (saldo anterior + importe = saldo del movimiento) estas cuentas no cuadran:')}</p>
        <ul className="space-y-3">
          {resultado.fallos.map((f) => (
            <li key={f.cuenta_id} className="rounded-2xl border-2 border-destructive p-4">
              <div className="font-black tracking-tight">{f.cuenta}</div>
              <div className="text-sm font-bold">{tipo(f.tipo)} · {t('dia', 'día')} <span className="font-mono">{fechaEs(f.dia)}</span></div>
              <p className="mt-1 text-sm">{f.explicacion}</p>
              {f.movimiento && (
                <p className="mt-1 text-sm">
                  {t('movimiento', 'Movimiento')} {f.movimiento.id}: <span className="font-mono">{euros(f.movimiento.importe)}</span> → {t('saldo', 'saldo')} <span className="font-mono">{euros(f.movimiento.saldo)}</span> · {f.movimiento.concepto}
                </p>
              )}
            </li>
          ))}
        </ul>
        <p className="text-sm">{t('pie', 'Revisa esos días en Tesorería ▸ Movimientos. Este aviso no vuelve a salir hasta la próxima comprobación que falle.')}</p>
        <div className="flex justify-end"><Button onClick={cerrar}>{t('entendido', 'Entendido')}</Button></div>
      </div>
    </VentanaModal>
  );
};

export default PopupVerificacion;
