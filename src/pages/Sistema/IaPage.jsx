/**
 * IaPage — Auxiliares ▸ Claves de IA (05/10/2026).
 *
 * Proveedores de IA para leer facturas: Anthropic, OpenAI y Google.
 * Tabla s_ia. La clave se guarda cifrada; aquí se ve con el ojo (cada vez que
 * se muestra queda en la auditoría) y se puede cambiar. Solo roles 3 y 4.
 *
 * API: /ia/proveedores · /ia/modelos · /ia/proveedores/:id/clave · /ia/proveedores/:id/probar
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, Eye, EyeOff, Pencil, Trash2, PlugZap, Check, ExternalLink, RefreshCw, Copy } from 'lucide-react';
import Button from '../../components/UI/Button';
import { Modal } from '../../components/UI/Modal';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import {
  CabeceraPagina, Panel, CabeceraPanel, Campo, Casilla, AvisoError, AvisoOk, SinDato, CLASE_INPUT, TablaTema, claseFila, TD, BotonFila, FilaVacia,
} from '../../components/UI/TemaPagina';

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: { ...authHeaders(), ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) } });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0]?.message || b.message || `Error ${r.status}`);
  return b;
}

const PROVEEDORES = [['ANTHROPIC', 'Anthropic (Claude)'], ['OPENAI', 'OpenAI (GPT)'], ['GOOGLE', 'Google (Gemini)']];
/**
 * Nombre legible a partir del id del modelo (25/12/2026, petición del usuario: «renombra las IA siempre de forma
 * automática con el modelo, p. ej. Claude Opus 5.5»): claude-opus-5-5 → Claude Opus 5.5, gpt-6.1-terra → GPT-6.1 Terra,
 * gemini-3.5-flash-lite → Gemini 3.5 Flash-Lite. Quita la fecha final (claude-haiku-4-5-20251001 → Claude Haiku 4.5).
 */
export function nombreDeModelo(id) {
  let x = String(id || '').trim().replace(/^models\//, '').replace(/-\d{8}$/, '').replace(/-latest$/, '');
  if (!x) return '';
  x = x.replace(/(\d+)-(\d+)(?=$|-)/g, '$1.$2');                  // 5-5 → 5.5
  const partes = x.split('-');
  const out = [];
  for (let i = 0; i < partes.length; i += 1) {
    const w = partes[i];
    if (/^gpt$/i.test(w) && partes[i + 1]) { out.push(`GPT-${partes[i + 1]}`); i += 1; continue; }
    if (/^lite$/i.test(w) && out.length) { out[out.length - 1] += '-Lite'; continue; }
    out.push(/^\d/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1));
  }
  return out.join(' ');
}

// Mensajes de la prueba que dicen que la clave no tiene saldo o ha llegado a su límite.
const SIN_SALDO = /saldo|cr[eé]dito|credit|quota|billing|insufficient|exceeded|payment|balance/i;

const VACIO = { nombre: '', proveedor: 'GOOGLE', modelo: 'gemini-3.8-flash', url_claves: 'https://aistudio.google.com/apikey', clave: '', activo: true, por_defecto: false, precio_entrada: '', precio_salida: '' };
const precioTxt = (v) => (v == null || v === '' ? '' : String(Number(v)).replace('.', ','));
const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : null);

export default function IaPage() {
  const { t } = useTmTr('Ia');
  const [lista, setLista] = useState([]);
  const [modelos, setModelos] = useState({});
  const [urls, setUrls] = useState({});
  const [form, setForm] = useState(null);
  const [verClave, setVerClave] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(null);
  // Modelos que ofrece el proveedor con la clave (25/12/2026, petición del usuario): se consultan al editar una clave
  // guardada y con «Actualizar lista». `remotos` = { lista, proveedor, error, cargando }; `aMano` = escribir otro.
  const [remotos, setRemotos] = useState(null);
  const [aMano, setAMano] = useState(false);
  const consultarModelos = async (f = form) => {
    if (!f) return;
    setRemotos({ lista: [], proveedor: f.proveedor, cargando: true });
    try {
      const b = await pedir('/ia/modelos/consultar', { method: 'POST', body: JSON.stringify({ proveedor: f.proveedor, id: f.id || f.copiar_de || null, clave: f.clave || null }) });
      setRemotos({ lista: b.data || [], proveedor: f.proveedor, cargando: false });
      setAMano(false);
    } catch (e) { setRemotos({ lista: [], proveedor: f.proveedor, cargando: false, error: e.message }); }
  };

  const cargar = useCallback(async () => {
    try { setLista((await pedir('/ia/proveedores')).data || []); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); pedir('/ia/modelos').then((b) => { setModelos(b.data || {}); setUrls(b.urls || {}); }).catch(() => {}); }, [cargar]);

  const [pestanaGuardada, setPestana] = useState(() => { try { return localStorage.getItem('ia.pestana') || 'GOOGLE'; } catch { return 'GOOGLE'; } });
  // Solo hay pestaña de los proveedores con alguna clave (25/12/2026, petición del usuario): al borrar la última de
  // uno, su pestaña desaparece; al crear una de otro, aparece la suya.
  const conClaves = PROVEEDORES.filter(([v]) => lista.some((x) => x.proveedor === v));
  const pestana = conClaves.some(([v]) => v === pestanaGuardada) ? pestanaGuardada : (conClaves[0] || [pestanaGuardada])[0];
  // Prioridad 1, 2 y 3 (25/12/2026, petición del usuario): sustituyen a «Por defecto». Una IA por prioridad.
  // «Leer documentos» (25/12/2026, petición del usuario): la IA que lee facturas y documentos; marca L en la tabla.
  const lecturaId = (lista.find((x) => Number(x.lectura) === 1) || {}).id || '';
  const cambiarLectura = async (id) => {
    setError(''); setAviso('');
    try { await pedir('/ia/lectura', { method: 'PUT', body: JSON.stringify({ id: id ? Number(id) : null }) }); await cargar(); } catch (e) { setError(e.message); }
  };
  const prioridadDe = (n) => (lista.find((x) => Number(x.prioridad) === n) || {}).id || '';
  const cambiarPrioridad = async (n, id) => {
    const actual = { p1: prioridadDe(1) || null, p2: prioridadDe(2) || null, p3: prioridadDe(3) || null };
    // La misma IA no puede estar en dos prioridades: si ya estaba en otra, sale de allí.
    for (const k of ['p1', 'p2', 'p3']) if (id && Number(actual[k]) === Number(id)) actual[k] = null;
    actual[`p${n}`] = id ? Number(id) : null;
    setError(''); setAviso('');
    try { await pedir('/ia/prioridades', { method: 'PUT', body: JSON.stringify(actual) }); await cargar(); } catch (e) { setError(e.message); }
  };
  // Actualizar modelos (25/12/2026, petición del usuario): pide al proveedor su lista; los que ya no da quedan con ✕
  // y los nuevos salen en una ventana para marcarlos (clic marca, otro clic desmarca). «Aceptar» los añade.
  const [actualizacion, setActualizacion] = useState(null);   // { proveedor, cargando, nuevos, retirados, vuelven, conPrecioNuevo, marcados:Set, error }
  const actualizarModelos = async () => {
    setError(''); setAviso('');
    setActualizacion({ proveedor: pestana, cargando: true, marcados: new Set() });
    try {
      const { data } = await pedir('/ia/modelos/actualizar', { method: 'POST', body: JSON.stringify({ proveedor: pestana }) });
      setActualizacion({ proveedor: pestana, ...data, marcados: new Set() });
      await cargar();
    } catch (e) { setActualizacion(null); setError(e.message); }
  };
  const marcarModelo = (id) => setActualizacion((a) => { const m = new Set(a.marcados); if (m.has(id)) m.delete(id); else m.add(id); return { ...a, marcados: m }; });
  const aceptarModelos = async () => {
    const a = actualizacion;
    if (!a.marcados.size) { setActualizacion(null); return; }
    setActualizacion({ ...a, guardando: true });
    try {
      const { data } = await pedir('/ia/modelos/anadir', { method: 'POST', body: JSON.stringify({ proveedor: a.proveedor, modelos: [...a.marcados] }) });
      setActualizacion(null); setAviso(t('n_anadidos', '{n} modelos añadidos.').replace('{n}', data.anadidos)); await cargar();
    } catch (e) { setActualizacion({ ...a, guardando: false, error: e.message }); }
  };
  const elegirPestana = (v) => { setPestana(v); try { localStorage.setItem('ia.pestana', v); } catch { /* sin almacenamiento */ } };
  // «Nuevo» en la pestaña elegida: con su proveedor y su web de claves.
  const nuevo = () => {
    setError(''); setAviso(''); setVerClave(false); setRemotos(null); setAMano(false);
    setForm({ ...VACIO, proveedor: pestana, modelo: pestana === VACIO.proveedor ? VACIO.modelo : '', url_claves: urls[pestana] || VACIO.url_claves });
  };
  const editar = (p) => {
    setError(''); setAviso(''); setVerClave(false); setAMano(false);
    const f = { id: p.id, nombre: p.nombre, proveedor: p.proveedor, modelo: p.modelo, url_claves: p.url_claves || '', clave: '', claveCargada: false, clave_final: p.clave_final, activo: Boolean(p.activo), por_defecto: Boolean(p.por_defecto), precio_entrada: precioTxt(p.precio_entrada), precio_salida: precioTxt(p.precio_salida) };
    setForm(f);
    if (p.clave_final) consultarModelos(f); else setRemotos(null);   // al editar, la lista al día
  };
  // «Copiar» (25/12/2026, petición del usuario): todo igual menos el modelo (no se puede repetir) y el nombre (lo da
  // el modelo que se elija). La copia usa la misma clave que la original.
  const copiar = (p) => {
    setError(''); setAviso(''); setVerClave(false); setAMano(false);
    const f = { copiar_de: p.id, nombre: '', proveedor: p.proveedor, modelo: '', url_claves: p.url_claves || '', clave: '', claveCargada: false, clave_final: p.clave_final, activo: Boolean(p.activo), por_defecto: false, precio_entrada: '', precio_salida: '' };
    setForm(f);
    if (p.clave_final) consultarModelos(f); else setRemotos(null);
  };
  // Modelos ya dados de alta de un proveedor (para no repetirlos), sin contar el que se edita.
  const usados = (proveedor) => new Set(lista.filter((x) => x.proveedor === proveedor && x.id !== form?.id).map((x) => x.modelo));

  // El ojo: la primera vez trae la clave del servidor (queda en la auditoría).
  const alternarClave = async () => {
    if (!verClave && form.id && !form.claveCargada && !form.clave) {
      try {
        const { data } = await pedir(`/ia/proveedores/${form.id}/clave`);
        setForm((f) => ({ ...f, clave: data.clave, claveCargada: true, claveOriginal: data.clave }));
      } catch (e) { setError(e.message); return; }
    }
    setVerClave((v) => !v);
  };

  const guardar = async (ev) => {
    ev.preventDefault();
    setOcupado('guardar'); setError('');
    try {
      const { id, claveCargada, claveOriginal, clave_final: _f, ...datos } = form;
      // Si solo se ha mirado la clave, no se reenvía.
      if (claveCargada && datos.clave === claveOriginal) delete datos.clave;
      if (!datos.clave) delete datos.clave;
      await pedir(id ? `/ia/proveedores/${id}` : '/ia/proveedores', { method: id ? 'PUT' : 'POST', body: JSON.stringify(datos) });
      setForm(null); setAviso(t('guardado', 'Guardado.')); await cargar();
    } catch (e) { setError(e.message); }
    finally { setOcupado(null); }
  };

  const borrar = async (p) => {
    if (!window.confirm(t('confirmar_borrar', '¿Borrar «{nombre}»?').replace('{nombre}', p.nombre))) return;
    try { await pedir(`/ia/proveedores/${p.id}`, { method: 'DELETE' }); await cargar(); } catch (e) { setError(e.message); }
  };

  const probar = async (p) => {
    setOcupado(`probar${p.id}`); setError(''); setAviso('');
    try {
      const { data } = await pedir(`/ia/proveedores/${p.id}/probar`, { method: 'POST' });
      if (data.ok) setAviso(`${p.nombre}: ${data.mensaje}`); else setError(`${p.nombre}: ${data.mensaje}`);
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setOcupado(null); }
  };

  const fc = (k) => ({ value: form?.[k] ?? '', onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const sugeridos = modelos[form?.proveedor] || [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <CabeceraPagina icono={<Sparkles size={24} />} titulo={t('titulo', 'Claves de IA')}
        subtitulo={t('subtitulo', 'Proveedores de IA para leer facturas: modelo, clave (se guarda cifrada) y dónde se crea.')} />
      <AvisoError>{error}</AvisoError>
      <AvisoOk>{aviso}</AvisoOk>

      {form && (
        <Panel className="p-5">
          <form onSubmit={guardar} className="grid gap-4 rejilla-campos">
            <Campo etiqueta={t('nombre', 'Nombre')} ancho="sm:col-span-2"><input required maxLength={80} autoFocus {...fc('nombre')} placeholder="Claude Opus 5.5" className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('proveedor', 'Proveedor')} ancho="sm:col-span-2">
              <select value={form.proveedor} onChange={(e) => setForm((f) => ({ ...f, proveedor: e.target.value, modelo: (modelos[e.target.value] || [''])[0], url_claves: urls[e.target.value] || f.url_claves }))} className={CLASE_INPUT}>
                {PROVEEDORES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
            </Campo>
            <Campo etiqueta={t('modelo', 'Modelo')} ancho="sm:col-span-2">
              {(() => {
                // Con la lista del proveedor: un desplegable con todos sus modelos (y «Otro» para escribirlo a mano).
                const ya = usados(form.proveedor);
                const lista = (remotos && remotos.proveedor === form.proveedor ? remotos.lista : []).filter((m) => !ya.has(m.id));
                const base = lista.some((m) => m.id === form.modelo) || !form.modelo ? lista : [{ id: form.modelo, nombre: form.modelo }, ...lista];
                const opciones = form.modelo ? base : [{ id: '', nombre: t('elige_modelo', '— Elige el modelo —') }, ...base];
                // El nombre lo da el modelo elegido (25/12/2026, petición del usuario).
                const elegir = (idModelo) => {
                  const m = lista.find((x) => x.id === idModelo);
                  setForm((f) => ({ ...f, modelo: idModelo, nombre: m && m.nombre && m.nombre !== idModelo ? m.nombre : nombreDeModelo(idModelo) }));
                };
                return (
                  <div className="flex flex-col gap-1">
                    <div className="flex gap-2">
                      {lista.length && !aMano ? (
                        <select required value={form.modelo} onChange={(e) => (e.target.value === '__otro' ? setAMano(true) : elegir(e.target.value))}
                          className={`${CLASE_INPUT} w-auto font-mono`}>
                          {opciones.map((m) => <option key={m.id || 'vacio'} value={m.id}>{m.id && m.nombre !== m.id ? `${m.nombre} · ${m.id}` : m.nombre}</option>)}
                          <option value="__otro">{t('modelo_otro', 'Otro (escribirlo a mano)…')}</option>
                        </select>
                      ) : (
                        <>
                          <input required maxLength={100} list="ia-modelos" value={form.modelo}
                            onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, modelo: v, nombre: nombreDeModelo(v) })); }}
                            className={`${CLASE_INPUT} font-mono`} />
                          <datalist id="ia-modelos">{(lista.length ? lista.map((m) => m.id) : sugeridos).map((m) => <option key={m} value={m} />)}</datalist>
                        </>
                      )}
                      <Button type="button" variant="secondary" size="sm" leftIcon={<RefreshCw size={14} />} onClick={() => consultarModelos()}
                        disabled={remotos?.cargando} title={t('actualizar_modelos', 'Pedir al proveedor la lista de sus modelos (con la clave)')}>
                        {remotos?.cargando ? t('consultando', 'Consultando…') : t('actualizar_lista', 'Actualizar lista')}
                      </Button>
                    </div>
                    {remotos?.error && <span className="select-text text-xs font-bold">⚠ {remotos.error}</span>}
                    {lista.length > 0 && <span className="select-text text-xs">{t('modelos_n', '{n} modelos del proveedor').replace('{n}', lista.length)}</span>}
                  </div>
                );
              })()}
            </Campo>
            <Campo etiqueta={t('url_claves', 'Dónde se crean las claves (URL)')} ancho="sm:col-span-full">
              <div className="flex gap-2">
                <input type="url" maxLength={300} {...fc('url_claves')} placeholder="https://…" className={`${CLASE_INPUT} font-mono`} />
                {form.url_claves && (
                  <a href={form.url_claves} target="_blank" rel="noopener noreferrer" title={t('abrir', 'Abrir')} aria-label={t('abrir', 'Abrir')}
                    className="grid place-items-center rounded-xl border border-border px-3 hover:bg-surface-hover hover:text-on-surface-hover"><ExternalLink size={18} /></a>
                )}
              </div>
            </Campo>
            <Campo etiqueta={t('clave', 'Clave API')} ancho="sm:col-span-2">
              <div className="flex gap-2">
                <input type={verClave ? 'text' : 'password'} autoComplete="new-password" {...fc('clave')}
                  placeholder={form.id ? `${t('sin_cambios', 'Sin cambios')} ${form.clave_final || ''}` : ''} className={`${CLASE_INPUT} font-mono`} />
                <button type="button" onClick={alternarClave} aria-label={verClave ? t('ocultar', 'Ocultar') : t('ver', 'Ver')} title={verClave ? t('ocultar', 'Ocultar') : t('ver', 'Ver')}
                  className="rounded-xl border border-border px-3 hover:bg-surface-hover hover:text-on-surface-hover">{verClave ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </div>
            </Campo>
            {/* Precio (18/10/2026): se enseña al elegir otra IA cuando una está saturada. */}
            <Campo etiqueta={t('precio_entrada', 'Precio entrada ($ / millón de tokens)')}><input inputMode="decimal" {...fc('precio_entrada')} placeholder="0,30" className={`${CLASE_INPUT} font-mono`} /></Campo>
            <Campo etiqueta={t('precio_salida', 'Precio salida ($ / millón de tokens)')}><input inputMode="decimal" {...fc('precio_salida')} placeholder="2,50" className={`${CLASE_INPUT} font-mono`} /></Campo>
            <div className="flex items-end gap-6 pb-2 sm:col-span-2">
              <Casilla etiqueta={t('activa', 'Activa')} checked={form.activo} onChange={(v) => setForm((f) => ({ ...f, activo: v }))} />
            </div>
            <div className="flex justify-end gap-2 sm:col-span-full">
              <Button type="button" variant="secondary" onClick={() => setForm(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" loading={ocupado === 'guardar'} leftIcon={<Check size={16} />}>{t('guardar', 'Guardar')}</Button>
            </div>
          </form>
        </Panel>
      )}

      {lista.length > 0 && (
        <Panel className="p-4">
          <p className="select-text text-sm font-black">{t('prioridades', 'Orden de uso')}</p>
          {/* Explicación y «Leer documentos» en la misma fila; el desplegable, al final (25/12/2026, petición del usuario). */}
          <div className="mb-3 flex items-center gap-4">
          <p className="select-text min-w-0 flex-1 text-xs">{t('prioridades_ayuda', 'Se usa la Prioridad 1. Si está saturada o sin crédito, la 2 y después la 3.')}</p>
          <label className="flex shrink-0 items-center gap-2">
            <span className="select-text shrink-0 text-xs font-bold" title={t('leer_documentos_ayuda', 'La IA que lee las facturas y los documentos (marca L).')}>{t('leer_documentos', 'Leer documentos')}:</span>
            <select value={lecturaId} onChange={(e) => cambiarLectura(e.target.value)} className={`${CLASE_INPUT} w-56 truncate`}
              title={(lista.find((x) => String(x.id) === String(lecturaId)) || {}).nombre || ''}>
              <option value="">{t('sin_prioridad', '— Ninguna —')}</option>
              {PROVEEDORES.filter(([v]) => lista.some((x) => x.proveedor === v)).map(([v, nom]) => (
                <optgroup key={v} label={nom}>
                  {lista.filter((x) => x.proveedor === v && Number(x.activo) && !Number(x.retirado) && x.tiene_clave).map((x) => (
                    <option key={x.id} value={x.id}>{x.nombre} · {x.modelo}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          </div>
          {/* Etiqueta y desplegable en la misma línea, las tres seguidas (25/12/2026, petición del usuario). */}
          <div className="flex flex-nowrap items-center gap-4">   {/* las tres en la misma fila (25/12/2026) */}
            {[1, 2, 3].map((n) => {
              const elegida = prioridadDe(n);
              const enOtra = new Set([1, 2, 3].filter((m) => m !== n).map(prioridadDe).filter(Boolean).map(Number));
              return (
                <label key={n} className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="select-text shrink-0 text-xs font-bold">{t('prioridad_n', 'Prioridad {n}').replace('{n}', n)}</span>
                  {/* A la mitad de ancho aunque no quepa todo el texto (25/12/2026, petición del usuario); el título lo enseña entero. */}
                  <select value={elegida} onChange={(e) => cambiarPrioridad(n, e.target.value)} className={`${CLASE_INPUT} w-full min-w-0 max-w-56 truncate`}
                    title={(lista.find((x) => String(x.id) === String(elegida)) || {}).nombre || ''}>
                    <option value="">{t('sin_prioridad', '— Ninguna —')}</option>
                    {PROVEEDORES.filter(([v]) => lista.some((x) => x.proveedor === v)).map(([v, nom]) => (
                      <optgroup key={v} label={nom}>
                        {lista.filter((x) => x.proveedor === v && Number(x.activo) && !Number(x.retirado) && x.tiene_clave && !enOtra.has(Number(x.id))).map((x) => (
                          <option key={x.id} value={x.id}>{x.nombre} · {x.modelo}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </Panel>
      )}

      {actualizacion && !actualizacion.cargando && (
        <Modal isOpen onClose={() => setActualizacion(null)} size="md" closeOnBackdrop={false}
          title={t('modelos_nuevos', 'Modelos nuevos de {proveedor}').replace('{proveedor}', (PROVEEDORES.find(([v]) => v === actualizacion.proveedor) || [null, actualizacion.proveedor])[1])}
          footer={(
            <>
              <Button type="button" variant="secondary" onClick={() => setActualizacion(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="button" onClick={aceptarModelos} disabled={actualizacion.guardando}>{t('aceptar', 'Aceptar')}{actualizacion.marcados.size ? ` (${actualizacion.marcados.size})` : ''}</Button>
            </>
          )}>
          <div className="space-y-3 text-sm">
            {actualizacion.retirados?.length > 0 && (
              <p className="select-text"><span className="font-black">{t('modelos_retirados', 'Ya no se pueden usar (salen con ✕):')}</span> {actualizacion.retirados.map((r) => r.nombre).join(', ')}</p>
            )}
            {actualizacion.vuelven?.length > 0 && (
              <p className="select-text"><span className="font-black">{t('modelos_vuelven', 'Vuelven a estar disponibles:')}</span> {actualizacion.vuelven.map((r) => r.nombre).join(', ')}</p>
            )}
            {actualizacion.conPrecioNuevo?.length > 0 && (
              <p className="select-text"><span className="font-black">{t('precios_rellenados', 'Precio añadido a:')}</span> {actualizacion.conPrecioNuevo.join(', ')}</p>
            )}
            {!actualizacion.nuevos?.length
              ? <p className="select-text font-bold">{t('sin_modelos_nuevos', 'No hay modelos nuevos.')}</p>
              : (
                <>
                  <p className="select-text text-xs">{t('modelos_nuevos_ayuda', 'Pulsa los que quieras añadir (otra vez para quitarlos). Precio en $ por millón de tokens, entrada / salida (orientativo).')}</p>
                  <ul className="max-h-[50vh] space-y-1 overflow-y-auto">
                    {actualizacion.nuevos.map((m) => {
                      const marcado = actualizacion.marcados.has(m.id);
                      return (
                        <li key={m.id}>
                          <button type="button" aria-pressed={marcado} onClick={() => marcarModelo(m.id)}
                            className={`flex w-full items-center gap-3 rounded-lg border-2 px-3 py-2 text-left ${marcado ? 'border-white bg-primary text-on-primary' : 'border-border hover:bg-surface-hover hover:text-on-surface-hover'}`}>
                            <span aria-hidden="true" className="w-4 font-black">{marcado ? '✓' : ''}</span>
                            <span className="min-w-0 flex-1"><span className="font-black">{m.nombre}</span> <span className="font-mono text-xs">{m.id}</span></span>
                            <span className="whitespace-nowrap font-mono text-xs">{m.precio_entrada == null ? '—' : `${precioTxt(m.precio_entrada)} / ${precioTxt(m.precio_salida)} $`}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            {actualizacion.error && <p role="alert" className="select-text font-bold">⚠ {actualizacion.error}</p>}
          </div>
        </Modal>
      )}

      <Panel className="overflow-hidden">
        <CabeceraPanel anadir={!form ? { texto: t('nuevo', 'Nuevo proveedor de IA'), onClick: nuevo } : null}
          icono={<Sparkles size={20} />} titulo={`${t('lista', 'Proveedores')} (${lista.length})`} />   {/* el total detrás, del mismo tamaño (25/12/2026) */}
        {/* Pestañas por proveedor (25/12/2026). Se recuerda la última elegida. */}
        <div role="tablist" aria-label={t('proveedor', 'Proveedor')} className="flex flex-wrap gap-2 border-b border-border px-3 pt-3">
          {conClaves.map(([v, n]) => {
            const activa = pestana === v;
            return (
              <button key={v} type="button" role="tab" aria-selected={activa} onClick={() => elegirPestana(v)}
                className={`rounded-t-lg border-b-2 px-4 py-2 text-sm font-black ${activa ? 'border-primary' : 'border-transparent hover:bg-surface-hover hover:text-on-surface-hover'}`}>
                {n} ({lista.filter((x) => x.proveedor === v).length})
              </button>
            );
          })}
          {conClaves.length > 0 && (
            <span className="ml-auto pb-1">
              <Button type="button" variant="secondary" size="sm" leftIcon={<RefreshCw size={14} />} onClick={actualizarModelos} disabled={actualizacion?.cargando}
                title={t('actualizar_modelos', 'Pedir al proveedor la lista de sus modelos (con la clave)')}>
                {actualizacion?.cargando ? t('consultando', 'Consultando…') : t('actualizar_modelos2', 'Actualizar modelos')}
              </Button>
            </span>
          )}
        </div>
        <div className="p-3">
          <TablaTema columnas={[
            { texto: '' }, { texto: t('prioridad_col', 'Prio.') }, { texto: t('nombre', 'Nombre') }, { texto: t('proveedor', 'Proveedor') }, { texto: t('modelo', 'Modelo') },
            { texto: t('precio', 'Precio'), derecha: true }, { texto: t('url_corta', 'Web') }, { texto: t('estado', 'Estado') }, { texto: t('ultima_prueba', 'Última prueba') }, { texto: t('usos', 'Usos'), derecha: true },
          ]}>
            {!lista.length && <FilaVacia columnas={10}>{t('vacio', 'Todavía no hay ninguno. Pulsa «+» para añadir el primero.')}</FilaVacia>}
            {/* Una pestaña por empresa (25/12/2026, petición del usuario): solo las de la pestaña elegida. */}
            {lista.filter((x) => x.proveedor === pestana).map((p, i) => {
              // Círculo de la prueba (25/12/2026, petición del usuario): verde si la prueba de ESTE modelo fue bien;
              // rojo si la última prueba hecha con la misma clave dijo que no hay saldo (entonces, en todos sus modelos).
              const mismaClave = lista.filter((x) => x.proveedor === p.proveedor && x.clave_final && x.clave_final === p.clave_final && x.ultima_prueba);
              const ultimaClave = mismaClave.sort((a, b) => String(b.ultima_prueba).localeCompare(String(a.ultima_prueba)))[0];
              const sinSaldo = ultimaClave && !Number(ultimaClave.ultima_prueba_ok) && SIN_SALDO.test(ultimaClave.ultimo_mensaje || '');
              const ok = !sinSaldo && p.ultima_prueba && Number(p.ultima_prueba_ok);
              const retirado = Number(p.retirado) === 1;
              const marca = sinSaldo ? t('sin_saldo', 'Sin saldo') : ok ? t('prueba_ok', 'Prueba correcta') : '';
              return (
              <tr key={p.id} className={claseFila(i)}>
                <td className={`${TD} whitespace-nowrap`}>
                  {retirado
                    ? <span title={t('retirado', 'El proveedor ya no permite usar este modelo')} className="mr-1 inline-block w-3 select-text text-center align-middle font-black">✕<span className="sr-only">{t('retirado', 'El proveedor ya no permite usar este modelo')}</span></span>
                    : (
                      <span title={marca || undefined} className={`mr-1 inline-block h-3 w-3 rounded-full align-middle ${sinSaldo ? 'bg-destructive-border' : ok ? 'bg-success-border' : ''}`}>
                        {marca && <span className="sr-only">{marca}</span>}
                      </span>
                    )}
                  {/* Retirado por el proveedor: no se edita, ni se copia, ni se prueba; solo se borra. */}
                  <BotonFila icono={<Pencil size={15} />} titulo={t('editar', 'Editar')} onClick={() => editar(p)} disabled={retirado} />
                  <BotonFila icono={<Copy size={15} />} titulo={t('copiar', 'Copiar (todo igual menos el modelo)')} onClick={() => copiar(p)} disabled={retirado} />
                  <BotonFila icono={<PlugZap size={15} />} titulo={ocupado === `probar${p.id}` ? t('probando', 'Probando…') : t('probar', 'Probar')} onClick={() => probar(p)} disabled={Boolean(ocupado) || retirado} />
                  <BotonFila icono={<Trash2 size={15} />} titulo={t('borrar', 'Borrar')} onClick={() => borrar(p)} />
                </td>
                <td className={`${TD} whitespace-nowrap text-center`}>
                  {/* Prioridad: su número dentro de un círculo, del color del texto, en su propia columna (25/12/2026, petición del usuario). */}
                  {/* «L»: la IA de leer documentos, también en un círculo (25/12/2026). */}
                  {Number(p.lectura) === 1 && (
                    <span title={t('leer_documentos', 'Leer documentos')}
                      className="mr-1 inline-grid h-6 w-6 place-items-center rounded-full border-2 border-current align-middle text-xs font-black">
                      <span aria-hidden="true">L</span><span className="sr-only">{t('leer_documentos', 'Leer documentos')}</span>
                    </span>
                  )}
                  {p.prioridad != null && (
                    <span title={t('prioridad_n', 'Prioridad {n}').replace('{n}', p.prioridad)}
                      className="inline-grid h-6 w-6 place-items-center rounded-full border-2 border-current align-middle text-xs font-black">
                      <span aria-hidden="true">{p.prioridad}</span><span className="sr-only">{t('prioridad_n', 'Prioridad {n}').replace('{n}', p.prioridad)}</span>
                    </span>
                  )}
                </td>
                <td className={TD}>
                  <span className="font-black">{p.nombre}</span>
                </td>
                <td className={TD}>{(PROVEEDORES.find(([v]) => v === p.proveedor) || [null, p.proveedor])[1]}</td>
                <td className={`${TD} font-mono text-xs`}>{p.modelo}</td>
                <td className={`${TD} whitespace-nowrap text-right font-mono`}>{p.precio_entrada == null && p.precio_salida == null ? <SinDato /> : `${precioTxt(p.precio_entrada) || '—'} / ${precioTxt(p.precio_salida) || '—'}`}</td>
                <td className={TD}>{p.url_claves ? <a href={p.url_claves} target="_blank" rel="noopener noreferrer" title={p.url_claves} aria-label={t('abrir', 'Abrir')} className="inline-flex rounded-md p-1 hover:bg-surface-hover hover:text-on-surface-hover"><ExternalLink size={15} /></a> : <SinDato />}</td>
                <td className={TD}>{Number(p.activo) ? t('activa', 'Activa') : t('inactiva', 'Inactiva')}</td>
                <td className={TD}>{p.ultima_prueba ? `${fechaHora(p.ultima_prueba)} · ${Number(p.ultima_prueba_ok) ? '✔' : '✖'}` : <SinDato />}{p.ultimo_mensaje && !Number(p.ultima_prueba_ok) ? <div className="text-xs">{p.ultimo_mensaje}</div> : null}</td>
                <td className={`${TD} text-right font-mono`}>{p.usos}</td>
              </tr>
              );
            })}
          </TablaTema>
        </div>
      </Panel>
    </div>
  );
}
