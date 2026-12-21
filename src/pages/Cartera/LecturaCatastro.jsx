/**
 * LecturaCatastro.jsx — al subir (o con «Leer» en su fila) un documento CATASTRAL o un recibo
 * del IBI, se lee y se enseña, campo a campo, el valor actual y el leído
 * (components/Documentos/ComparadorCampos.jsx), como la nota simple (01/12/2026).
 *
 * Documentos: ficha catastral, certificados de valor catastral / valor de referencia y recibos
 * del IBI (estos, en la pestaña Facturas, después de sus datos para Hacienda).
 * Van a la ficha: referencia catastral, superficie construida, año de construcción, valor
 * catastral total y de construcción, año del valor y la marca de revisado (si el documento dice
 * el año de la ponencia). El suelo, el % de construcción y el valor de referencia se enseñan,
 * pero no se guardan (se calculan o son informativos).
 *
 * Un documento de un año POSTERIOR o igual al guardado propone sus valores; uno ANTERIOR, no
 * (se avisa y se pueden elegir a mano).
 *
 * API: POST /propiedades/:id/catastro/leer · PATCH /propiedades/:id/campos
 */
import React, { useEffect, useState } from 'react';
import { ScanText, Sparkles, Check } from 'lucide-react';
import Button from '../../components/UI/Button';
import { VentanaModal, AvisoError, AvisoAtencion, Ayuda } from '../../components/UI/TemaPagina';
import ComparadorCampos, { eleccionInicial, cambiosElegidos } from '../../components/Documentos/ComparadorCampos';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), 'Content-Type': 'application/json' } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : (b.message || `Error ${r.status}`));
  return b;
}

/** Categorías de documento que se leen con este lector. */
export const CATEGORIAS_CATASTRO = ['FICHA_CATASTRAL', 'CERTIFICADO_DEL_VALOR_DE_REF_CATASTR', 'IBI'];
/** Campos que se proponen como los del documento si este es del mismo año o posterior. */
const CAMPOS_DEL_ANYO = ['valor_catastral', 'valor_catastral_construccion', 'anyo_valor_catastral', 'catastral_revisado'];

const eur = (n) => (n == null ? '—' : `${Number(n).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`);

export default function LecturaCatastro({ propiedadId, archivo, posicion, onCerrar, onAplicado }) {
  const { t } = useTmTr('Propiedades');
  const CAMPOS = [
    { c: 'ref_catastral', nombre: t('ref_catastral', 'Referencia catastral') },
    { c: 'superficie_construida', nombre: t('superficie_construida', 'Superficie construida (m²)'), tipo: 'numero' },
    { c: 'anyo_construccion', nombre: t('anyo_construccion', 'Año de construcción'), tipo: 'numero' },
    { c: 'valor_catastral', nombre: t('valor_catastral', 'Valor catastral (€)'), tipo: 'importe' },
    { c: 'valor_catastral_construccion', nombre: t('valor_catastral_construccion', 'De construcción (€)'), tipo: 'importe' },
    { c: 'anyo_valor_catastral', nombre: t('anyo_valor_catastral', 'Año del recibo IBI'), tipo: 'numero' },
    { c: 'catastral_revisado', nombre: t('catastral_revisado', 'Valor catastral revisado (imputación 1,1 %)'), tipo: 'lista', sinOtro: true,
      opciones: [['1', t('revisado_si', 'Revisado (1,1 %)')], ['0', t('revisado_no', 'No revisado (2 %)')]] },
  ];
  const [lectura, setLectura] = useState(null);     // { leidos, extra, actuales, anterior, leido_por, avisos }
  const [eleccion, setEleccion] = useState({});
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');

  const leer = async (modo) => {
    setOcupado(modo); setError('');
    try {
      const { data } = await pedir(`/propiedades/${propiedadId}/catastro/leer`, { method: 'POST', body: JSON.stringify({ archivo_id: archivo.id, modo }) });
      setLectura(data);
      const e = eleccionInicial(CAMPOS, data.leidos, data.actuales);
      // Del mismo año o posterior: se proponen los valores del documento (cada año cambian).
      if (!data.anterior) for (const c of CAMPOS_DEL_ANYO) if (e[c]) e[c] = { ...e[c], opcion: 'leido' };
      setEleccion(e);
    } catch (err) { setError(err.message); }
    finally { setOcupado(''); }
  };
  useEffect(() => { leer('propio'); }, [archivo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const cambios = lectura ? cambiosElegidos(CAMPOS, lectura.leidos, lectura.actuales, eleccion) : {};
  const n = Object.keys(cambios).length;

  const aplicar = async () => {
    if (!n) return onCerrar();
    setOcupado('aplicar'); setError('');
    try {
      await pedir(`/propiedades/${propiedadId}/campos`, { method: 'PATCH', body: JSON.stringify(cambios) });
      await onAplicado?.(cambios);
      onCerrar();
    } catch (err) { setError(err.message); }
    finally { setOcupado(''); }
  };

  const x = lectura?.extra || {};
  return (
    <VentanaModal titulo={`${t('catastro_titulo', 'Datos catastrales')}${posicion ? ` · ${posicion}` : ''}`} icono={<ScanText size={20} />} onCerrar={() => !ocupado && onCerrar()} ancho="max-w-5xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Ayuda>
            {archivo.nombre_original || archivo.nombre}
            {lectura?.leido_por ? ` · ${t('leido_por', 'Leído con')} ${lectura.leido_por}` : ''}
          </Ayuda>
          <Button type="button" variant="secondary" size="sm" loading={ocupado === 'ia'} disabled={Boolean(ocupado)} leftIcon={<Sparkles size={16} />} onClick={() => leer('ia')}>
            {t('leer_ia', 'Leer con IA')}
          </Button>
        </div>
        <Ayuda>{t('catastro_destino', 'Los datos van a la ficha de la propiedad (pestaña Datos). El suelo y el % de construcción se calculan con el total y la construcción.')}</Ayuda>
        <AvisoError>{error}</AvisoError>
        {lectura?.avisos?.map((a) => <AvisoAtencion key={a}>{a}</AvisoAtencion>)}
        {ocupado === 'propio' && !lectura && <Ayuda>{t('leyendo', 'Leyendo el documento…')}</Ayuda>}
        {(x.valor_catastral_suelo != null || x.pct_construccion != null) && (
          <ul className="space-y-1 rounded-2xl border border-border px-4 py-3 text-sm font-bold">
            <li>{t('catastro_suelo', 'Valor del suelo (del documento)')}: <span className="font-mono">{eur(x.valor_catastral_suelo)}</span></li>
            <li>{t('catastro_pct', '% de construcción sobre el total')}: <span className="font-mono">{x.pct_construccion == null ? '—' : `${String(x.pct_construccion).replace('.', ',')} %`}</span></li>
          </ul>
        )}
        {/* Botones encima de la tabla de datos (04/11/2026, norma del usuario): se ven sin bajar. */}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={Boolean(ocupado)} onClick={onCerrar}>{t('no_cambiar', 'No cambiar nada')}</Button>
          <Button type="button" loading={ocupado === 'aplicar'} disabled={Boolean(ocupado) || !lectura} leftIcon={<Check size={16} />} onClick={aplicar}>
            {n ? `${t('aplicar', 'Aplicar')} (${n})` : t('aplicar', 'Aplicar')}
          </Button>
        </div>
        {lectura && <ComparadorCampos campos={CAMPOS} leidos={lectura.leidos} actuales={lectura.actuales} eleccion={eleccion} t={t}
          onElegir={(c, cambio) => setEleccion((e) => ({ ...e, [c]: { ...e[c], ...cambio } }))} />}
      </div>
    </VentanaModal>
  );
}
