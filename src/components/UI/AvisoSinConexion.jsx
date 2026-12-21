/**
 * AvisoSinConexion.jsx — ventana común «Conexión temporalmente interrumpida» (02/12/2026,
 * petición del usuario).
 *
 * Cuando el servidor contesta 503 R2_SIN_CONEXION (no hay conexión con el servidor de archivos)
 * a cualquier petición —leer datos con o sin IA, descargar, ver una contraseña, vaciar la
 * papelera, el visor de facturas o de Word/Excel…—, services/api.js lanza el evento
 * `r2-sin-conexion` y esta ventana lo enseña, esté donde esté el usuario. Así el aviso no queda
 * escondido arriba de la página. Va montada una sola vez en App.jsx, por encima de las demás
 * ventanas. «Ver» no la lanza: el aviso sale en la pestaña nueva (utils/avisoVentana.js).
 */
import React, { useEffect, useState } from 'react';
import { CloudOff } from 'lucide-react';
import Button from './Button';
import { VentanaModal } from './TemaPagina';
import { useTmTr } from '../../contexts/TmTrContext';

export default function AvisoSinConexion() {
  const { t } = useTmTr('Comun');
  const [mensaje, setMensaje] = useState('');

  useEffect(() => {
    const abrir = (e) => setMensaje(e.detail?.mensaje || t('sin_conexion_texto', 'Conexión temporalmente interrumpida con el servidor de archivos. Vuelve a intentarlo en unos minutos.'));
    window.addEventListener('r2-sin-conexion', abrir);
    return () => window.removeEventListener('r2-sin-conexion', abrir);
  }, [t]);

  if (!mensaje) return null;
  return (
    <div className="relative z-[60]">
      <VentanaModal titulo={t('sin_conexion_titulo', 'Conexión temporalmente interrumpida')} icono={<CloudOff size={20} />} onCerrar={() => setMensaje('')} ancho="max-w-xl">
        <div className="space-y-5" role="alert">
          <p className="text-base font-bold text-on-background">{mensaje}</p>
          <div className="flex justify-end">
            <Button autoFocus type="button" onClick={() => setMensaje('')}>{t('aceptar', 'Aceptar')}</Button>
          </div>
        </div>
      </VentanaModal>
    </div>
  );
}
