/**
 * ContratosPage — Cartera ▸ Contratos (05/10/2026, sustituye a Unidades: ya no hay UF).
 *
 * Todos los contratos de todas las propiedades: qué se alquila (la propiedad
 * entera o sus espacios), a quién, por cuánto y hasta cuándo. Se crean y editan
 * en la ficha de la propiedad (pestaña Contratos, o «Alquilar» en Espacios);
 * el lápiz abre esa pestaña.
 *
 * API: GET /propiedades/contratos[?terminados=1]
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileSignature } from 'lucide-react';
import DataTable from '../../components/UI/DataTable';
import { CabeceraPagina, Panel, CabeceraPanel, Casilla, AvisoError, SinDato } from '../../components/UI/TemaPagina';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatImporte } from '../../utils/format';

const fechaEs = (f) => (f ? f.split('-').reverse().join('/') : null);
const euros = (v) => (v == null || v === '' ? null : formatImporte(v, ''));

/**
 * Estado de la fianza (16/12/2026): Sin conciliar / Ingresada X / Pendiente de devolver X / Devuelta X
 * (y retenida Y, si no se devolvió entera; lo retenido es lo que cuenta como ingreso en la renta).
 */
function TextoFianza({ f, t }) {
  if (!f) return <SinDato />;
  if (f.estado === 'SIN_CONCILIAR') return <span className="select-text">{t('fianza_sin_conciliar', 'Sin conciliar')}{f.importe ? <span className="font-mono"> ({euros(f.importe)})</span> : null}</span>;
  if (f.estado === 'INGRESADA') return <span className="select-text">{t('fianza_ingresada', 'Ingresada')} <span className="font-mono">{euros(f.cobrada)}</span></span>;
  // Retenida entera (17/12/2026): liquidada sin devolver nada; es ingreso en la renta de ese año.
  if (f.estado === 'RETENIDA') return <span className="select-text">{t('fianza_retenida_estado', 'Retenida')} <span className="font-mono">{euros(f.retenida)}</span>{f.anio ? ` (${f.anio})` : ''}</span>;
  if (f.estado === 'PENDIENTE_DEVOLVER') return <span className="select-text font-bold">⚠ {t('fianza_pendiente_devolver', 'Pendiente de devolver')} <span className="font-mono">{euros(f.cobrada)}</span></span>;
  return (
    <span className="select-text">
      {t('fianza_devuelta', 'Devuelta')} <span className="font-mono">{euros(f.devuelta)}</span>
      {f.retenida > 0.004 && <>{' · '}{t('fianza_retenida', 'retenida')} <span className="font-mono">{euros(f.retenida)}</span></>}
      {f.anio ? ` (${f.anio})` : ''}
    </span>
  );
}

export default function ContratosPage() {
  const { t } = useTmTr('Contratos');
  const navegar = useNavigate();
  const [contratos, setContratos] = useState([]);
  const [terminados, setTerminados] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  // Filtros por propiedad y espacio (16/12/2026, petición del usuario). Vacíos = sin filtrar.
  const [propiedad, setPropiedad] = useState('');
  const [espacio, setEspacio] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true); setError('');
    try {
      const r = await apiFetch(`/propiedades/contratos${terminados ? '?terminados=1' : ''}`, { headers: authHeaders() });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setContratos(b.data || []);
    } catch (e) { setError(e.message); }
    finally { setCargando(false); }
  }, [terminados]);
  useEffect(() => { cargar(); }, [cargar]);

  const abrir = (c) => navegar(`/cartera/propiedades?id=${c.propiedad_id}&pestana=contratos`);
  const espaciosDe = (c) => String(c.espacios || '').split(' · ').map((x) => x.trim()).filter(Boolean);
  const propiedades = useMemo(() => [...new Set(contratos.map((c) => c.propiedad_nombre))].sort((a, b) => a.localeCompare(b, 'es')), [contratos]);
  const espaciosLista = useMemo(() => [...new Set(contratos
    .filter((c) => !propiedad || c.propiedad_nombre === propiedad)
    .flatMap(espaciosDe))].sort((a, b) => a.localeCompare(b, 'es')), [contratos, propiedad]);
  const filtrados = useMemo(() => contratos.filter((c) => (!propiedad || c.propiedad_nombre === propiedad)
    && (!espacio || espaciosDe(c).includes(espacio))), [contratos, propiedad, espacio]);
  const renta = filtrados.filter((c) => ['VIGENTE', 'PRORROGADO'].includes(c.estado)).reduce((a, c) => a + Number(c.renta_mensual || 0), 0);

  const columnas = [
    { id: 'propiedad', label: t('col_propiedad', 'Propiedad'), sortField: 'propiedad_nombre', render: (c) => <span className="font-black">{c.propiedad_nombre}</span> },
    { id: 'que', label: t('col_que', 'Qué se alquila'), sortField: 'espacios', render: (c) => c.espacios || t('entera', 'Propiedad entera') },
    { id: 'inquilino', label: t('inquilino', 'Inquilino'), sortField: 'inquilino', render: (c) => c.inquilino || <SinDato /> },
    { id: 'modalidad', label: t('modalidad', 'Modalidad'), sortField: 'modalidad_nombre', render: (c) => c.modalidad_nombre },
    // «Renta» y columna estrecha (16/12/2026): id nuevo para que no se use el ancho guardado de antes.
    { id: 'renta_mes', label: t('col_renta', 'Renta'), sortField: 'renta_mensual', render: (c) => <span className="block text-right font-mono">{euros(c.renta_mensual)}</span> },
    // Fianza (16/12/2026, petición del usuario): su estado sale de Conciliaciones (Fianza cobrada / devuelta).
    { id: 'fianza', label: t('col_fianza', 'Fianza'), sortField: 'fianza_estado', render: (c) => <TextoFianza f={c.fianza} t={t} /> },
    { id: 'fechas', label: t('col_fechas', 'Fechas'), sortField: 'fecha_inicio', render: (c) => <span className="font-mono">{fechaEs(c.fecha_inicio)} → {fechaEs(c.fecha_rescision || c.fecha_fin) || '…'}</span> },
    { id: 'estado', label: t('col_estado', 'Estado'), sortField: 'estado', render: (c) => t(`contrato_${String(c.estado).toLowerCase()}`, c.estado) },
    { id: 'emite', label: t('col_emite', 'Emite'), sortField: 'arrendador_nombre', render: (c) => c.arrendador_nombre },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <CabeceraPagina icono={<FileSignature size={24} />} titulo={t('titulo_lista', 'Contratos')}
        subtitulo={t('subtitulo_lista', 'Lo que está alquilado en todas las propiedades. Se crean en cada propiedad (Espacios ▸ Alquilar).')} />
      <AvisoError>{error}</AvisoError>
      <Panel className="overflow-hidden">
        <CabeceraPanel icono={<FileSignature size={20} />} titulo={t('titulo_lista', 'Contratos')}
          contador={`${filtrados.length} ${t('contratos', 'contratos')} · ${euros(renta) || '0,00'} €/${t('mes', 'mes')}`}>
          <Casilla etiqueta={t('ver_terminados', 'Ver terminados')} checked={terminados} onChange={setTerminados} />
        </CabeceraPanel>
        <div className="flex flex-wrap items-end gap-3 px-3 pt-3">
          <label className="flex flex-col gap-1">
            <span className="select-text text-xs font-bold text-on-surface1">{t('filtro_propiedad', 'Propiedad')}</span>
            <select className="input-base w-auto" value={propiedad} onChange={(e) => { setPropiedad(e.target.value); setEspacio(''); }}>
              <option value="">{t('filtro_todas', 'Todas')}</option>
              {propiedades.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="select-text text-xs font-bold text-on-surface1">{t('filtro_espacio', 'Espacio')}</span>
            <select className="input-base w-auto" value={espacio} onChange={(e) => setEspacio(e.target.value)}>
              <option value="">{t('filtro_todos', 'Todos')}</option>
              {espaciosLista.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
        </div>
        {cargando
          ? <div className="px-5 py-12 text-center text-xs font-bold uppercase tracking-widest">{t('cargando', 'Cargando…')}</div>
          : (
            <div className="p-3">
              <DataTable
                columns={columnas} data={filtrados} keyField="id" rowsPerPage={20}
                searchFn={(c, q) => `${c.codigo} ${c.propiedad_nombre} ${c.espacios || ''} ${c.inquilino || ''}`.toLowerCase().includes(q)}
                onEdit={abrir}
                emptyMessage={t('vacio_lista', 'Todavía no hay contratos. Se crean en la propiedad: Espacios ▸ Alquilar.')}
              />
            </div>
          )}
      </Panel>
    </div>
  );
}
