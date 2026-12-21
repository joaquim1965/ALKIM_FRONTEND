/**
 * VentanaEnlace — el enlace de «Leer y firmar» de una persona, para dárselo por otro medio, por ejemplo WhatsApp
 * (19/12/2026, petición del usuario). Es el mismo que recibió por correo (POST /firmas/:id/firmantes/:firmante/enlace).
 */
import React, { useState } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import Button from '../UI/Button';
import { AvisoAtencion, AvisoOk, CLASE_INPUT } from '../UI/TemaPagina';
import { VentanaEmergente } from '../UI/ZonaArchivos';
import { useTmTr } from '../../contexts/TmTrContext';

export default function VentanaEnlace({ enlace, hasta, onCerrar }) {
  const { t } = useTmTr('Firmas'); const [copiado, setCopiado] = useState(null);
  const copiar = async () => { try { await navigator.clipboard.writeText(enlace.url); setCopiado(true); } catch { setCopiado(false); } };
  return (
    <VentanaEmergente titulo={`${t('enlace_de', 'Enlace para firmar de')} ${enlace.nombre}`} onCerrar={onCerrar}>
      <div className="space-y-4">
        <p className="select-text text-sm font-bold">{t('enlace_ayuda', 'Es el mismo enlace que recibió por correo. Puede firmar hasta el')} {hasta}.</p>
        <input readOnly aria-label={t('enlace', 'Enlace')} className={CLASE_INPUT} value={enlace.url} onFocus={(e) => e.target.select()} />
        <AvisoAtencion><span className="select-text">{t('enlace_aviso', 'Dáselo solo a esa persona: quien lo tenga puede firmar en su nombre. Si lo abres tú, constará como abierto desde tu ordenador.')}</span></AvisoAtencion>
        {copiado && <AvisoOk>{t('enlace_copiado', 'Enlace copiado. Ya puedes pegarlo.')}</AvisoOk>}
        {copiado === false && <AvisoAtencion><span className="select-text">{t('enlace_no_copiado', 'El navegador no ha dejado copiar. Pulsa en el enlace y usa Ctrl + C.')}</span></AvisoAtencion>}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" leftIcon={<ExternalLink size={18} />} onClick={() => window.open(enlace.url, '_blank', 'noopener')}>{t('abrir_pagina', 'Abrir la página')}</Button>
          <Button autoFocus leftIcon={<Copy size={18} />} onClick={copiar}>{t('copiar_enlace', 'Copiar enlace')}</Button>
        </div>
      </div>
    </VentanaEmergente>
  );
}
