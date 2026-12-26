/**
 * SuministrosPage — Cartera ▸ Suministros (21/12/2026, petición del usuario).
 *
 * Dos pestañas (21/12/2026):
 *   · Suministradoras de servicios: los accesos a la zona de clientes de cada compañía (web, titular, usuario y
 *     contraseña). Un acceso sirve para varias propiedades. La contraseña se guarda cifrada en el almacén de credenciales
 *     (el de los bancos) y no se vuelve a mostrar; al editar se ve como ******** y, si no se toca, se conserva.
 *   · Facturas: los suministros de cada propiedad (LUZ, AGUA, GAS, FIBRA, MOVIL) con sus facturas, en grupos plegables
 *     Propiedad › Año › Suministro, con el nº de facturas y el total de cada grupo. En la fila del suministro: CUPS o
 *     contrato, acceso, «Descargar facturas» y editar/borrar. «Leer CUPS de las facturas» rellena los que no lo tienen.
 * Es la base del descargador de facturas (primero Endesa): se guardan en el piso como «TIPO EMPRESA AAAA.MM».
 *
 * API: GET /suministros · GET /suministros/catalogo · POST /suministros · PUT/DELETE /suministros/:id
 *      · GET/POST /suministros/accesos · PUT/DELETE /suministros/accesos/:id · POST /suministros/detectar
 *      · GET /propiedades (lista de pisos).
 * Textos: s_dictionary, contexto «Suministros».
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap, Pencil, Trash2, Check, X, Download, KeyRound, ScanSearch, FileText, Eye, Plus, Upload, ChevronDown, ChevronRight } from 'lucide-react';
import Tabs from '../../components/UI/Tabs';
import Button from '../../components/UI/Button';
import SelectLista from '../../components/UI/SelectLista';
import { Modal } from '../../components/UI/Modal';
import { Spinner } from '../../components/UI/Spinner';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { useStore } from '../../hooks/useStore';
import { formatImporte } from '../../utils/format';
import {
  CabeceraPagina, Panel, CabeceraPanel, Campo, AvisoError, AvisoOk, CLASE_INPUT, Ayuda,
  TablaTema, claseFila, TD, FilaVacia, BotonFila,
} from '../../components/UI/TemaPagina';

const fechaEs = (f) => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');
const VACIO = { propiedad_id: '', tipo: 'LUZ', compania: '', referencia: '', acceso_id: '', notas: '' };
const VACIO_ACCESO = { compania: 'ENDESA', url: '', titular_id: '', usuario: '', contrasena: '', notas: '' };
// Al editar, la contraseña guardada se ve como asteriscos (nunca la real). Si no se toca, se conserva (21/12/2026).
const OCULTA = '********';
// Campos al ancho justo (NORMAS §15): el texto escrito más un margen, con un mínimo.
const ancho = (v, min) => ({ width: `calc(${Math.max(min, String(v || '').length + 2)}ch + 1.5rem)` });

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : (b.message || `Error ${r.status}`));
  return b;
}

// ── Pestaña «Facturas» (21/12/2026, petición del usuario) ─────────────────────────────────────
// Los suministros y sus facturas, como los grupos de los documentos: Propiedad › Año › Suministro (LUZ ENDESA, AGUA
// AIGUES…), cada nivel plegable con el nº de facturas y el total. Dentro de cada suministro, sus facturas de ese año.
// La fila del suministro lleva su CUPS o contrato, su acceso, «Descargar facturas» y editar/borrar. Las facturas que no
// casan con ningún suministro (nombre sin el formato «TIPO EMPRESA AAAA.MM») salen como «SIN CLASIFICAR»; los suministros sin
// ninguna factura, al final de su propiedad.
const ORDEN_TIPOS = ['LUZ', 'GAS', 'AGUA', 'FIBRA', 'MOVIL', 'SEGURO', 'SIN CLASIFICAR'];
// Celdas más juntas en la tabla de facturas (21/12/2026, petición del usuario).
const TDS = 'px-2 py-2';
const eur = (v) => (v == null ? '—' : `${formatImporte(v, '')} €`);
const ordenSum = (a, b) => (ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo)) || String(a.compania).localeCompare(String(b.compania));

function FacturasSuministros({ t, pisos, suministros, version, puedeEscribir, puedeBorrar, ocupado, onEditar, onBorrar, onDescargar, cabecera }) {
  const [datos, setDatos] = useState(null);
  const [anio, setAnio] = useState('');
  const [piso, setPiso] = useState('');
  const [cerrados, setCerrados] = useState(() => new Set());   // grupos plegados: «piso», «piso|año», «piso|año|suministro»
  const [error, setError] = useState('');

  useEffect(() => {
    const q = new URLSearchParams();
    if (anio) q.set('anio', anio);
    if (piso) q.set('propiedad_id', piso);
    setError('');
    pedir(`/suministros/facturas?${q}`).then((b) => setDatos(b.data))
      .catch((e) => { setError(e.message); setDatos({ facturas: [], anios: [] }); });
  }, [anio, piso, version]);

  const alternar = (k) => setCerrados((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const ver = async (f) => {
    const ventana = window.open('', '_blank');
    try {
      const { data } = await pedir(`/files/${f.id}/descarga?modo=ver`);
      if (ventana) { ventana.opener = null; ventana.location.href = data.url; } else window.open(data.url, '_blank', 'noopener');
    } catch (e) { if (ventana) ventana.close(); setError(e.message); }
  };
  const suma = (l) => l.reduce((s, f) => s + (f.total || 0), 0);

  const lista = datos?.facturas || [];
  const sums = (suministros || []).filter((s) => !piso || String(s.propiedad_id) === String(piso));
  const clave = (x) => `${x.tipo}|${String(x.compania || '').toUpperCase()}`;
  // Propiedad → año → suministro.
  const grupos = [];
  const grupo = (id, codigo, nombre) => {
    let g = grupos.find((x) => x.propiedad_id === id);
    if (!g) { g = { propiedad_id: id, codigo, nombre, anios: {}, sinFacturas: [] }; grupos.push(g); }
    return g;
  };
  for (const f of lista) {
    const g = grupo(f.propiedad_id, f.propiedad_codigo, f.propiedad_nombre);
    const a = f.fecha ? String(f.fecha).slice(0, 4) : '—';
    const ga = (g.anios[a] = g.anios[a] || {});
    const k = f.tipo === 'SIN CLASIFICAR' ? 'SIN CLASIFICAR|' : clave(f);
    const s = f.tipo === 'SIN CLASIFICAR' ? null : sums.find((x) => x.propiedad_id === f.propiedad_id && clave(x) === k);
    (ga[k] = ga[k] || { s, tipo: f.tipo, compania: f.tipo === 'SIN CLASIFICAR' ? '' : f.compania, facturas: [] }).facturas.push(f);
  }
  // Suministros sin facturas (en lo filtrado): al final de su propiedad, para poder editarlos.
  if (!anio) {
    for (const s of sums) {
      const g = grupo(s.propiedad_id, s.propiedad_codigo, s.propiedad_nombre);
      const tiene = Object.values(g.anios).some((ga) => ga[clave(s)]);
      if (!tiene) g.sinFacturas.push(s);
    }
  }
  // Por el nombre largo de la propiedad («01 MIQUEL ROMEU…», el de Propiedades), en orden alfabético (21/12/2026).
  grupos.sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es', { numeric: true }));
  const todas = (g) => Object.values(g.anios).flatMap((ga) => Object.values(ga).flatMap((x) => x.facturas));
  const aniosDe = (g) => Object.keys(g.anios).sort((x, y) => y.localeCompare(x));

  // Tabla normal (21/12/2026, petición del usuario): las filas de grupo (propiedad, año, suministro) y las de factura en
  // la misma tabla, con sangría y flecha para plegar. Columnas: acciones · nombre · contrato o CUPS · acceso · fecha ·
  // nº de facturas · total · descarga.
  const flecha = (k, abierto, nivel, texto, negrita = 'font-black') => (
    <button type="button" onClick={() => alternar(k)} aria-expanded={abierto}
      className={`flex items-center gap-2 whitespace-nowrap text-left ${negrita}`} style={{ paddingLeft: `${nivel * 1.25}rem` }}>
      {abierto ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
      <span className="select-text">{texto}</span>
    </button>
  );
  const filas = [];
  let n = 0;
  const filaSum = (x, k, abierto, facturasDe) => {
    const s = x.s;
    const nombre = x.tipo === 'SIN CLASIFICAR' ? 'SIN CLASIFICAR' : `${x.tipo} ${x.compania}`;
    filas.push(
      <tr key={`s-${k || s?.id}`} className={claseFila(n++)}>
        <td className={`${TDS} font-mono text-sm`}>
          {k ? flecha(k, abierto, 2, nombre) : <span className="block pl-[2.5rem] font-black select-text">{nombre}</span>}
        </td>
        <td className={TDS} />
        <td className={`${TDS} text-right font-mono select-text`}>{facturasDe.length}</td>
        <td className={`${TDS} text-right font-mono font-bold select-text`}>{facturasDe.length ? eur(suma(facturasDe)) : '—'}</td>
        <td className={TDS} />
        <td className={`${TDS} whitespace-nowrap`}>
          {s?.descarga
            ? <Button size="xs" variant="outline" className="btn-fijo" leftIcon={<Download size={14} />} onClick={onDescargar}>{t('descargar', 'Descargar facturas')}</Button>
            : <span className="text-sm select-text">{s ? t('a_mano', 'A mano') : ''}</span>}
        </td>
        <td className={`${TDS} whitespace-nowrap`}>
          {s && puedeEscribir && <BotonFila icono={<Pencil size={14} />} titulo={`${t('editar', 'Editar')}: ${s.propiedad_codigo} ${nombre}`} onClick={() => onEditar(s)} />}
          {s && puedeBorrar && <BotonFila icono={<Trash2 size={14} />} titulo={`${t('borrar', 'Borrar')}: ${s.propiedad_codigo} ${nombre}`} onClick={() => onBorrar(s)} disabled={ocupado} />}
        </td>
      </tr>
    );
  };
  for (const g of grupos) {
    const kp = String(g.propiedad_id);
    const abierta = !cerrados.has(kp);
    const fs = todas(g);
    filas.push(
      <tr key={`p-${kp}`} className={claseFila(n++)}>
        <td className={`${TDS} uppercase tracking-widest`}>{flecha(kp, abierta, 0, g.nombre || g.codigo)}</td>
        <td className={TDS} />
        <td className={`${TDS} text-right font-mono font-black select-text`}>{fs.length}</td>
        <td className={`${TDS} text-right font-mono font-black select-text`}>{eur(suma(fs))}</td>
        <td className={TDS} /><td className={TDS} /><td className={TDS} />
      </tr>
    );
    if (!abierta) continue;
    for (const a of aniosDe(g)) {
      const ka = `${kp}|${a}`;
      const ga = g.anios[a];
      const fa = Object.values(ga).flatMap((x) => x.facturas);
      const abiertoAnio = !cerrados.has(ka);
      filas.push(
        <tr key={`a-${ka}`} className={claseFila(n++)}>
          <td className={`${TDS} font-mono`}>{flecha(ka, abiertoAnio, 1, a)}</td>
          <td className={TDS} />
          <td className={`${TDS} text-right font-mono font-black select-text`}>{fa.length}</td>
          <td className={`${TDS} text-right font-mono font-black select-text`}>{eur(suma(fa))}</td>
          <td className={TDS} /><td className={TDS} /><td className={TDS} />
        </tr>
      );
      if (!abiertoAnio) continue;
      for (const [kk, x] of Object.entries(ga).sort(([, p], [, q]) => ordenSum(p, q))) {
        const k = `${ka}|${kk}`;
        const abierto = !cerrados.has(k);
        filaSum(x, k, abierto, x.facturas);
        if (!abierto) continue;
        for (const f of x.facturas) {
          filas.push(
            <tr key={`f-${f.id}`} className={claseFila(n++)}>
              <td className={`${TDS} text-sm select-text`}><span className="block whitespace-nowrap pl-[4.5rem]">{f.nombre}{f.numero_factura ? ` · ${f.numero_factura}` : ''}</span></td>
              <td className={`${TDS} font-mono text-sm select-text`}>{fechaEs(f.fecha)}</td>
              <td className={TDS} />
              <td className={`${TDS} text-right font-mono select-text`}>{eur(f.total)}</td>
              {/* Conciliada (21/12/2026): tic si lo casado con el banco cubre el total; en blanco si no */}
              <td className={`${TDS} text-center`}>{f.conciliada ? <Check size={16} className="inline text-success-border" aria-label={t('conciliada', 'Conciliada')} /> : null}</td>
              <td className={TDS} />
              <td className={`${TDS} whitespace-nowrap`}><BotonFila icono={<Eye size={14} />} titulo={`${t('ver', 'Ver')}: ${f.nombre}`} onClick={() => ver(f)} /></td>
            </tr>
          );
        }
      }
    }
    for (const s of g.sinFacturas.sort(ordenSum)) filaSum({ s, tipo: s.tipo, compania: s.compania }, null, false, []);
  }

  return (
    <div className="space-y-4 pt-4">
      <AvisoError>{error}</AvisoError>
      <div className="flex flex-wrap items-end gap-4">
        <Campo etiqueta={t('anio', 'Año')}>
          <SelectLista value={anio} onChange={setAnio} ariaLabel={t('anio', 'Año')} className={CLASE_INPUT}
            opciones={[{ value: '', label: t('todos_anios', 'Todos los años') }, ...(datos?.anios || []).map((a) => ({ value: String(a), label: String(a) }))]} />
        </Campo>
        <Campo etiqueta={t('col_piso', 'Propiedad')}>
          <SelectLista value={piso} onChange={setPiso} ariaLabel={t('col_piso', 'Propiedad')} className={CLASE_INPUT}
            opciones={[{ value: '', label: t('todos_pisos', 'Todas las propiedades') }, ...pisos.map((p) => ({ value: String(p.id), label: `${p.codigo} · ${p.nombre}` }))]} />
        </Campo>
        <p className="pb-2 text-sm font-black select-text">{lista.length} {t('col_facturas', 'Facturas').toLowerCase()} · {t('total', 'Total')} {eur(suma(lista))}</p>
        <div className="ml-auto flex flex-wrap items-center gap-3 pb-1">{cabecera}</div>
      </div>
      <Panel className="p-2">
        <TablaTema columnas={[{ texto: `${t('col_piso', 'Propiedad')} · ${t('anio', 'Año')} · ${t('col_tipo', 'Suministro')}` }, { texto: t('col_fecha', 'Fecha') }, { texto: t('col_facturas', 'Facturas'), derecha: true }, { texto: t('total', 'Total'), derecha: true }, { texto: t('conciliada', 'Conciliada') }, { texto: t('col_descarga', 'Descarga') }, { texto: '' }]} ajustada className="inline-block max-w-full">
          {filas}
          {datos && !grupos.length && <FilaVacia columnas={7}>{t('sin_facturas', 'No hay facturas de suministros.')}</FilaVacia>}
        </TablaTema>
      </Panel>
    </div>
  );
}

// ── Pestaña «Descargas» (21/12/2026, petición del usuario) ────────────────────────────────────
// Siempre por suministrador (acceso). «Descargar» arranca el robot de la compañía (si aún no tiene robot, lo dice) e
// «Importar PDF» reparte los PDF bajados a mano de su web. Al terminar se muestra lo descargado: cada factura con su
// propiedad y su resultado (nueva, ya existía, sin propiedad o error). Debajo, el historial de descargas.

/**
 * Ventana de una descarga (21/12/2026, petición del usuario): una fila por piso con las facturas nuevas y las que ya
 * estaban; la rueda gira en el piso de la última factura mientras el robot trabaja. Arriba, «Factura 5 de 12» (el
 * total lo da el robot al ver la lista; Endesa no lo sabe y sale solo la cuenta). Filas aparte para «Sin propiedad»
 * y «Error». «Ver las facturas» despliega el detalle.
 */
const claveItem = (x) => (x.resultado === 'SIN_PROPIEDAD' ? '~1sin' : (x.resultado === 'ERROR' && !x.propiedad_id ? '~2err' : `p${x.propiedad_id}`));
function VentanaDescarga({ t, vista, onClose, onParar, onVer, onPapelera }) {
  const [detalle, setDetalle] = useState(false);
  if (!vista) return null;
  const enCurso = vista.estado === 'EN_CURSO';
  const grupos = new Map();
  for (const x of vista.items) {
    const clave = claveItem(x);
    const nombre = clave === '~1sin' ? t('res_sin_propiedad', 'Sin propiedad') : clave === '~2err' ? t('res_error', 'Error') : (x.propiedad_codigo || x.propiedad_nombre || '—');
    const g = grupos.get(clave) || { clave, nombre, orden: clave.startsWith('~') ? `~${clave}` : String(x.propiedad_nombre || ''), nuevas: 0, repetidas: 0, otras: 0 };
    if (x.resultado === 'NUEVA') g.nuevas += 1; else if (x.resultado === 'REPETIDA') g.repetidas += 1; else g.otras += 1;
    grupos.set(clave, g);
  }
  const filas = [...grupos.values()].sort((a, b) => a.orden.localeCompare(b.orden, 'es', { numeric: true }));
  const ultimo = vista.items.reduce((m, x) => (Number(x.id) > Number(m?.id || 0) ? x : m), null);
  const claveUltimo = enCurso && ultimo ? claveItem(ultimo) : null;
  const n = vista.items.length;
  const cuenta = enCurso
    ? (vista.previstas ? t('vd_factura_de', 'Factura {n} de {total}').replace('{n}', Math.min(n + 1, vista.previstas)).replace('{total}', vista.previstas) : t('vd_llevadas', '{n} facturas').replace('{n}', n))
    : t('vd_terminada', 'Terminada: {n} facturas').replace('{n}', n);
  const res = (r) => ({ NUEVA: t('res_nueva', 'Nueva'), REPETIDA: t('res_repetida', 'Ya existía'), SIN_PROPIEDAD: t('res_sin_propiedad', 'Sin propiedad'), ERROR: t('res_error', 'Error') }[r] || r);
  return (
    <Modal isOpen onClose={onClose} size="md" closeOnBackdrop={false} title={`${vista.compania} · ${fechaEs(vista.inicio)} ${String(vista.inicio || '').slice(11, 16)}`}
      footer={(
        <div className="flex gap-2">
          {enCurso && <Button size="xs" variant="outline" className="btn-fijo" leftIcon={<X size={14} />} onClick={onParar}>{t('parar', 'Parar')}</Button>}
          <Button size="xs" variant="outline" className="btn-fijo" onClick={onClose}>{t('vd_cerrar', 'Cerrar')}</Button>
        </div>
      )}>
      <div className="space-y-3">
        <p className="flex items-center gap-2 text-sm font-black select-text" aria-live="polite">{enCurso && <Spinner size="sm" />}{cuenta}</p>
        {vista.mensaje && <p className="text-sm select-text" aria-live="polite">{vista.mensaje}</p>}
        <TablaTema ajustada compacta className="inline-block max-w-full" columnas={[{ texto: t('col_piso', 'Propiedad') }, { texto: t('vd_descargadas', 'Descargadas') },
          { texto: t('vd_ya_estaban', 'Ya estaban') }, { texto: '' }]}>
          {filas.map((g, i) => (
            <tr key={g.clave} className={claseFila(i)}>
              <td className={`${TDS} whitespace-nowrap font-black select-text`}>{g.nombre}</td>
              <td className={`${TDS} whitespace-nowrap font-mono select-text`}>{g.clave.startsWith('~') ? g.otras : g.nuevas}</td>
              <td className={`${TDS} whitespace-nowrap font-mono select-text`}>{g.repetidas}</td>
              <td className={`${TDS} w-8`}>{g.clave === claveUltimo ? <Spinner size="sm" /> : null}</td>
            </tr>
          ))}
          {!filas.length && (
            <tr className={claseFila(0)}><td colSpan={4} className={`${TDS} text-sm select-text`}>
              <span className="flex items-center gap-2">{enCurso && <Spinner size="sm" />}{enCurso ? t('vd_buscando', 'Buscando facturas…') : t('vd_ninguna', 'No había facturas nuevas.')}</span>
            </td></tr>
          )}
        </TablaTema>
        {n > 0 && (
          <div>
            <button type="button" className="text-sm underline" onClick={() => setDetalle((d) => !d)} aria-expanded={detalle}>
              {detalle ? t('vd_ocultar', 'Ocultar las facturas') : t('vd_ver', 'Ver las facturas')}
            </button>
            {detalle && (
              <TablaTema ajustada compacta className="mt-2 inline-block max-w-full" columnas={[{ texto: '' }, { texto: t('col_piso', 'Propiedad') }, { texto: t('col_facturas', 'Factura') },
                { texto: t('col_fecha', 'Fecha') }, { texto: t('total', 'Total') }, { texto: t('col_resultado', 'Resultado') }]}>
                {vista.items.map((x, i) => (
                  <tr key={x.id} className={claseFila(i)}>
                    {/* Ver y papelera (22/12/2026, petición del usuario), en la primera columna para que siempre se vean. */}
                    <td className={`${TDS} whitespace-nowrap`}>
                      {x.archivo_id && !x.en_papelera && (
                        <span className="flex items-center gap-1">
                          <BotonFila icono={<Eye size={14} />} titulo={`${t('ver', 'Ver')}: ${x.nombre || x.nombre_descargado}`} onClick={() => onVer(x.archivo_id)} />
                          {onPapelera && <BotonFila icono={<Trash2 size={14} />} titulo={`${t('a_papelera', 'A la papelera')}: ${x.nombre || x.nombre_descargado}`} onClick={() => onPapelera(x)} />}
                        </span>
                      )}
                    </td>
                    <td className={`${TDS} whitespace-nowrap font-black select-text`}>{x.propiedad_codigo || '—'}</td>
                    <td className={`${TDS} whitespace-nowrap text-sm select-text`}>{(x.nombre || x.nombre_descargado || '').replace(/\.pdf$/i, '')}</td>
                    <td className={`${TDS} whitespace-nowrap font-mono text-sm select-text`}>{fechaEs(x.fecha) || '—'}</td>
                    <td className={`${TDS} whitespace-nowrap font-mono select-text`}>{eur(x.total)}</td>
                    <td className={`${TDS} whitespace-nowrap text-sm select-text`}>{x.en_papelera ? t('res_papelera', 'En la papelera') : res(x.resultado)}{x.error ? `: ${x.error}` : ''}</td>
                  </tr>
                ))}
              </TablaTema>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function DescargasSuministros({ t, puedeEscribir, onCambio }) {
  const [accs, setAccs] = useState(null);
  const [desde, setDesde] = useState({});          // acceso_id → fecha elegida
  const [vista, setVista] = useState(null);        // descarga mostrada (con sus facturas)
  const [ocupado, setOcupado] = useState(null);    // acceso_id en curso
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const entradas = useRef({});

  const cargar = useCallback(async () => {
    try {
      const a = await pedir('/suministros/descargas/accesos');
      setAccs(a.data || []);
    } catch (e) { setError(e.message); setAccs([]); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // 21/12/2026: mientras haya una descarga en marcha (aunque se haya cerrado la ventana o se haya recargado la página),
  // la fila se refresca cada 4 s con la rueda y por dónde va.
  const hayEnMarcha = (accs || []).some((a) => a.ultima_descarga?.estado === 'EN_CURSO');
  useEffect(() => {
    if (!hayEnMarcha) return undefined;
    const id = setInterval(cargar, 4000);
    return () => clearInterval(id);
  }, [hayEnMarcha, cargar]);

  const mostrar = async (id) => {
    try { setVista((await pedir(`/suministros/descargas/${id}`)).data); } catch (e) { setError(e.message); }
  };
  // Factura descargada a la papelera (22/12/2026): se aparta (se puede recuperar) y se vuelve a leer la descarga.
  const aPapelera = async (x) => {
    if (!window.confirm(t('confirmar_papelera', '¿Enviar «{n}» a la papelera?').replace('{n}', x.nombre || x.nombre_descargado))) return;
    try { await pedir(`/files/${x.archivo_id}`, { method: 'DELETE' }); await mostrar(vista.id); onCambio?.(); } catch (e) { setError(e.message); }
  };
  // Robot en marcha (21/12/2026): se consulta la descarga cada 3 s hasta que termina; se ve su mensaje y lo descargado.
  useEffect(() => {
    if (vista?.estado !== 'EN_CURSO') return undefined;
    const t = setTimeout(async () => {
      try {
        const d = (await pedir(`/suministros/descargas/${vista.id}`)).data;
        setVista(d);
        if (d.estado !== 'EN_CURSO') { await cargar(); onCambio?.(); }
      } catch { /* se reintenta en la siguiente vuelta */ }
    }, 3000);
    return () => clearTimeout(t);
  }, [vista, cargar, onCambio]);
  const parar = async () => {
    try { await pedir(`/suministros/descargas/accesos/${vista.acceso_id}/cancelar`, { method: 'POST' }); } catch (e) { setError(e.message); }
  };
  const descargar = async (a) => {
    setError(''); setAviso(''); setOcupado(a.id);
    try {
      const d = (await pedir(`/suministros/descargas/accesos/${a.id}`, { method: 'POST', body: JSON.stringify({ desde: desde[a.id] ?? a.desde ?? null }) })).data;
      await mostrar(d.id);
      if (d.estado === 'EN_CURSO') setAviso(t('robot_abierto', 'Se ha abierto la ventana del robot. Si la compañía pide un código o un captcha, resuélvelo allí.'));
      if (d.estado === 'SIN_GUION') setAviso(t('sin_robot_aviso', 'Todavía no hay robot para esta compañía. Baja los PDF de su web y usa «Importar PDF».'));
      await cargar(); onCambio?.();
    } catch (e) { setError(e.message); }
    finally { setOcupado(null); }
  };
  const importar = async (a, archivos) => {
    if (!archivos?.length) return;
    setError(''); setAviso(''); setOcupado(a.id);
    try {
      const fd = new FormData();
      for (const f of archivos) fd.append('archivos', f);
      const r = await apiFetch(`/suministros/descargas/accesos/${a.id}/importar`, { method: 'POST', headers: authHeaders(), body: fd });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.message || `Error ${r.status}`);
      setVista(b.data);
      await cargar(); onCambio?.();
    } catch (e) { setError(e.message); }
    finally { setOcupado(null); if (entradas.current[a.id]) entradas.current[a.id].value = ''; }
  };
  const ver = async (archivoId) => {
    const ventana = window.open('', '_blank');
    try {
      const { data } = await pedir(`/files/${archivoId}/descarga?modo=ver`);
      if (ventana) { ventana.opener = null; ventana.location.href = data.url; } else window.open(data.url, '_blank', 'noopener');
    } catch (e) { if (ventana) ventana.close(); setError(e.message); }
  };

  return (
    <div className="space-y-4 pt-4">
      <AvisoError>{error}</AvisoError>
      <AvisoOk>{aviso}</AvisoOk>
      <Ayuda>{t('desc_ayuda', 'Siempre por suministrador. Las facturas nuevas se guardan en su propiedad (carpeta Suministros) con el nombre «TIPO EMPRESA AAAA.MM», las repetidas no se guardan otra vez, las que no se sabe de qué propiedad son van a «Suministros sin propiedad».')}</Ayuda>
      <Panel className="p-2">
        <TablaTema ajustada className="inline-block max-w-full" columnas={[{ texto: t('col_suministrador', 'Suministrador') }, { texto: t('col_propiedades', 'Propiedades') }, { texto: t('col_estado', 'Claves') },
          { texto: t('col_ultima', 'Última factura') }, { texto: t('desde', 'Desde') }, { texto: t('col_ultima_descarga', 'Última descarga') }, { texto: '' }]}>
          {(accs || []).map((a, i) => (
            <tr key={a.id} className={claseFila(i)}>
              <td className={`${TDS} whitespace-nowrap font-mono font-black select-text`}>{a.compania}</td>
              <td className={`${TDS} whitespace-nowrap text-sm select-text`}>{[...new Map([...a.suministros].sort((x, y) => String(x.propiedad_nombre).localeCompare(String(y.propiedad_nombre), 'es', { numeric: true })).map((s) => [s.propiedad_codigo, s])).keys()].join(', ') || '—'}</td>
              <td className={`${TDS} whitespace-nowrap text-sm select-text`}>{a.estado === 'ACTIVO' ? t('claves_ok', 'Guardadas') : t('sin_claves', 'Sin claves')}</td>
              {/* Última factura de cada suministro del acceso (22/12/2026, petición del usuario): «SO Fibra 23/11/2026». */}
              <td className={`${TDS} whitespace-nowrap text-sm select-text`}>
                {(a.ultimas || []).length > 1
                  ? [...a.ultimas].sort((x, y) => String(x.propiedad_nombre).localeCompare(String(y.propiedad_nombre), 'es', { numeric: true })).map((u) => (
                    <span key={`${u.propiedad_codigo}${u.tipo}`} className="block">
                      <span className="font-black">{u.propiedad_codigo}</span> {u.tipo.charAt(0) + u.tipo.slice(1).toLowerCase()} <span className="font-mono">{fechaEs(u.fecha) || '—'}</span>
                    </span>
                  ))
                  : <span className="font-mono">{fechaEs(a.ultima_factura) || '—'}</span>}
              </td>
              <td className={`${TDS} whitespace-nowrap`}>
                <input type="date" value={desde[a.id] ?? a.desde ?? ''} onChange={(e) => setDesde((d) => ({ ...d, [a.id]: e.target.value }))}
                  className={`${CLASE_INPUT} w-auto py-1 font-mono`} aria-label={`${t('desde', 'Desde')}: ${a.compania}`} />
              </td>
              <td className={`${TDS} whitespace-nowrap text-sm select-text`}>
                {a.ultima_descarga?.estado === 'EN_CURSO'
                  ? (
                    <button type="button" className="flex items-center gap-2 font-black underline" onClick={() => mostrar(a.ultima_descarga.id)} title={t('vd_ver_progreso', 'Ver por dónde va')}>
                      <Spinner size="sm" />{t('vd_en_marcha', 'En marcha')}: {a.ultima_descarga.items ?? 0}{a.ultima_descarga.previstas ? ` / ${a.ultima_descarga.previstas}` : ''}
                    </button>
                  )
                  : a.ultima_descarga
                    ? <button type="button" className="underline" onClick={() => mostrar(a.ultima_descarga.id)} title={t('ver_descarga', 'Ver lo descargado')}>{fechaEs(a.ultima_descarga.inicio)} · {a.ultima_descarga.nuevas} {t('res_nueva', 'Nueva').toLowerCase()}</button>
                    : '—'}
              </td>
              <td className={`${TDS} whitespace-nowrap`}>
                {puedeEscribir && (
                  <span className="flex items-center gap-2">
                    <Button size="xs" variant="outline" className="btn-fijo" loading={ocupado === a.id} disabled={ocupado != null || a.estado !== 'ACTIVO' || (vista?.estado === 'EN_CURSO' && vista.acceso_id === a.id)}
                      title={a.estado !== 'ACTIVO' ? t('sin_claves_descarga', 'Guarda primero el usuario y la contraseña de este acceso.') : (a.guion ? undefined : t('sin_robot', 'Sin robot'))}
                      leftIcon={<Download size={14} />} onClick={() => descargar(a)}>{t('descargar_boton', 'Descargar')}</Button>
                    <input type="file" accept="application/pdf,.pdf" multiple className="hidden" ref={(el) => { entradas.current[a.id] = el; }}
                      onChange={(e) => importar(a, [...e.target.files])} aria-label={`${t('importar_pdf', 'Importar PDF')}: ${a.compania}`} />
                    <Button size="xs" variant="outline" className="btn-fijo" disabled={ocupado != null} title={t('importar_ayuda', 'PDF bajados a mano de la web de la compañía: se reparten igual que los del robot.')}
                      leftIcon={<Upload size={14} />} onClick={() => entradas.current[a.id]?.click()}>{t('importar_pdf', 'Importar PDF')}</Button>
                    {!a.guion && <span className="text-xs select-text">({t('sin_robot', 'Sin robot')})</span>}
                  </span>
                )}
              </td>
            </tr>
          ))}
          {accs && !accs.length && <FilaVacia columnas={7}>—</FilaVacia>}
        </TablaTema>
      </Panel>

      {/* 21/12/2026: lo descargado y el progreso, en una ventana (sustituye a «Lo descargado» e «Historial»). */}
      <VentanaDescarga t={t} vista={vista} onClose={() => setVista(null)} onParar={parar} onVer={ver} onPapelera={puedeEscribir ? aPapelera : null} />
    </div>
  );
}

export default function SuministrosPage() {
  const { t } = useTmTr('Suministros');
  const { can, user } = useStore();
  const todo = Number(user?.rol) >= 3;
  const puedeEscribir = todo || can('im_supply', 'Write');
  const puedeBorrar = todo || can('im_supply', 'Full');
  const [lista, setLista] = useState(null);
  const [pisos, setPisos] = useState([]);
  const [catalogo, setCatalogo] = useState({ tipos: ['LUZ', 'AGUA', 'GAS', 'FIBRA', 'MOVIL', 'SEGURO'], companias: [] });
  const [accesos, setAccesos] = useState({ accesos: [], titulares: [], urls: {} });
  const [form, setForm] = useState(null);          // suministro: { ...datos, id? } al crear o editar
  const [formAcceso, setFormAcceso] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(async () => {
    setError('');
    try { setLista((await pedir('/suministros')).data || []); }
    catch (e) { setError(e.message); setLista([]); }
  }, []);
  const cargarAccesos = useCallback(async () => {
    try { setAccesos((await pedir('/suministros/accesos')).data); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    // Propiedades por su nombre largo, en orden alfabético (21/12/2026, petición del usuario).
    pedir('/propiedades').then((b) => setPisos((b.data || []).slice().sort((x, y) => String(x.nombre || '').localeCompare(String(y.nombre || ''), 'es', { numeric: true })))).catch(() => {});
    pedir('/suministros/catalogo').then((b) => setCatalogo(b.data)).catch(() => {});
    cargarAccesos();
  }, [cargarAccesos]);

  const ejecutar = async (fn, mensaje) => {
    setOcupado(true); setError(''); setAviso('');
    try { const r = await fn(); setAviso(typeof mensaje === 'function' ? mensaje(r) : mensaje); return r; }
    catch (e) { setError(e.message); return null; }
    finally { setOcupado(false); }
  };

  // ── Suministros ──
  const guardar = (e) => {
    e.preventDefault();
    ejecutar(async () => {
      const datos = { tipo: form.tipo, compania: form.compania, referencia: form.referencia, acceso_id: form.acceso_id || null, notas: form.notas };
      if (form.id) await pedir(`/suministros/${form.id}`, { method: 'PUT', body: JSON.stringify(datos) });
      else await pedir('/suministros', { method: 'POST', body: JSON.stringify({ ...datos, propiedad_id: Number(form.propiedad_id) }) });
      setForm(null);
      await Promise.all([cargar(), cargarAccesos()]);
    }, t('guardado', 'Guardado.'));
  };
  const borrar = (s) => {
    if (!window.confirm(t('borrar_seguro', '¿Borrar este suministro? Sus facturas no se tocan.'))) return;
    ejecutar(async () => { await pedir(`/suministros/${s.id}`, { method: 'DELETE' }); await cargar(); }, '');
  };
  const detectar = () => ejecutar(async () => {
    const r = (await pedir('/suministros/detectar', { method: 'POST' })).data;
    await cargar();
    if (r.avisos?.length) setError(r.avisos.join(' · '));
    return r;
  }, (r) => t('detectados', 'CUPS o contrato rellenados en {n} suministros.').replace('{n}', r ? r.rellenados : 0));
  const descargar = () => window.alert(t('descargar_pronto', 'El descargador de Endesa está en preparación.'));

  // ── Accesos ──
  const guardarAcceso = (e) => {
    e.preventDefault();
    ejecutar(async () => {
      const datos = { url: formAcceso.url, titular_id: formAcceso.titular_id || null, usuario: formAcceso.usuario, contrasena: formAcceso.contrasena === OCULTA ? null : formAcceso.contrasena, notas: formAcceso.notas };
      if (formAcceso.id) await pedir(`/suministros/accesos/${formAcceso.id}`, { method: 'PUT', body: JSON.stringify({ ...datos, compania: formAcceso.compania }) });
      else await pedir('/suministros/accesos', { method: 'POST', body: JSON.stringify({ ...datos, compania: formAcceso.compania }) });
      setFormAcceso(null);
      await Promise.all([cargarAccesos(), cargar()]);
    }, t('guardado', 'Guardado.'));
  };
  // Editar un acceso (21/12/2026): se ve el usuario guardado y la contraseña como asteriscos; guardar sin tocarlos los conserva.
  const editarAcceso = async (a) => {
    setAviso(''); setError('');
    const base = { ...a, titular_id: a.titular_id || '', url: a.url || '', notas: a.notas || '', usuario: '', contrasena: '' };
    try {
      const d = (await pedir(`/suministros/accesos/${a.id}`)).data || {};
      setFormAcceso({ ...base, usuario: d.usuario || '', contrasena: d.tiene_contrasena ? OCULTA : '' });
    } catch (e) { setError(e.message); setFormAcceso(base); }
  };
  const borrarAcceso = (a) => {
    if (!window.confirm(t('borrar_acceso', '¿Borrar este acceso y sus claves? Los suministros se quedan sin acceso.'))) return;
    ejecutar(async () => { await pedir(`/suministros/accesos/${a.id}`, { method: 'DELETE' }); await Promise.all([cargarAccesos(), cargar()]); }, '');
  };

  const nombrePiso = (p) => `${p.codigo} · ${p.nombre}`;
  const nombreAcceso = (a) => `${a.compania}${a.usuario_enmascarado ? ` · ${a.usuario_enmascarado}` : ''}`;
  const companias = [...new Set([...catalogo.companias.filter((c) => !form || c.tipos.includes(form.tipo)).map((c) => c.compania), ...(form?.compania ? [form.compania.toUpperCase()] : [])])];
  const raizCompania = (c) => String(c || '').toUpperCase().split(' ')[0].replace(/([A-Z])\d+$/, '$1');
  const accesosDe = (compania) => accesos.accesos.filter((a) => !compania || raizCompania(a.compania) === raizCompania(compania));
  const sinReferencia = (lista || []).some((s) => !s.referencia && s.facturas > 0);

  return (
    <div className="space-y-6">
      <CabeceraPagina icono={<Zap size={24} />} titulo={t('titulo', 'Suministros')}
        subtitulo={t('subtitulo', 'Luz, agua, gas, fibra y móvil de cada piso. Las facturas se guardan en el piso, carpeta Suministros, como «TIPO EMPRESA AAAA.MM».')} />
      <AvisoError>{error}</AvisoError>
      <AvisoOk>{aviso}</AvisoOk>

      {/* Dos pestañas (21/12/2026, petición del usuario): las suministradoras (accesos y suministros) y sus facturas */}
      <Tabs urlParam="pestana" tabs={[
        { id: 'suministradoras', label: t('tab_suministradoras', 'Suministradoras de servicios'), icon: <KeyRound size={16} />, content: (
      <div className="space-y-6 pt-4">
      {/* ── Accesos a las compañías ── */}
      <Panel>
        <CabeceraPanel icono={<KeyRound size={20} />} titulo={t('accesos', 'Accesos a las compañías')} contador={String(accesos.accesos.length)}
          anadir={puedeEscribir ? { texto: t('nuevo_acceso', 'Nuevo acceso'), onClick: () => { setFormAcceso({ ...VACIO_ACCESO, url: accesos.urls?.ENDESA || '' }); setAviso(''); } } : undefined} />
        <Ayuda className="px-4">{t('accesos_ayuda', 'Usuario de la zona de clientes de cada compañía. La contraseña se guarda cifrada, como las de los bancos, y no se vuelve a mostrar.')}</Ayuda>
        {formAcceso && (
          <form onSubmit={guardarAcceso} className="flex flex-wrap items-end gap-4 p-4" autoComplete="off">
            <Campo etiqueta={t('col_compania', 'Compañía')}>
              <input list="suministros-companias-acceso" required value={formAcceso.compania}
                onChange={(e) => { const c = e.target.value.toUpperCase(); setFormAcceso((f) => ({ ...f, compania: c, url: f.url || accesos.urls?.[c] || '' })); }}
                className={`${CLASE_INPUT} font-mono`} style={ancho(formAcceso.compania, 10)} aria-label={t('col_compania', 'Compañía')} />
              <datalist id="suministros-companias-acceso">{catalogo.companias.map((c) => <option key={c.compania} value={c.compania} />)}</datalist>
            </Campo>
            <Campo etiqueta={t('col_url', 'Web')}>
              <input type="url" value={formAcceso.url || ''} onChange={(e) => setFormAcceso((f) => ({ ...f, url: e.target.value }))}
                className={`${CLASE_INPUT} font-mono`} style={ancho(formAcceso.url, 24)} aria-label={t('col_url', 'Web')} />
            </Campo>
            <Campo etiqueta={t('col_titular', 'Titular')}>
              <SelectLista value={String(formAcceso.titular_id || '')} onChange={(v) => setFormAcceso((f) => ({ ...f, titular_id: v }))} ariaLabel={t('col_titular', 'Titular')} className={CLASE_INPUT}
                opciones={[{ value: '', label: '—' }, ...accesos.titulares.map((x) => ({ value: String(x.id), label: x.nombre }))]} />
            </Campo>
            <Campo etiqueta={t('col_usuario', 'Usuario')}>
              <input value={formAcceso.usuario} onChange={(e) => setFormAcceso((f) => ({ ...f, usuario: e.target.value }))} autoComplete="off"
                className={`${CLASE_INPUT} font-mono`} style={ancho(formAcceso.usuario, 18)} aria-label={t('col_usuario', 'Usuario')} />
            </Campo>
            <Campo etiqueta={t('col_contrasena', 'Contraseña')}>
              <input type="password" value={formAcceso.contrasena} onChange={(e) => setFormAcceso((f) => ({ ...f, contrasena: e.target.value }))} autoComplete="new-password"
                onFocus={(e) => { if (formAcceso.contrasena === OCULTA) e.target.select(); }}
                title={formAcceso.contrasena === OCULTA ? t('contrasena_guardada', 'Guardada. Si no la cambias, se conserva.') : undefined}
                className={`${CLASE_INPUT} font-mono`} style={ancho(formAcceso.contrasena, 18)} aria-label={t('col_contrasena', 'Contraseña')} />
            </Campo>
            <Campo etiqueta={t('notas', 'Notas')}>
              <input value={formAcceso.notas || ''} onChange={(e) => setFormAcceso((f) => ({ ...f, notas: e.target.value }))} maxLength={500}
                className={CLASE_INPUT} style={ancho(formAcceso.notas, 16)} aria-label={t('notas', 'Notas')} />
            </Campo>
            <div className="flex gap-2">
              <Button type="submit" loading={ocupado} leftIcon={<Check size={16} />}>{t('guardar', 'Guardar')}</Button>
              <Button type="button" variant="outline" leftIcon={<X size={16} />} onClick={() => setFormAcceso(null)}>{t('cancelar', 'Cancelar')}</Button>
            </div>
          </form>
        )}
        {/* 21/12/2026: tabla al ancho justo, todo alineado a la izquierda y título corto en la última columna. */}
        <TablaTema ajustada compacta columnas={[{ texto: '' }, { texto: t('col_compania', 'Compañía') }, { texto: t('col_titular', 'Titular') }, { texto: t('col_usuario', 'Usuario') },
          { texto: t('col_estado', 'Claves') }, { texto: t('col_url', 'Web') }, { texto: t('col_suministros', 'Suministros') }]}>
          {accesos.accesos.map((a, i) => (
            <tr key={a.id} className={claseFila(i)}>
              <td className={`${TDS} whitespace-nowrap`}>
                {puedeEscribir && <BotonFila icono={<Pencil size={14} />} titulo={`${t('editar', 'Editar')}: ${nombreAcceso(a)}`}
                  onClick={() => editarAcceso(a)} />}
                {puedeBorrar && <BotonFila icono={<Trash2 size={14} />} titulo={`${t('borrar', 'Borrar')}: ${nombreAcceso(a)}`} onClick={() => borrarAcceso(a)} disabled={ocupado} />}
              </td>
              <td className={`${TDS} font-mono font-black select-text`}>{a.compania}</td>
              <td className={`${TDS} select-text`}>{a.titular_nombre || '—'}</td>
              <td className={`${TDS} font-mono select-text`}>{a.usuario_enmascarado || '—'}</td>
              <td className={`${TDS} select-text`}>{a.estado === 'ACTIVO' ? t('claves_ok', 'Guardadas') : t('sin_claves', 'Sin claves')}</td>
              <td className={`${TDS} font-mono text-xs select-text`}>{a.url || '—'}</td>
              <td className={`${TDS} font-mono select-text`}>{a.suministros}</td>
            </tr>
          ))}
          {!accesos.accesos.length && <FilaVacia columnas={7}>—</FilaVacia>}
        </TablaTema>
      </Panel>

      </div>
        ) },
        // Facturas (21/12/2026): los suministros de cada propiedad con sus facturas, en grupos Propiedad › Año › Suministro.
        { id: 'facturas', label: t('tab_facturas', 'Facturas'), icon: <FileText size={16} />, content: (
          <div className="space-y-4 pt-4">
            {form && (
              <Panel><form onSubmit={guardar} className="flex flex-wrap items-end gap-4 p-4">
                <Campo etiqueta={t('col_piso', 'Propiedad')}>
                  {form.id
                    ? <span className="block py-2 text-sm font-black select-text">{form.propiedad_codigo}</span>
                    : <SelectLista value={String(form.propiedad_id)} onChange={(v) => setForm((f) => ({ ...f, propiedad_id: v }))} ariaLabel={t('col_piso', 'Propiedad')} className={CLASE_INPUT}
                        opciones={[{ value: '', label: '—' }, ...pisos.map((p) => ({ value: String(p.id), label: nombrePiso(p) }))]} />}
                </Campo>
                <Campo etiqueta={t('col_tipo', 'Tipo')}>
                  <SelectLista value={form.tipo} onChange={(v) => setForm((f) => ({ ...f, tipo: v }))} ariaLabel={t('col_tipo', 'Tipo')} className={CLASE_INPUT}
                    opciones={catalogo.tipos.map((x) => ({ value: x, label: x }))} />
                </Campo>
                <Campo etiqueta={t('col_compania', 'Compañía')}>
                  <input list="suministros-companias" required value={form.compania} onChange={(e) => setForm((f) => ({ ...f, compania: e.target.value.toUpperCase() }))}
                    className={`${CLASE_INPUT} font-mono`} style={ancho(form.compania, 10)} aria-label={t('col_compania', 'Compañía')} />
                  <datalist id="suministros-companias">{companias.map((c) => <option key={c} value={c} />)}</datalist>
                </Campo>
                <Campo etiqueta={t('col_referencia', 'Contrato o CUPS')}>
                  <input value={form.referencia || ''} onChange={(e) => setForm((f) => ({ ...f, referencia: e.target.value.toUpperCase() }))} maxLength={60}
                    className={`${CLASE_INPUT} font-mono`} style={ancho(form.referencia, 22)} aria-label={t('col_referencia', 'Contrato o CUPS')} />
                </Campo>
                <Campo etiqueta={t('col_acceso', 'Acceso')}>
                  <SelectLista value={String(form.acceso_id || '')} onChange={(v) => setForm((f) => ({ ...f, acceso_id: v }))} ariaLabel={t('col_acceso', 'Acceso')} className={CLASE_INPUT}
                    opciones={[{ value: '', label: '—' }, ...accesosDe(form.compania).map((a) => ({ value: String(a.id), label: nombreAcceso(a) }))]} />
                </Campo>
                <Campo etiqueta={t('notas', 'Notas')}>
                  <input value={form.notas || ''} onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))} maxLength={500}
                    className={CLASE_INPUT} style={ancho(form.notas, 16)} aria-label={t('notas', 'Notas')} />
                </Campo>
                <div className="flex gap-2">
                  <Button type="submit" loading={ocupado} disabled={!form.id && !form.propiedad_id} leftIcon={<Check size={16} />}>{t('guardar', 'Guardar')}</Button>
                  <Button type="button" variant="outline" leftIcon={<X size={16} />} onClick={() => setForm(null)}>{t('cancelar', 'Cancelar')}</Button>
                </div>
              </form></Panel>
            )}
            <FacturasSuministros t={t} pisos={pisos} suministros={lista} version={lista} puedeEscribir={puedeEscribir} puedeBorrar={puedeBorrar} ocupado={ocupado}
              onEditar={(x) => { setForm({ ...x, referencia: x.referencia || '', acceso_id: x.acceso_id || '', notas: x.notas || '' }); setAviso(''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
              onBorrar={borrar} onDescargar={descargar}
              cabecera={(<>
                {puedeEscribir && sinReferencia && (
                  <Button size="sm" variant="outline" loading={ocupado} leftIcon={<ScanSearch size={15} />} onClick={detectar}>{t('detectar_cups', 'Leer CUPS de las facturas')}</Button>
                )}
                {puedeEscribir && <Button size="sm" leftIcon={<Plus size={15} />} onClick={() => { setForm({ ...VACIO }); setAviso(''); }}>{t('nuevo', 'Nuevo suministro')}</Button>}
              </>)} />
          </div>
        ) },
        // Descargas (21/12/2026): siempre por suministrador; al terminar, lo descargado.
        { id: 'descargas', label: t('tab_descargas', 'Descargas'), icon: <Download size={16} />, content: (
          <DescargasSuministros t={t} puedeEscribir={puedeEscribir} onCambio={cargar} />
        ) },
      ]} />
    </div>
  );
}
