/**
 * ExploradorDocumentos (24/12/2026, petición del usuario; antes dentro de ConciliacionesPage): como el Explorador de
 * archivos de Windows. Barra con la ruta (cada trozo se pulsa), «Subir un nivel», carpetas y archivos, buscador.
 *   · onElegir(id):   elegir un documento (justificante de una conciliación).
 *   · onSubir(file, { tabla, id, carpeta }): subir un PDF a la carpeta abierta.
 *   · onCarpeta({ tabla, id, carpeta, ruta }): elegir la carpeta abierta como destino («Mover aquí»).
 * Sin Multimedia. Empieza en `inicio` = { tabla, id, carpeta? }.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Folder, FileText, ArrowUp, Building2, Landmark } from 'lucide-react';
import { Button, Spinner } from '../UI';
import { apiFetch, authHeaders } from '../../services/api';
import { formatFechaDocumento } from '../../utils/format';

const pedir = async (ruta) => {
  const r = await apiFetch(ruta, { headers: authHeaders() });
  const b = await r.json().catch(() => ({}));
  if (!r.ok || b.success === false) throw new Error(b.message || 'No se pudo completar la operación.');
  return b;
};

export default function ExploradorDocumentos({ t, inicio, ocupado = false, onElegir = null, onSubir = null, onCarpeta = null, textoCarpeta = '' }) {
  // Como el Explorador de archivos de Windows (24/12/2026, petición del usuario): barra con la ruta, botón «Subir un
  // nivel», carpetas (con cuántos documentos tienen) y archivos; buscar dentro de la carpeta abierta y sus subcarpetas.
  const [objetos, setObjetos] = useState(null);   // { propiedades, entidades }
  const [tabla, setTabla] = useState(inicio?.tabla || null);
  const [objeto, setObjeto] = useState(inicio?.id || null);
  const [arbol, setArbol] = useState(null);       // { carpetas, documentos }
  const [carpeta, setCarpeta] = useState(null);   // id de la carpeta abierta (null = raíz del objeto)
  const [buscar, setBuscar] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { pedir('/files/explorador/objetos').then(setObjetos).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    setArbol(null); setCarpeta(null); setBuscar('');
    if (!tabla || !objeto) return;
    pedir(`/files/explorador/documentos?tabla=${tabla}&id=${objeto}`).then((x) => {
      setArbol(x);
      // Se abre la carpeta propuesta (la de la misma casilla) si es del piso de la cuenta.
      if (inicio?.carpeta && tabla === inicio.tabla && Number(objeto) === Number(inicio.id) && x.carpetas.some((k) => k.id === Number(inicio.carpeta))) setCarpeta(Number(inicio.carpeta));
    }).catch((e) => setError(e.message));
  }, [tabla, objeto]);
  useEffect(() => { setBuscar(''); }, [carpeta]);
  const lista = tabla === 'im_property' ? objetos?.propiedades : objetos?.entidades;
  const elegido = (lista || []).find((x) => Number(x.id) === Number(objeto));
  const nombreObjeto = elegido ? (elegido.codigo ? `${elegido.codigo} · ${elegido.nombre}` : elegido.nombre) : '';
  const cadena = [];   // carpetas desde la raíz hasta la abierta
  for (let c = carpeta, n = 0; c && arbol && n < 15; n += 1) {
    const k = arbol.carpetas.find((x) => x.id === c);
    if (!k) break;
    cadena.unshift(k); c = k.padre_id;
  }
  // Documentos de una carpeta y de todas sus subcarpetas (para contar y para buscar).
  const debajo = (id) => {
    const ids = new Set([id]);
    for (let cambio = true; cambio;) {
      cambio = false;
      for (const k of arbol.carpetas) if (k.padre_id && ids.has(k.padre_id) && !ids.has(k.id)) { ids.add(k.id); cambio = true; }
    }
    return arbol.documentos.filter((d) => ids.has(d.categoria_id));
  };
  // Todas las carpetas, también las vacías (para poder subir a ellas), con cuántos documentos tienen.
  const hijas = arbol ? arbol.carpetas.filter((k) => (k.padre_id || null) === (carpeta || null)).map((k) => ({ ...k, n: debajo(k.id).length })) : [];
  const [encima, setEncima] = useState(false);
  const input = useRef(null);
  const q = buscar.trim().toLowerCase();
  const enBusqueda = Boolean(q && arbol);
  const docsAqui = !arbol ? [] : enBusqueda
    ? (carpeta ? debajo(carpeta) : arbol.documentos).filter((d) => String(d.nombre_original || '').toLowerCase().includes(q))
    : (carpeta ? arbol.documentos.filter((d) => d.categoria_id === carpeta) : []);
  const subir = () => {
    if (carpeta) { setCarpeta(cadena.length > 1 ? cadena[cadena.length - 2].id : null); return; }
    if (objeto) { setObjeto(null); return; }
    setTabla(null);
  };
  const carpetaDe = (d) => arbol.carpetas.find((k) => k.id === d.categoria_id)?.nombre || '';
  const Paso = ({ onClick, children }) => <button type="button" onClick={onClick} className="rounded px-1 font-bold hover:underline">{children}</button>;
  const fila = 'flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-surface-hover';
  return (
    <div className="space-y-2">
      <p className="select-text text-xs font-bold">{t('elegir_documento', 'O elige uno de los documentos ya subidos')}</p>
      {error && <p role="alert" className="select-text font-bold text-destructive-text">⚠ {error}</p>}
      {/* Barra de dirección: la ruta entera, cada trozo pulsable, y «Subir un nivel» */}
      <div className="flex items-center gap-1">
        <button type="button" onClick={subir} disabled={!tabla} className="rounded border border-border p-1 hover:bg-surface-hover disabled:opacity-40"
          aria-label={t('subir_nivel', 'Subir un nivel')} title={t('subir_nivel', 'Subir un nivel')}><ArrowUp size={15} aria-hidden="true" /></button>
        <nav aria-label={t('ruta_documento', 'Ruta del documento')} className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5 rounded border border-border px-1 py-0.5 text-sm">
          <Paso onClick={() => { setTabla(null); setObjeto(null); }}>{t('documentos_raiz', 'Documentos')}</Paso>
          {tabla && <><span aria-hidden="true">›</span><Paso onClick={() => setObjeto(null)}>{tabla === 'im_property' ? t('propiedades', 'Propiedades') : t('entidades', 'Entidades')}</Paso></>}
          {tabla && objeto && <><span aria-hidden="true">›</span><Paso onClick={() => setCarpeta(null)}>{nombreObjeto}</Paso></>}
          {cadena.map((k) => <React.Fragment key={k.id}><span aria-hidden="true">›</span><Paso onClick={() => setCarpeta(k.id)}>{k.nombre}</Paso></React.Fragment>)}
        </nav>
      </div>
      {arbol && (
        <input className="input-base w-[28ch] max-w-full" value={buscar} onChange={(e) => setBuscar(e.target.value)}
          placeholder={carpeta ? t('buscar_en_carpeta', 'Buscar en esta carpeta') : t('buscar_en_todo', 'Buscar en todos sus documentos')} aria-label={t('buscar_documento', 'Buscar documento')} />
      )}
      {/* Contenido: carpetas primero y después los archivos, como en Windows */}
      <div role="list" className="max-h-64 overflow-auto rounded border border-border p-1">
        {!tabla && [['im_property', t('propiedades', 'Propiedades'), Building2], ['m_company', t('entidades', 'Entidades'), Landmark]].map(([v, txt, Icono]) => (
          <button key={v} type="button" role="listitem" className={fila} onClick={() => setTabla(v)}><Icono size={16} aria-hidden="true" /><span>{txt}</span></button>
        ))}
        {tabla && !objeto && (lista || []).map((o) => (
          <button key={o.id} type="button" role="listitem" className={fila} onClick={() => setObjeto(o.id)}>
            <Folder size={16} aria-hidden="true" /><span>{o.codigo ? `${o.codigo} · ${o.nombre}` : o.nombre}</span>
          </button>
        ))}
        {tabla && objeto && !arbol && !error && <Spinner />}
        {!enBusqueda && hijas.map((k) => (
          <button key={k.id} type="button" role="listitem" className={fila} onClick={() => setCarpeta(k.id)}>
            <Folder size={16} aria-hidden="true" /><span className="flex-1">{k.nombre}</span><span className="text-xs">{k.n}</span>
          </button>
        ))}
        {docsAqui.map((d) => (
          <div key={d.id} role="listitem" className={`${fila} flex-wrap`}>
            <FileText size={16} aria-hidden="true" />
            <span className="select-text min-w-0 flex-1 break-words">{d.nombre_original}{enBusqueda && carpetaDe(d) ? <span className="text-xs"> · {carpetaDe(d)}</span> : null}</span>
            <span className="select-text font-mono text-xs">{d.fecha ? formatFechaDocumento(d.fecha) : ''}</span>
            {onElegir && <Button size="xs" variant="primary" disabled={ocupado} onClick={() => onElegir(d.id)}>{t('elegir', 'Elegir')}</Button>}
          </div>
        ))}
        {arbol && !docsAqui.length && (enBusqueda || !hijas.length) && <p className="select-text p-1 text-xs">{t('carpeta_vacia', 'No hay documentos aquí.')}</p>}
      </div>
      {/* Subir a la carpeta abierta (24/12/2026, petición del usuario): botón o arrastrar el PDF. */}
      {onSubir && arbol && carpeta && (
        <div className="flex items-stretch gap-2">
          <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => input.current?.click()}>
            {t('subir_aqui', 'Subir PDF a {c}').replace('{c}', cadena[cadena.length - 1]?.nombre || '')}
          </Button>
          <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden"
            onChange={(e) => { onSubir(e.target.files?.[0], { tabla, id: objeto, carpeta }); e.target.value = ''; }} />
          <div onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
            onDrop={(e) => { e.preventDefault(); setEncima(false); onSubir(e.dataTransfer.files?.[0], { tabla, id: objeto, carpeta }); }}
            className={`flex min-h-[2.5rem] flex-1 items-center justify-center rounded-md border-2 border-dashed px-2 text-xs font-bold ${encima ? 'border-primary' : 'border-border'}`}>
            <span className="select-text">{t('arrastra_aqui', 'Arrastra aquí el PDF')}</span>
          </div>
        </div>
      )}
      {/* Elegir la carpeta abierta como destino (p. ej. «Mover aquí», 24/12/2026). */}
      {onCarpeta && arbol && carpeta && (
        <Button size="sm" variant="primary" disabled={ocupado}
          onClick={() => onCarpeta({ tabla, id: objeto, carpeta, ruta: [tabla === 'im_property' ? t('propiedades', 'Propiedades') : t('entidades', 'Entidades'), nombreObjeto, ...cadena.map((k) => k.nombre)].join(' › ') })}>
          {(textoCarpeta || t('mover_aqui', 'Mover aquí: {c}')).replace('{c}', cadena[cadena.length - 1]?.nombre || '')}
        </Button>
      )}
      {(onSubir || onCarpeta) && arbol && !carpeta && <p className="select-text text-xs font-bold">{onCarpeta ? t('abre_carpeta_destino', 'Abre la carpeta de destino.') : t('abre_carpeta_subir', 'Para subir un PDF nuevo, abre la carpeta donde se guarda.')}</p>}
    </div>
  );
}

