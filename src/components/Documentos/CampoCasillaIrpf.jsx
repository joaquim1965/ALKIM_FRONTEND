/**
 * CampoCasillaIrpf.jsx — «Casilla IRPF» de una factura de gastos (11/12/2026, petición del usuario).
 *
 * Por defecto (sin número) se ve, en un tono más suave, la casilla de su carpeta (etiqueta). Al elegir un número se
 * ve el número y la descripción del gasto en el color normal, y esa casilla manda sobre la de la carpeta. Si se elige
 * la opción en blanco, vuelve la de la carpeta. Cada cambio se confirma. Se guarda en el documento
 * (s_files.casilla_irpf); quien lo usa decide cuándo (con «Guardar»).
 *
 * Props: valor ('' = la de su carpeta) · carpeta (texto de la casilla de la carpeta, utils/casillasIrpf destinoIrpf)
 *        · onCambiar(v) · disabled · t (traducción del contexto Documentos).
 */
import React, { useState } from 'react';
import SelectLista from '../UI/SelectLista';
import { CLASE_INPUT } from '../UI/TemaPagina';
import Confirmar from './Confirmar';
import { CASILLAS_IRPF, nombreCasillaIrpf } from '../../utils/casillasIrpf';

export default function CampoCasillaIrpf({ valor = '', carpeta = '', onCambiar, disabled = false, t = (k, d) => d }) {
  const [pendiente, setPendiente] = useState(null);   // casilla elegida, a falta de confirmar
  const deCarpeta = `${carpeta || t('casilla_vacia', '— la de su carpeta —')} (${t('casilla_de_carpeta', 'de su carpeta')})`;
  const textoDe = (v) => (v ? nombreCasillaIrpf(v, t) : deCarpeta);
  return (
    <>
      {/* Sin casilla propia: más suave (cursiva y algo transparente), para que se vea que es la de la carpeta. */}
      <div className={valor ? '' : 'italic opacity-75'}>
        <SelectLista value={valor || ''} disabled={disabled} ariaLabel={t('casilla_irpf', 'Casilla IRPF')} className={CLASE_INPUT}
          onChange={(v) => { if (String(v) !== String(valor || '')) setPendiente(String(v)); }}
          opciones={[
            { value: '', label: deCarpeta },
            ...CASILLAS_IRPF.map(([k, txt]) => ({ value: k, label: k === 'NO' ? t('casilla_irpf_ninguna', txt) : `${k} · ${txt}` })),
          ]} />
      </div>
      {pendiente != null && (
        <Confirmar t={t} texto={t('casilla_confirmar_doc', '¿Cambiar la casilla IRPF de esta factura a «{c}»?').replace('{c}', textoDe(pendiente))}
          onAceptar={() => { onCambiar(pendiente); setPendiente(null); }}
          onCancelar={() => setPendiente(null)} />
      )}
    </>
  );
}
