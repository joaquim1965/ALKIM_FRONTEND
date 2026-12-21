/**
 * FirmasPage — Cartera ▸ Firmas (19/12/2026, petición del usuario).
 *
 * Izquierda: datos en pestañas (General, Firma 1, Firma 2…, Inventario). Derecha, dos pestañas: «Documento» (el
 * texto ya relleno, lo que se firma) y «Plantilla» (el texto con los campos). Recorrido: Crear PDF → Enviar link → firman en el móvil (/firmar) →
 * Enviar a contratos. Hay 12 landings: una por documento en curso.
 *
 * API: /firmas (BACKEND/routes/firmasRoutes.js)
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, Eye, FileCheck, FileInput, FileText, Link2, Smartphone, ListChecks, Pencil, PenLine, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import Button from '../../components/UI/Button';
import Toggle from '../../components/UI/Toggle';
import { AvisoAtencion, AvisoError, AvisoOk, CabeceraPagina, CabeceraPanel, Campo, FilaVacia, MICRO, Panel, TablaTema, TD, claseFila, BotonFila } from '../../components/UI/TemaPagina';
import { VentanaEmergente } from '../../components/UI/ZonaArchivos';
import EditorPlantilla, { TraerWord } from '../../components/Firmas/EditorPlantilla';
import { ESTILO_PAPEL } from '../../components/Firmas/EditorTexto';
import PestanasDatos, { clave } from '../../components/Firmas/PestanasDatos';
import PestanaInventario from '../../components/Firmas/PestanaInventario';
import VentanaEnlace from '../../components/Firmas/VentanaEnlace';
import VentanaCampos, { avisoQuitar } from '../../components/Firmas/VentanaCampos';
import VentanaEmail from '../../components/Firmas/VentanaEmail';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';

async function api(ruta, { method = 'GET', body } = {}) {
  const r = await apiFetch(ruta, { method, headers: authHeaders(), ...(body instanceof FormData ? { body } : body ? { body: JSON.stringify(body) } : {}) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(b.errors?.[0]?.message || b.message || `Error ${r.status}`), { code: b.code });
  return b.data;
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Un año menos un día: del 01/01/2027 al 31/12/2027. */
const finDe = (inicio) => { const [a, m, d] = inicio.split('-').map(Number); return iso(new Date(a + 1, m - 1, d - 1)); };
/** «1 año», «11 meses», «6 meses y 15 días». La misma cuenta que services/firmas/combinar.js (duracion). */
function duracion(inicio, fin) {
  const a = new Date(`${inicio}T00:00:00Z`); const b = new Date(`${fin}T00:00:00Z`); if (!(a <= b)) return '';
  b.setUTCDate(b.getUTCDate() + 1);   // el último día cuenta entero
  const mas = (n) => { const f = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + n, 1)); f.setUTCDate(Math.min(a.getUTCDate(), new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate())); return f; };
  let meses = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth(); if (mas(meses) > b) meses -= 1;
  const partes = [[Math.floor(meses / 12), 'año', 'años'], [meses % 12, 'mes', 'meses'], [Math.round((b - mas(meses)) / 86400000), 'día', 'días']].filter(([n]) => n).map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0] || '';
}
const duracionDe = (g) => duracion(g['fecha inicio'], g['fecha fin']);
const hora = (epoch) => (epoch ? new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(epoch * 1000)) : '');
const ESTADOS = { BORRADOR: 'Borrador', ENVIADO: 'Pendiente de firma', FIRMADO: 'Firmado por todos', RECHAZADO: 'Rechazado', CADUCADO: 'Plazo terminado', ANULADO: 'Anulado', ARCHIVADO: 'En contratos' };
const ESTADOS_FIRMA = { PENDIENTE: 'Correo no enviado', ENVIADO: 'Enviado, sin abrir', ABIERTO: 'Abierto', FIRMADO: 'Firmado', RECHAZADO: 'No quiere firmar' };

/** La fecha de hoy: en letra («19 de diciembre de 2026») si el campo es de texto. */
const hoy = (tipo) => (tipo === 'fecha' ? iso(new Date()) : new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()));
/** Documento en blanco, con los valores que ya se conocen. */
const nuevo = (landing, plantilla, campos) => ({
  id: null, landing, titulo: '', tituloPropio: false, plantilla_id: plantilla || '', anexos: [], inventario: null, conInventario: false, propiedad_id: '', espacio_id: '', arrendador_id: '', modalidad_id: '', tipo_id: '', horas_plazo: 48, estado: 'BORRADOR', creado: false, firmantes: [], campos,
  datos: {
    general: Object.fromEntries(campos.contrato.map((c) => [c.clave, c.origen === 'hoy' ? hoy(c.tipo) : c.valor_defecto || ''])), arrendador: {},
    personas: [{ rol: 'INQUILINO', ...Object.fromEntries(campos.persona.filter((c) => c.valor_defecto).map((c) => [c.clave, c.valor_defecto])) }],
  },
});
/** Lo que la propiedad, el espacio y el titular rellenan en General (según el origen de cada campo). */
function deFicha(campos, { propiedad, espacio, titular }) {
  const v = {
    'propiedad.direccion': propiedad?.direccion, 'propiedad.ciudad': propiedad?.ciudad, 'propiedad.iban': propiedad?.iban, 'propiedad.habitaciones': propiedad?.espacios.length ? String(propiedad.espacios.length) : '',
    'espacio.numero': espacio?.numero || '', 'espacio.renta': espacio?.renta ? String(Number(espacio.renta)) : undefined, 'calculo.concepto': [propiedad?.codigo, espacio?.numero].filter(Boolean).join(' '),
  };
  const general = Object.fromEntries(campos.contrato.map((c) => [c.clave, c.origen === 'ultimo' ? propiedad?.ultimos[c.clave] : v[c.origen]]).filter(([, x]) => x !== undefined));
  const arrendador = titular === undefined ? undefined : Object.fromEntries(campos.arrendador.map((c) => [c.clave, (c.origen?.startsWith('titular.') && titular?.datos[c.origen.slice(8)]) || '']));
  return { general, arrendador };
}
/** [[Viejo]] → [[Nuevo]] en el texto abierto. La misma regla que services/firmas/campos.js (renombrarEn). */
function renombrarEn(html, campo, nuevo) {
  const k = clave(campo.nombre);
  return html.replace(/\[\[((?:[^\][<]|<[^>]*>)+)\]\]/g, (todo, n) => {
    const x = clave(n.replace(/<[^>]*>/g, '').replace(/&(amp|nbsp);/g, (_, e) => (e === 'amp' ? '&' : ' '))); const et = (n.match(/<[^>]*>/g) || []).join('');
    if (campo.grupo === 'ARRENDADOR') return x === `arrendador ${k}` ? `[[Arrendador ${nuevo}]]${et}` : todo;
    if (x === k) return `[[${nuevo}]]${et}`;
    const m = campo.grupo === 'FIRMA' && x.match(/^(.+) ([1-4])$/);
    return m && m[1] === k ? `[[${nuevo} ${m[2]}]]${et}` : todo;
  });
}
/** Plantillas de anexo que tocan: las generales y las de esa propiedad o ese espacio. */
const anexosDe = (plantillas, propiedadId, espacioId) => plantillas.filter((p) => p.tipo === 'ANEXO' && (!p.propiedad_id || (p.propiedad_id === Number(propiedadId) && (!p.espacio_id || p.espacio_id === Number(espacioId))))).map((p) => p.id);

/** Confirmar propiedad, espacio y si se crea el contrato. */
function VentanaContrato({ doc, catalogo, onHecho, onCerrar, t }) {
  const [f, setF] = useState({ propiedad_id: doc.propiedad_id, espacio_id: doc.espacio_id || '', modalidad_id: doc.modalidad_id || '', tipo_id: doc.tipo_id || '', crear_contrato: true });
  const [error, setError] = useState(''); const [ocupado, setOcupado] = useState(false);
  const p = catalogo.propiedades.find((x) => x.id === Number(f.propiedad_id));
  const enviar = async () => {
    setOcupado(true); setError('');
    try { onHecho(await api(`/firmas/${doc.id}/contrato`, { method: 'POST', body: { ...f, espacio_id: f.espacio_id || null, modalidad_id: f.modalidad_id || null, tipo_id: f.tipo_id || null } }), p); } catch (e) { setError(e.message); setOcupado(false); }
  };
  const sel = 'input-base px-3 py-2 text-sm';
  return (
    <VentanaEmergente titulo={t('enviar_contratos', 'Enviar a contratos')} onCerrar={ocupado ? () => {} : onCerrar}>
      <div className="space-y-4">
        <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>
        <p className="select-text text-sm font-bold">{t('contrato_ayuda', 'El PDF firmado se guarda en la propiedad y la landing queda libre. Está elegido lo que pusiste en el documento.')}</p>
        <div className="flex flex-wrap gap-3">
          <Campo etiqueta={t('propiedad', 'Propiedad')}><select className={sel} value={f.propiedad_id} onChange={(e) => setF({ ...f, propiedad_id: Number(e.target.value), espacio_id: '' })}>{catalogo.propiedades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></Campo>
          <Campo etiqueta={t('espacio', 'Espacio')}><select className={sel} value={f.espacio_id} onChange={(e) => setF({ ...f, espacio_id: e.target.value })}><option value="">{t('entera', 'Propiedad entera')}</option>{p?.espacios.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></Campo>
        </div>
        <Toggle checked={f.crear_contrato} onChange={(v) => setF({ ...f, crear_contrato: v })} label={t('crear_contrato', 'Crear el contrato y dar de alta a los inquilinos')} />
        {f.crear_contrato && (
          <div className="flex flex-wrap gap-3">
            <Campo etiqueta={t('modalidad', 'Modalidad')}><select className={sel} value={f.modalidad_id} onChange={(e) => setF({ ...f, modalidad_id: e.target.value })}><option value="">—</option>{catalogo.modalidades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></Campo>
            <Campo etiqueta={t('tipo', 'Tipo')}><select className={sel} value={f.tipo_id} onChange={(e) => setF({ ...f, tipo_id: e.target.value })}><option value="">—</option>{catalogo.tipos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></Campo>
          </div>
        )}
        <div className="flex justify-end gap-3"><Button variant="secondary" onClick={onCerrar} disabled={ocupado}>{t('cancelar', 'Cancelar')}</Button><Button onClick={enviar} disabled={ocupado || (f.crear_contrato && (!f.modalidad_id || !f.tipo_id))}>{ocupado ? t('guardando', 'Guardando…') : t('enviar_contratos', 'Enviar a contratos')}</Button></div>
      </div>
    </VentanaEmergente>
  );
}

/** Etiqueta y campo en la misma línea, con todos los campos alineados (petición del usuario). */
const EnLinea = ({ etiqueta, children }) => (
  <label className="grid grid-cols-[13rem_minmax(0,1fr)] items-center gap-2"><span className={`select-text whitespace-nowrap ${MICRO}`}>{etiqueta}</span><span className="min-w-0">{children}</span></label>
);

const REPARTO = 47;   // % del ancho para los campos
/** Barra entre los campos y el documento: se arrastra, o con el foco puesto se mueve con las flechas. Recuerda el ancho. */
function BarraReparto({ zona, valor, onValor, titulo }) {
  const [moviendo, setMoviendo] = useState(false);
  const poner = (v) => { const n = Math.round(Math.min(Math.max(v, 20), 80) * 10) / 10; onValor(n); try { localStorage.setItem('firmas-reparto', String(n)); } catch { /* sin almacén: solo en esta visita */ } };
  // Se parte del ancho real: en una pantalla estrecha el mínimo puede mandar sobre el guardado.
  const real = () => { const z = zona.current; return (z.firstElementChild.getBoundingClientRect().width / z.getBoundingClientRect().width) * 100; };
  return (
    <div role="separator" aria-orientation="vertical" aria-label={titulo} title={titulo} aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(valor)} tabIndex={0}
      className="group sticky top-20 hidden h-[calc(100dvh-7rem)] cursor-col-resize touch-none select-none items-center justify-center rounded-md xl:flex"
      onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId); setMoviendo(true); }}
      onPointerMove={(e) => { if (!moviendo) return; const r = zona.current.getBoundingClientRect(); poner(((e.clientX - r.left - 12) / r.width) * 100); }}
      onPointerUp={() => setMoviendo(false)} onPointerCancel={() => setMoviendo(false)} onDoubleClick={() => poner(REPARTO)}
      onKeyDown={(e) => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (d) { e.preventDefault(); poner(real() + d); } }}>
      <span className={`h-full rounded-full bg-on-background transition-all group-hover:w-2 ${moviendo ? 'w-2' : 'w-1'}`} />
    </div>
  );
}

export default function FirmasPage() {
  const { t } = useTmTr('Firmas');
  const [params, setParams] = useSearchParams();
  const [cat, setCat] = useState(null);
  const [doc, setDoc] = useState(null);
  const [previa, setPrevia] = useState({ html: '', faltan: [], desconocidos: [] });
  const [porPaginas, setPorPaginas] = useState(null);      // { id, guardado, hojas }: el documento con sus saltos de página y las firmas
  const [hoja, setHoja] = useState('documento');       // 'documento' | 'plantilla'
  const [editando, setEditando] = useState(null);      // plantilla abierta en la pestaña Plantilla
  const [resaltar, setResaltar] = useState(() => { try { return localStorage.getItem('firmas-resaltar') === '1'; } catch { return false; } });
  const zona = useRef(null); const [reparto, setReparto] = useState(() => { try { return Number(localStorage.getItem('firmas-reparto')) || REPARTO; } catch { return REPARTO; } });
  const editor = useRef(null);                         // EditorTexto de la plantilla abierta
  const [plantillaTocada, setPlantillaTocada] = useState(false);
  const [ventana, setVentana] = useState('');          // 'word' | 'email' | 'contrato' | 'campos'
  const [error, setError] = useState(''); const [ok, setOk] = useState(''); const [ocupado, setOcupado] = useState('');
  const [sucio, setSucio] = useState(false); const [enlace, setEnlace] = useState(null);
  const turno = useRef(0);

  const plantilla = cat?.plantillas.find((p) => p.id === Number(doc?.plantilla_id));
  const campos = doc?.campos || cat?.campos;
  const deDocumento = cat?.plantillas.filter((p) => p.tipo === 'DOCUMENTO') || [];
  const enBlanco = (c, landing = c.libres[0], pl = null) => nuevo(landing || null, pl || c.plantillas.find((p) => p.tipo === 'DOCUMENTO')?.id, c.campos);
  const bloqueado = Boolean(doc && doc.estado !== 'BORRADOR');
  const propiedad = cat?.propiedades.find((p) => p.id === Number(doc?.propiedad_id));

  const hacer = async (nombre, fn) => { setOcupado(nombre); setError(''); setOk(''); try { return await fn(); } catch (e) { setError(e.message); return null; } finally { setOcupado(''); } };
  const recargarLista = useCallback(async () => { const l = await api('/firmas'); setCat((c) => ({ ...c, ...l })); return l; }, []);
  const abrir = useCallback(async (id) => {
    const d = await api(`/firmas/${id}`);
    const dur = d.campos.contrato.find((c) => c.origen === 'calculo.duracion')?.clave; const general = { ...d.datos.general };
    if (dur && !general[dur]) general[dur] = duracionDe(general);      // documentos de antes de tener este campo
    setDoc({ ...d, conInventario: Boolean(d.inventario), tituloPropio: true, datos: { general, arrendador: d.datos.arrendador || {}, personas: d.datos.personas?.length ? d.datos.personas : [{ rol: 'INQUILINO' }] } });
    setSucio(false); setEditando(null); setPlantillaTocada(false); setHoja('documento');
  }, []);
  useEffect(() => {
    hacer('cargar', async () => {
      const c = await api('/firmas/inicio'); setCat(c);
      const id = Number(params.get('id'));
      if (id && c.documentos.some((d) => d.id === id)) await abrir(id); else setDoc(enBlanco(c));
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Cambia el documento y rellena solo lo que se deduce: nunca pisa lo escrito a mano. */
  const cambiar = useCallback((fn) => {
    setSucio(true); setOk('');
    setDoc((d) => {
      const n = typeof fn === 'function' ? fn(d) : { ...d, ...fn };
      const g = { ...n.datos.general }; const antes = d.datos.general;
      const con = (origen) => d.campos.contrato.find((c) => c.origen === origen)?.clave;
      const [fin, entrada, fianza] = [con('calculo.fin'), con('calculo.entrada'), con('calculo.fianza')];
      if (g['fecha inicio'] && g['fecha inicio'] !== antes['fecha inicio']) {
        if (fin && (!g[fin] || (antes['fecha inicio'] && g[fin] === finDe(antes['fecha inicio'])))) g[fin] = finDe(g['fecha inicio']);
        if (entrada && (!g[entrada] || g[entrada] === antes['fecha inicio'])) g[entrada] = g['fecha inicio'];
      }
      const dur = con('calculo.duracion');             // lo escrito a mano no se pisa
      if (dur && duracionDe(g) !== duracionDe(antes) && (!g[dur] || g[dur] === duracionDe(antes))) g[dur] = duracionDe(g);
      if (fianza && g.renta !== antes.renta && (!g[fianza] || g[fianza] === antes.renta)) g[fianza] = g.renta;
      const p = cat?.propiedades.find((x) => x.id === Number(n.propiedad_id)); const e = p?.espacios.find((x) => x.id === Number(n.espacio_id)); const q = n.datos.personas[0] || {};
      const titulo = n.tituloPropio ? n.titulo : ['Contrato', e?.codigo || p?.codigo, q.nombre, q.apellido1].filter(Boolean).join(' ').slice(0, 200);
      return { ...n, titulo, creado: false, datos: { ...n.datos, general: g } };
    });
  }, [cat]);
  const alDatos = useCallback((fn) => cambiar((d) => ({ ...d, datos: fn(d.datos) })), [cambiar]);

  const codigo = (lista, c) => lista.find((m) => m.codigo === c)?.id;
  const alPropiedad = (id) => cambiar((d) => {
    const p = cat.propiedades.find((x) => x.id === Number(id)); const a = p?.titulares.find((x) => x.id === Number(d.arrendador_id)) || p?.titulares[0] || null;
    const f = deFicha(d.campos, { propiedad: p, titular: a });
    return { ...d, propiedad_id: id, espacio_id: '', arrendador_id: a?.id || '', modalidad_id: codigo(cat.modalidades, 'VIVIENDA_HABITUAL') || '', tipo_id: codigo(cat.tipos, 'LAU_VIVIENDA') || '', anexos: anexosDe(cat.plantillas, id, ''),
      datos: { ...d.datos, arrendador: f.arrendador, general: { ...d.datos.general, ...f.general } } };
  });
  const alEspacio = (id) => cambiar((d) => {
    const e = propiedad?.espacios.find((x) => x.id === Number(id));
    return { ...d, espacio_id: id, modalidad_id: codigo(cat.modalidades, e ? 'HABITACION' : 'VIVIENDA_HABITUAL') || d.modalidad_id, tipo_id: codigo(cat.tipos, e ? 'HABITACION_CC' : 'LAU_VIVIENDA') || d.tipo_id, anexos: anexosDe(cat.plantillas, d.propiedad_id, id),
      datos: { ...d.datos, general: { ...d.datos.general, ...Object.fromEntries(Object.entries(deFicha(d.campos, { propiedad, espacio: e }).general).filter(([k]) => ['espacio.numero', 'espacio.renta', 'calculo.concepto'].includes(d.campos.contrato.find((c) => c.clave === k)?.origen))) } } };
  });
  // ── Inventario ──
  const [imagenes, setImagenes] = useState({});        // fotos ya traídas, por id
  const turnoInv = useRef(0);
  /** La ficha de la habitación elegida. Si existe, va en el documento; si no, queda preparada la lista de partida. */
  const traerInventario = (p, e, incluir = null) => {
    turnoInv.current += 1; const yo = turnoInv.current;
    if (!p) { setDoc((d) => ({ ...d, inventario: null, conInventario: false })); return; }
    hacer('inventario', async () => {
      const r = await api(`/firmas/inventario?propiedad=${p}${e ? `&espacio=${e}` : ''}`);
      if (yo === turnoInv.current) setDoc((d) => ({ ...d, inventario: r.inventario, conInventario: incluir ?? r.existe, creado: false }));
    });
  };
  const propiedadInv = Number(doc?.propiedad_id) || null; const idsFotos = doc?.conInventario ? (doc.inventario?.fotos || []).map((f) => f.id).filter((id) => !imagenes[id]).join() : '';
  useEffect(() => {
    if (!idsFotos || !propiedadInv) return;
    api(`/firmas/inventario/fotos?propiedad=${propiedadInv}&ids=${idsFotos}`).then((r) => setImagenes((x) => ({ ...x, ...r }))).catch((e) => setError(e.message));
  }, [idsFotos, propiedadInv]);
  const invDoc = doc?.conInventario ? doc.inventario : null;

  /** Sin propiedad elegida se ofrecen todos los propietarios; con ella, los suyos. */
  const titularesDe = (c, propiedadId) => { const p = c.propiedades.find((x) => x.id === Number(propiedadId)); return p ? p.titulares : [...new Map(c.propiedades.flatMap((x) => x.titulares).map((x) => [x.id, x])).values()]; };
  const titulares = cat ? titularesDe(cat, doc?.propiedad_id) : [];
  const alTitular = (id) => {
    const poner = (x) => cambiar((d) => (Number(d.arrendador_id) === Number(id) ? { ...d, datos: { ...d.datos, arrendador: deFicha(d.campos, { propiedad, titular: x }).arrendador } } : d));
    const y = titulares.find((x) => x.id === Number(id)) || null;
    cambiar((d) => ({ ...d, arrendador_id: id, datos: { ...d.datos, arrendador: deFicha(d.campos, { propiedad, titular: y }).arrendador } }));
    // La ficha, tal como está ahora (por si se ha corregido con esta pantalla abierta). La firma la trae el efecto de abajo.
    if (id) hacer('titular', async () => poner(await api(`/firmas/titulares/${id}`)));
  };

  // Firma guardada del propietario elegido: se ve debajo del desplegable y en el documento
  const [firmaTitular, setFirmaTitular] = useState(null); const [firmaPendiente, setFirmaPendiente] = useState(false); const arrendadorId = Number(doc?.arrendador_id) || null;
  useEffect(() => {
    let vale = true; let otra; setFirmaTitular(null); setFirmaPendiente(false);
    const traer = () => api(`/firmas/titulares/${arrendadorId}`).then((x) => {
      if (!vale) return;
      setFirmaTitular(x.firma); setFirmaPendiente(x.firma_pendiente);
      if (x.firma_pendiente) otra = setTimeout(traer, 20000);      // sin conexión con los archivos: se prueba sola
    }).catch((e) => { if (vale) setError(e.message); });
    if (arrendadorId) traer();
    return () => { vale = false; clearTimeout(otra); };
  }, [arrendadorId]);

  // Vista previa: se rehace al dejar de escribir
  const landingDoc = doc?.landing; const estadoDoc = doc?.estado; const firmadasDoc = (doc?.firmantes || []).map((f) => f.zonas_firmadas).join();
  const datos = doc?.datos; const plantillaId = doc?.plantilla_id; const docId = doc?.id; const anexos = (doc?.anexos || []).join(); const espacioId = Number(doc?.espacio_id) || null;
  useEffect(() => {
    if (!datos || !plantillaId || hoja !== 'documento') return undefined;
    const c = setTimeout(async () => {
      turno.current += 1; const yo = turno.current;
      const body = { id: docId || null, plantilla_id: Number(plantillaId), anexos: anexos ? anexos.split(',').map(Number) : [], datos, espacio_id: espacioId, inventario: invDoc };
      try { const r = await api('/firmas/previsualizar', { method: 'POST', body }); if (yo !== turno.current) return; setPrevia(r); } catch (e) { if (yo === turno.current) setError(e.message); return; }
      // Mientras se calculan las páginas se ven las de antes. Si no se puede, el texto seguido.
      try { const p = await api('/firmas/paginas', { method: 'POST', body }); if (yo === turno.current) setPorPaginas({ ...p, landing: landingDoc }); } catch { if (yo === turno.current) setPorPaginas(null); }
    }, 500);
    return () => clearTimeout(c);
  }, [landingDoc, estadoDoc, firmadasDoc, datos, plantillaId, docId, anexos, espacioId, invDoc, hoja, cat?.plantillas, doc?.campos]);

  // «Marcar campos» del editor: lo que vale cada campo con los datos de la izquierda
  const camposDoc = doc?.campos;
  const traerValores = useCallback((nombres) => api('/firmas/valores', { method: 'POST', body: { id: docId || null, datos, nombres } }).catch((e) => { setError(e.message); throw e; }),
    [datos, docId, camposDoc]); // eslint-disable-line react-hooks/exhaustive-deps -- camposDoc: al renombrar o cambiar un campo

  // Mientras esperan firmas, el estado se actualiza solo
  const pendiente = doc?.id && ['ENVIADO', 'CADUCADO', 'FIRMADO'].includes(doc.estado) ? doc.id : null;
  useEffect(() => {
    if (!pendiente) return undefined;
    const c = setInterval(() => { if (!document.hidden) api(`/firmas/${pendiente}`).then((d) => setDoc((x) => (x.id === d.id ? { ...x, estado: d.estado, firmantes: d.firmantes, pdf: d.pdf } : x))).catch(() => {}); }, 15000);
    return () => clearInterval(c);
  }, [pendiente]);

  const dejar = () => ((!sucio || bloqueado) && !plantillaTocada) || window.confirm(t('sin_guardar', 'Hay cambios sin guardar. ¿Seguir sin guardarlos?'));
  const alLanding = (n) => {
    const d = cat.documentos.find((x) => x.landing === Number(n));
    if (d) { if (d.id !== doc.id && dejar()) hacer('abrir', async () => { await abrir(d.id); setParams({ id: d.id }, { replace: true }); }); return; }
    if (doc.id && bloqueado) { if (dejar()) { setDoc(enBlanco(cat, Number(n))); setParams({}, { replace: true }); } } else cambiar({ landing: Number(n) });
  };
  const empezar = () => { if (!dejar()) return; setDoc(enBlanco(cat, cat.libres[0], bloqueado ? null : doc?.plantilla_id)); setSucio(false); setEditando(null); setPlantillaTocada(false); setHoja('documento'); setOk(''); setError(''); setParams({}, { replace: true }); };

  const guardar = async () => {
    if (!doc.landing) throw new Error(t('sin_landing', 'Las 12 landings están ocupadas. Envía a contratos o elimina algún documento.'));
    if (!doc.propiedad_id) throw new Error(t('sin_propiedad', 'Elige la propiedad (pestaña General).'));
    const body = { landing: Number(doc.landing), titulo: doc.titulo || 'Contrato', plantilla_id: doc.plantilla_id || null, anexos: doc.anexos, propiedad_id: Number(doc.propiedad_id), espacio_id: doc.espacio_id || null, arrendador_id: Number(doc.arrendador_id), modalidad_id: doc.modalidad_id || null, tipo_id: doc.tipo_id || null, horas_plazo: Number(doc.horas_plazo) || 48, datos: doc.datos, inventario: doc.conInventario ? doc.inventario : null };
    const d = doc.id ? await api(`/firmas/${doc.id}`, { method: 'PUT', body }) : await api('/firmas', { method: 'POST', body });
    setDoc((x) => ({ ...x, id: d.id, creado: d.creado, firmantes: d.firmantes, campos: d.campos })); setSucio(false); setParams({ id: d.id }, { replace: true });
    return d;
  };
  const crear = () => hacer('crear', async () => {
    const d = await guardar(); const r = await api(`/firmas/${d.id}/crear`, { method: 'POST' });
    setDoc((x) => ({ ...x, creado: r.creado, paginas: r.paginas, firmantes: r.firmantes })); await recargarLista();
    setOk(`${t('pdf_creado', 'Documento creado en la Landing')} ${r.landing}: ${r.paginas} ${t('paginas', 'páginas')}. ${t('pdf_creado_2', 'Revísalo con «Ver PDF» y pulsa «Enviar link».')}`);
  });
  /** La página del firmante en una ventana del tamaño de un móvil, de prueba: no guarda ni avisa (FirmarPage, `?prueba=`). */
  const verComoFirmante = (id) => { if (!window.open(`/firmar?prueba=${id}`, 'ver-como-firmante', 'popup,width=430,height=860')) setError(t('ventana_bloqueada', 'El navegador ha bloqueado la ventana. Permite las ventanas emergentes de esta web y vuelve a pulsar.')); };
  const verPdf = (id) => {
    const w = window.open('', '_blank');             // antes de esperar: si no, el navegador lo bloquea
    hacer('pdf', async () => {
      const r = await apiFetch(`/firmas/${id}/pdf`, { headers: authHeaders() });
      if (!r.ok) { w?.close(); throw new Error((await r.json().catch(() => ({}))).message || `Error ${r.status}`); }
      const url = URL.createObjectURL(await r.blob());
      if (w) w.location = url; else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    });
  };
  const tras = async (d, texto) => { setDoc((x) => ({ ...x, estado: d.estado, firmantes: d.firmantes, creado: d.creado })); await recargarLista(); if (d.fallidos?.length) setError(`${t('no_enviado', 'No se ha podido enviar el correo a')}: ${d.fallidos.join(', ')}. ${t('reintenta', 'Pulsa «Reenviar» para volver a probar.')}`); else setOk(texto); };
  const reenviar = (f, email) => hacer('reenviar', async () => tras(await api(`/firmas/${doc.id}/firmantes/${f.id}/reenviar`, { method: 'POST', body: email ? { email } : {} }), `${t('reenviado', 'Enlace nuevo enviado a')} ${email || f.email}.`));
  const corregir = (f) => { const e = window.prompt(`${t('email_correcto', 'Email correcto de')} ${f.nombre}. ${t('email_correcto_2', 'El enlace anterior dejará de funcionar.')}`, f.email); if (e && e.trim() && e.trim().toLowerCase() !== f.email) reenviar(f, e.trim()); };
  const anular = () => { if (window.confirm(t('anular_seguro', '¿Anular el envío? Los enlaces dejan de funcionar, se borran las firmas hechas y podrás corregir el documento.'))) hacer('anular', async () => tras(await api(`/firmas/${doc.id}/anular`, { method: 'POST' }), t('anulado', 'Envío anulado. Ya puedes corregirlo.'))); };
  const eliminar = (d) => { if (window.confirm(`${t('eliminar_seguro', '¿Eliminar los datos de')} «${d.titulo}»? ${t('eliminar_seguro_2', 'No se pueden recuperar. El contrato que ya esté en la propiedad no se toca.')}`)) hacer('eliminar', async () => { await api(`/firmas/${d.id}`, { method: 'DELETE' }); const l = await recargarLista(); if (doc.id === d.id) { setDoc(enBlanco({ ...cat, ...l })); setSucio(false); setParams({}, { replace: true }); } setOk(t('eliminado', 'Datos eliminados.')); }); };
  const eliminarTodo = () => { if (window.confirm(t('eliminar_todo_seguro', '¿Eliminar TODOS los datos de la tabla auxiliar? Se borran los borradores y los que ya están en contratos. No se pueden recuperar. Los que esperan firma se conservan.'))) hacer('eliminar', async () => { const r = await api('/firmas/datos', { method: 'DELETE' }); const l = await recargarLista(); if (!l.documentos.some((x) => x.id === doc.id)) { setDoc(enBlanco({ ...cat, ...l })); setSucio(false); setParams({}, { replace: true }); } setOk(`${r.eliminados} ${t('eliminados', 'eliminados')}. ${r.conservados ? `${r.conservados} ${t('conservados', 'conservados porque están en curso.')}` : ''}`); }); };
  // ── Pestañas Documento / Plantilla ──
  const aPlantilla = (id = doc.plantilla_id) => hacer('plantilla', async () => { setEditando(await api(`/firmas/plantillas/${id}`)); setPlantillaTocada(false); setHoja('plantilla'); });
  const aDocumento = () => { if (plantillaTocada && !window.confirm(t('salir_sin_guardar', 'La plantilla tiene cambios sin guardar. ¿Salir sin guardarlos?'))) return; setEditando(null); setPlantillaTocada(false); setHoja('documento'); };
  const otraPlantilla = (id) => { if (plantillaTocada && !window.confirm(t('salir_sin_guardar', 'La plantilla tiene cambios sin guardar. ¿Salir sin guardarlos?'))) return; aPlantilla(Number(id)); };
  const recargarCatalogo = async () => { const c = await api('/firmas/inicio'); setCat(c); return c; };
  const quitarPlantilla = () => { if (window.confirm(`${t('quitar_plantilla', '¿Quitar la plantilla')} «${editando.nombre}»?`)) hacer('plantilla', async () => {
    await api(`/firmas/plantillas/${editando.id}`, { method: 'DELETE' }); const c = await recargarCatalogo(); const id = editando.id;
    setEditando(null); setPlantillaTocada(false); setHoja('documento'); if (!bloqueado) cambiar((d) => ({ ...d, anexos: d.anexos.filter((x) => x !== id), plantilla_id: d.plantilla_id === id ? c.plantillas.find((p) => p.tipo === 'DOCUMENTO')?.id || '' : d.plantilla_id }));
  }); };
  // ── Campos ──
  const recargarCampos = async (id = doc.id) => { const c = await api('/firmas/campos'); setCat((x) => ({ ...x, campos: c })); const d = id ? (await api(`/firmas/${id}`)).campos : c; setDoc((x) => ({ ...x, campos: d })); };
  /** Renombrar: el servidor corrige las plantillas guardadas; aquí, la que está abierta con lo que aún no se ha guardado. */
  const renombrarCampo = async (c, nombre) => {
    const r = await api(`/firmas/campos/${c.id}`, { method: 'PUT', body: { nombre } });
    editor.current?.cambiarTodo((h) => renombrarEn(h, c, r.nombre)); await recargarCampos();
    return `${t('renombrado', 'Campo renombrado.')} ${r.plantillas ? `${t('plantillas_corregidas', 'Plantillas corregidas')}: ${r.plantillas}.` : ''}`;
  };
  const renombrarAqui = (c, nombre) => hacer('campo', async () => { const m = await renombrarCampo(c, nombre); setOk(m); return true; });
  const moverCampo = (c, sentido) => hacer('campo', async () => { await api(`/firmas/campos/${c.id}/mover`, { method: 'POST', body: { sentido, documento: doc.id || null } }); await recargarCampos(); });
  /** Arrastrar o insertar solo se puede en la plantilla: si está a la vista el documento relleno, se abre a la misma altura. */
  const irPlantilla = async () => {
    const v = document.getElementById('vista-firma'); const parte = v ? v.scrollTop / Math.max(1, v.scrollHeight - v.clientHeight) : 0;
    await aPlantilla(); setTimeout(() => editor.current?.aLaAltura(parte), 0);
  };
  const insertarCampo = (x) => {
    if (hoja !== 'plantilla') { irPlantilla().then(() => setOk(t('pon_cursor', 'Pon el cursor en el texto donde quieras el campo y vuelve a pulsar, o arrástralo hasta ahí.'))); return; }
    if (!editor.current?.insertar(x)) setOk(t('pon_cursor', 'Pon el cursor en el texto donde quieras el campo y vuelve a pulsar, o arrástralo hasta ahí.')); else setOk('');
  };
  const anadirCampo = async ({ siempre, ...c }) => {
    const id = siempre ? null : doc.id || (await guardar()).id;      // uno propio necesita que el documento exista
    const r = await api('/firmas/campos', { method: 'POST', body: { ...c, solicitud_id: id, documento: id || doc.id || null } });
    await recargarCampos(id); setOk(`${t('campo_anadido', 'Campo añadido')}: ${r.nombre}. ${t('campo_anadido_2', 'Arrástralo al texto de la pestaña Plantilla donde quieras que salga.')}`);
  };
  const quitarCampo = (c) => {
    const texto = c.solicitud_id ? t('quitar_propio', 'Solo está en este contrato.') : t('quitar_siempre', 'Está en la lista de siempre: se quita para todos los contratos nuevos.');
    if (window.confirm(`${t('quitar_campo_seguro', '¿Quitar el campo')} «${c.nombre}»? ${texto}`)) hacer('campo', async () => { const r = await api(`/firmas/campos/${c.id}`, { method: 'DELETE' }); await recargarCampos(); setOk(avisoQuitar(r, t)); });
  };

  const nombreArrendador = doc?.datos.arrendador['nombre completo'] || '';
  const marcado = useMemo(() => {
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const suya = firmaTitular ? `<img src="${esc(firmaTitular)}" alt="${esc(`${t('firma_de', 'Firma de')} ${nombreArrendador}`)}" style="width:5cm;max-height:2.5cm;object-fit:contain">` : '';
    const conFotos = (h) => h.replace(/<img src="foto:(\d+)"/g, (_, id) => `<img src="${imagenes[id] || ''}"`);
    if (porPaginas?.hojas.length && porPaginas.landing === doc?.landing) {
      const puesta = (h) => conFotos(h).replace(/<img src="firma:arrendador" alt="">/g, () => (firmaTitular ? `<img src="${esc(firmaTitular)}" alt="${esc(`${t('firma_de', 'Firma de')} ${nombreArrendador}`)}">` : ''));
      return porPaginas.hojas.map((h, i, l) => `<section class="pagina"><p class="num-pagina">${esc(`${t('pagina', 'Página')} ${i + 1} ${t('de', 'de')} ${l.length}`)}</p><div class="lateral">${puesta(h.lado)}</div><div>${puesta(h.texto)}</div></section>`).join('');
    }
    return conFotos(previa.html).replace(/<div class="firmas"><\/div>/g, () => `<div class="firmas">${suya ? `<p>${suya}<br>${esc(nombreArrendador)}</p>` : ''}${t('aqui_firmas', 'Aquí irá el cuadro con las firmas de todos')}</div>`)
      .replace(/<span class="zona" data-firma="([^"]+)" data-marca="[^"]+"><\/span>/g, (_, k) => `<span class="zona">${k === 'arrendador' ? suya || t('firma_arrendador', 'Arrendador (firma guardada)') : `${t('firma', 'Firma')} ${k}`}</span>`);
  }, [previa.html, porPaginas, doc?.landing, firmaTitular, nombreArrendador, imagenes, t]);

  if (!cat || !doc) return <div className="space-y-4"><AvisoError>{error}</AvisoError>{!error && <p className="py-12 text-center text-sm font-bold">{t('cargando', 'Cargando…')}</p>}</div>;

  const sel = 'input-base w-full px-2 py-1.5 text-sm';
  const estadoDe = (n) => { const d = cat.documentos.find((x) => x.landing === n); return d ? `${d.titulo} · ${t(`estado_${d.estado}`, ESTADOS[d.estado])}` : cat.libres.includes(n) ? t('libre', 'Libre') : t('ocupada', 'Ocupada'); };
  const general = (
    <div className="space-y-2">
      <EnLinea etiqueta={t('titulo_doc', 'Título del documento')}><input className={sel} disabled={bloqueado} maxLength={200} value={doc.titulo} onChange={(e) => cambiar({ titulo: e.target.value, tituloPropio: Boolean(e.target.value) })} /></EnLinea>
      <EnLinea etiqueta={t('propiedad', 'Propiedad')}><select className={sel} disabled={bloqueado} value={doc.propiedad_id || ''} onChange={(e) => { alPropiedad(e.target.value); traerInventario(e.target.value, ''); }}><option value="">{t('elige', 'Elige…')}</option>{cat.propiedades.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></EnLinea>
      <EnLinea etiqueta={t('espacio', 'Espacio')}><select className={sel} disabled={bloqueado || !propiedad} value={doc.espacio_id || ''} onChange={(e) => { alEspacio(e.target.value); traerInventario(doc.propiedad_id, e.target.value); }}><option value="">{t('entera', 'Propiedad entera')}</option>{propiedad?.espacios.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></EnLinea>
      <div className="space-y-2">
        <EnLinea etiqueta={t('arrendador_firma', 'Arrendador que firma')}><select className={sel} disabled={bloqueado} value={doc.arrendador_id || ''} onChange={(e) => alTitular(e.target.value)}>{!doc.arrendador_id && <option value="">{t('elige', 'Elige…')}</option>}{titulares.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.firma ? '' : ` (${t('sin_firma', 'sin firma guardada')})`}</option>)}</select></EnLinea>
        {firmaPendiente && <AvisoAtencion><span className="select-text">{t('firma_sin_conexion', 'Los datos están puestos, pero la firma no se puede traer ahora: no hay conexión con el servidor de archivos. Se vuelve a probar sola.')}</span></AvisoAtencion>}
        {firmaTitular && <img src={firmaTitular} alt={`${t('firma_de', 'Firma de')} ${datos.arrendador['nombre completo'] || ''}`} className="ml-[13.5rem] h-20 w-48 rounded-xl border border-border object-contain p-1" style={{ background: '#fff' }} />}
      </div>
      <div role="group" aria-labelledby="firmas-anexos" className="grid grid-cols-[13rem_minmax(0,1fr)] gap-2">
        <span id="firmas-anexos" className={`select-text pt-1 ${MICRO}`}>{t('anexos', 'Anexos')}</span>
        <div className="space-y-1">
        {cat.plantillas.filter((p) => p.tipo === 'ANEXO' && (!p.propiedad_id || p.propiedad_id === Number(doc.propiedad_id))).map((p) => (
          <Toggle key={p.id} checked={doc.anexos.includes(p.id)} disabled={bloqueado} label={[p.nombre, p.donde.split(' / ')[1]].filter(Boolean).join(' · ')} onChange={(v) => cambiar((d) => ({ ...d, anexos: v ? [...d.anexos, p.id] : d.anexos.filter((x) => x !== p.id) }))} />
        ))}
        {!cat.plantillas.some((p) => p.tipo === 'ANEXO') && <p className="select-text text-sm font-bold">{t('sin_anexos', 'Todavía no hay anexos. Tráelos con «Traer un Word» y elige «Anexo».')}</p>}
      </div></div>
      <EnLinea etiqueta={t('plazo_dias', 'Plazo para firmar (días)')}><input type="number" min="1" max="30" step="1" className="input-base px-2 py-1.5 text-sm" style={{ width: 'calc(3ch + 2.8rem)' }} disabled={bloqueado} value={doc.horas_plazo === '' ? '' : Math.round((doc.horas_plazo / 24) * 10) / 10} onChange={(e) => cambiar({ horas_plazo: e.target.value === '' ? '' : Math.round(Number(e.target.value) * 24) })} /></EnLinea>
    </div>
  );
  const ETAPA = { BORRADOR: null, ENVIADO: t('etapa_enviado', 'Esperando las firmas. El estado se actualiza solo.'), CADUCADO: t('etapa_caducado', 'A alguien se le ha terminado el plazo. Reenvíale el enlace.'), RECHAZADO: t('etapa_rechazado', 'Alguien no quiere firmar. Anula el envío para corregirlo.'), FIRMADO: t('etapa_firmado', 'Han firmado todos. Ya puedes enviarlo a contratos.'), ARCHIVADO: t('etapa_archivado', 'Ya está en contratos.') };

  return (
    <div className="mx-auto max-w-[110rem] space-y-5">
      <style>{ESTILO_PAPEL}</style>
      <CabeceraPagina icono={<PenLine size={24} />} titulo={t('titulo', 'Firmas')} subtitulo={t('subtitulo', 'Prepara un contrato, envíalo y que lo firmen en el móvil')} anadir={{ texto: t('nuevo', 'Nuevo documento'), onClick: empezar }}>
        <Button variant="danger" leftIcon={<Trash2 size={18} />} onClick={eliminarTodo} disabled={Boolean(ocupado)}>{t('eliminar_datos', 'Eliminar datos')}</Button>
      </CabeceraPagina>

      <Panel className="space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Campo etiqueta="Landing"><select className="input-base px-3 py-2 text-sm" value={doc.landing || ''} onChange={(e) => alLanding(e.target.value)}>{!doc.landing && <option value="">—</option>}{Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n} disabled={!cat.libres.includes(n) && !cat.documentos.some((d) => d.landing === n)}>Landing {n} · {doc.landing === n && !doc.id ? t('este', 'Este documento') : estadoDe(n)}</option>)}</select></Campo>
          <Campo etiqueta={t('plantilla', 'Plantilla')} ancho="min-w-72 flex-1"><select className="input-base w-full px-3 py-2 text-sm" disabled={bloqueado || hoja === 'plantilla'} value={doc.plantilla_id || ''} onChange={(e) => cambiar({ plantilla_id: Number(e.target.value) })}>{deDocumento.map((p) => <option key={p.id} value={p.id}>{p.donde} / {p.nombre}</option>)}</select></Campo>
          <Button variant="secondary" leftIcon={<FileInput size={18} />} onClick={() => setVentana('word')}>{t('traer_word', 'Traer un Word')}</Button>
          <Button variant="secondary" leftIcon={<ListChecks size={18} />} onClick={() => setVentana('campos')}>{t('lista_campos', 'Lista de campos')}</Button>
        </div>
        <div className="flex flex-wrap gap-3">
          {doc.estado === 'BORRADOR' && <>
            <Button variant="secondary" leftIcon={<Save size={18} />} disabled={Boolean(ocupado)} onClick={() => hacer('guardar', async () => { await guardar(); await recargarLista(); setOk(t('guardado', 'Guardado.')); })}>{t('guardar', 'Guardar')}</Button>
            <Button variant={doc.creado ? 'secondary' : 'primary'} leftIcon={<FileText size={18} />} disabled={Boolean(ocupado) || hoja === 'plantilla'} onClick={crear}>{ocupado === 'crear' ? t('creando', 'Creando…') : t('crear_pdf', 'Crear PDF')}</Button>
          </>}
          {(doc.creado || doc.pdf) && <Button variant="secondary" leftIcon={<Eye size={18} />} disabled={Boolean(ocupado)} onClick={() => verPdf(doc.id)}>{t('ver_pdf', 'Ver PDF')}</Button>}
          {doc.creado && <Button variant="secondary" leftIcon={<Smartphone size={18} />} disabled={Boolean(ocupado)} onClick={() => verComoFirmante(doc.id)}>{t('ver_firmante', 'Ver como el firmante')}</Button>}
          {doc.estado === 'BORRADOR' && doc.creado && <Button leftIcon={<Send size={18} />} disabled={Boolean(ocupado)} onClick={() => setVentana('email')}>{t('enviar_link', 'Enviar link')}</Button>}
          {['ENVIADO', 'CADUCADO', 'RECHAZADO'].includes(doc.estado) && <Button variant="danger" leftIcon={<Ban size={18} />} disabled={Boolean(ocupado)} onClick={anular}>{t('anular', 'Anular envío')}</Button>}
          {doc.estado === 'FIRMADO' && <Button leftIcon={<FileCheck size={18} />} disabled={Boolean(ocupado) || !doc.pdf} onClick={() => setVentana('contrato')}>{doc.pdf ? t('enviar_contratos', 'Enviar a contratos') : t('preparando_pdf', 'Preparando el PDF firmado…')}</Button>}
        </div>
        <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>
        <AvisoOk>{ok ? <span className="select-text">{ok}</span> : null}</AvisoOk>
        {ETAPA[doc.estado] && <AvisoAtencion><span className="select-text">{ETAPA[doc.estado]}</span></AvisoAtencion>}
        {doc.estado !== 'BORRADOR' && doc.firmantes.length > 0 && (
          <TablaTema columnas={[{ texto: t('acciones', 'Acciones') }, { texto: t('firmante', 'Firmante') }, { texto: 'Email' }, { texto: t('estado', 'Estado') }, { texto: t('firmas', 'Firmas') }, { texto: t('hasta', 'Puede firmar hasta') }]}>
            {doc.firmantes.map((f, i) => (
              <tr key={f.id} className={claseFila(i)}>
                <td className={`${TD} whitespace-nowrap`}>{['ENVIADO', 'CADUCADO'].includes(doc.estado) && f.estado !== 'FIRMADO' && <span className="flex gap-2">
                  <BotonFila icono={<RefreshCw size={14} />} texto={t('reenviar', 'Reenviar')} titulo={f.caducado || f.estado === 'PENDIENTE' ? t('reenviar_ayuda', 'Enviar un enlace nuevo') : t('reenviar_no', 'Solo cuando termine su plazo')} disabled={Boolean(ocupado) || (!f.caducado && f.estado !== 'PENDIENTE')} onClick={() => reenviar(f)} />
                  <BotonFila icono={<Link2 size={14} />} texto={t('enlace', 'Enlace')} titulo={t('enlace_titulo', 'Ver y copiar su enlace para firmar')} disabled={Boolean(ocupado) || f.caducado} onClick={() => hacer('enlace', async () => setEnlace(await api(`/firmas/${doc.id}/firmantes/${f.id}/enlace`, { method: 'POST' })))} />
                  {!f.zonas_firmadas && <BotonFila icono={<Pencil size={14} />} texto={t('corregir_email', 'Corregir email')} disabled={Boolean(ocupado)} onClick={() => corregir(f)} />}
                </span>}</td>
                <td className={`${TD} select-text font-bold`}>{f.nombre}{f.rol === 'AVALISTA' ? ` (${t('avalista', 'Avalista')})` : ''}</td><td className={`${TD} select-text`}>{f.email}</td>
                <td className={`${TD} select-text`}>{f.caducado ? t('caducado', 'Plazo terminado') : f.estado === 'ABIERTO' && f.zonas > 0 && f.zonas_firmadas === f.zonas ? t('falta_enviar', 'Ha firmado todo, le falta pulsar «Enviar documento»') : t(`firma_${f.estado}`, ESTADOS_FIRMA[f.estado])}{f.firmado ? ` · ${hora(f.firmado)}` : ''}{f.motivo_rechazo ? `: ${f.motivo_rechazo}` : ''}</td>
                <td className={`${TD} select-text font-mono`}>{f.zonas_firmadas} / {f.zonas}</td><td className={`${TD} select-text font-mono`}>{hora(f.caduca)}</td>
              </tr>
            ))}
          </TablaTema>
        )}
      </Panel>

      <div ref={zona} className="grid items-start gap-y-5 xl:grid-cols-[var(--izquierda)_1.5rem_minmax(0,1fr)]" style={{ '--izquierda': `clamp(24rem, ${reparto}%, calc(100% - 25.5rem))` }}>
        <PestanasDatos campos={campos} datos={doc.datos} onDatos={alDatos} bloqueado={bloqueado} cabeceraGeneral={general}
          inventario={<PestanaInventario valor={doc.inventario} incluido={doc.conInventario} donde={[propiedad?.nombre, propiedad?.espacios.find((e) => e.id === Number(doc.espacio_id))?.nombre || t('entera', 'Propiedad entera')].filter(Boolean).join(' · ')} propiedadId={propiedadInv} imagenes={imagenes}
            onImagenes={(x) => setImagenes((y) => ({ ...y, ...x }))} bloqueado={bloqueado} api={api} onCambio={(fn) => cambiar((d) => ({ ...d, inventario: fn(d.inventario) }))}
            onIncluir={(v) => { cambiar({ conInventario: v }); if (v && !doc.inventario) traerInventario(doc.propiedad_id, doc.espacio_id, true); }} />} onAnadirCampo={anadirCampo} onQuitarCampo={quitarCampo}
          onRenombrarCampo={renombrarAqui} onMoverCampo={moverCampo} onInsertar={insertarCampo} onArrastrar={() => { if (hoja !== 'plantilla') irPlantilla(); }} />
        <BarraReparto zona={zona} valor={reparto} onValor={setReparto} titulo={t('mover_barra', 'Arrastra para cambiar el ancho. Doble clic: como al principio')} />
        <div className="min-w-0">
          <div role="tablist" aria-label={t('hojas', 'Documento y plantilla')} className="tab-bar">
            <button type="button" role="tab" aria-selected={hoja === 'documento'} className={`tab-base ${hoja === 'documento' ? 'tab-active' : ''}`} onClick={aDocumento}><FileText size={18} />{t('hoja_documento', 'Documento')}</button>
            <button type="button" role="tab" aria-selected={hoja === 'plantilla'} className={`tab-base ${hoja === 'plantilla' ? 'tab-active' : ''}`} disabled={!plantilla && !editando} onClick={() => hoja !== 'plantilla' && aPlantilla()}><Pencil size={18} />{t('hoja_plantilla', 'Plantilla')}</button>
            <span className="ml-auto self-center pr-2"><Toggle checked={resaltar} disabled={hoja === 'documento' && Boolean(porPaginas?.guardado) && porPaginas.landing === doc.landing} label={t('resaltar', 'Resaltar campos')} onChange={(v) => { setResaltar(v); try { localStorage.setItem('firmas-resaltar', v ? '1' : '0'); } catch { /* sin almacén: solo en esta visita */ } }} /></span>
          </div>
        {hoja === 'plantilla' && editando ? (
          <Panel className="space-y-3 rounded-t-none p-3">
            <div className="flex flex-wrap items-end gap-3">
              <Campo etiqueta={t('plantilla_abierta', 'Plantilla abierta')} ancho="min-w-72 flex-1"><select className="input-base w-full px-3 py-2 text-sm" value={editando.id || ''} onChange={(e) => otraPlantilla(e.target.value)}>{!editando.id && <option value="">{t('sin_guardar_aun', 'Nueva, sin guardar')}</option>}{cat.plantillas.map((p) => <option key={p.id} value={p.id}>{p.tipo === 'ANEXO' ? `${t('anexo', 'Anexo')} · ` : ''}{p.donde} / {p.nombre}</option>)}</select></Campo>
              {editando.id && <Button variant="danger" leftIcon={<Trash2 size={18} />} disabled={Boolean(ocupado)} onClick={quitarPlantilla}>{t('quitar_plantilla_b', 'Quitar plantilla')}</Button>}
            </div>
            <EditorPlantilla refEditor={editor} traerValores={traerValores} resaltar={resaltar} key={editando.llave || editando.id} plantilla={editando} campos={campos} propiedades={cat.propiedades} personas={doc.datos.personas} api={api} onTocada={setPlantillaTocada} onCampos={() => setVentana('campos')}
              onGuardada={async (r) => { const era = editando.id; await recargarCatalogo(); if (r.id !== era) setEditando(r); if (!bloqueado) cambiar((d) => (r.tipo === 'DOCUMENTO' ? { ...d, plantilla_id: r.id } : { ...d, anexos: d.anexos.includes(r.id) ? d.anexos : [...d.anexos, r.id] })); setOk(t('plantilla_guardada', 'Plantilla guardada.')); }} />
          </Panel>
        ) : (
          <Panel className="overflow-hidden rounded-t-none">
            <CabeceraPanel icono={<Eye size={20} />} titulo={t('vista_combinada', 'Lo que se va a firmar')} contador={previa.faltan.length ? `${t('faltan', 'Faltan')} ${previa.faltan.length} ${t('datos_m', 'datos')}` : t('completo', 'Completo')} />
            {previa.desconocidos.length > 0 && <div className="p-4"><AvisoError><span className="select-text">{t('desconocidos', 'Campos que no están en el fichero de campos')}: {previa.desconocidos.join(', ')}</span></AvisoError></div>}
            {previa.faltan.length > 0 && previa.faltan.length <= 12 && <p className="select-text px-5 pt-3 text-sm font-bold text-on-surface2">{previa.faltan.join(' · ')}</p>}
            <div id="vista-firma" className="custom-scrollbar max-h-[85vh] overflow-y-auto p-4">
              {/* HTML hecho y limpiado por el servidor (services/firmas/html.js) */}
              <div className={`papel-firma ${resaltar ? 'resaltar' : ''} mx-auto max-w-[20cm] select-text px-6 py-4 shadow-lg`} dangerouslySetInnerHTML={{ __html: marcado }} />
            </div>
          </Panel>
        )}
        </div>
      </div>

      <Panel className="overflow-hidden">
        <CabeceraPanel icono={<PenLine size={20} />} titulo={t('documentos', 'Documentos')} contador={`${cat.documentos.length}`} />
        <div className="p-3">
          <TablaTema columnas={[{ texto: t('acciones', 'Acciones') }, { texto: 'Landing' }, { texto: t('titulo_corto', 'Título') }, { texto: t('propiedad', 'Propiedad') }, { texto: t('estado', 'Estado') }, { texto: t('firmas', 'Firmas') }, { texto: t('contrato', 'Contrato') }]}>
            {cat.documentos.length === 0 && <FilaVacia columnas={7}>{t('vacio', 'Todavía no hay documentos.')}</FilaVacia>}
            {cat.documentos.map((d, i) => (
              <tr key={d.id} className={claseFila(i, { seleccionada: d.id === doc.id })}>
                <td className={`${TD} whitespace-nowrap`}><span className="flex gap-2">
                  <BotonFila icono={<Pencil size={14} />} texto={t('abrir', 'Abrir')} onClick={() => { if (dejar()) hacer('abrir', async () => { await abrir(d.id); setParams({ id: d.id }, { replace: true }); window.scrollTo?.(0, 0); }); }} />
                  {(d.pdf || d.creado) && <BotonFila icono={<Eye size={14} />} texto="PDF" onClick={() => verPdf(d.id)} />}
                  {['BORRADOR', 'ARCHIVADO'].includes(d.estado) && <BotonFila icono={<Trash2 size={14} />} titulo={`${t('eliminar', 'Eliminar')} ${d.titulo}`} onClick={() => eliminar(d)} />}
                </span></td>
                <td className={`${TD} font-mono`}>{d.landing}</td><td className={`${TD} select-text font-bold`}>{d.titulo}</td><td className={`${TD} select-text`}>{[d.propiedad, d.espacio].filter(Boolean).join(' · ')}</td>
                <td className={`${TD} select-text`}>{t(`estado_${d.estado}`, ESTADOS[d.estado])}</td><td className={`${TD} select-text`}>{d.firmantes.map((f) => `${f.nombre}: ${f.caducado ? t('caducado', 'Plazo terminado') : t(`firma_${f.estado}`, ESTADOS_FIRMA[f.estado])}`).join(' · ')}</td><td className={`${TD} select-text font-mono`}>{d.contrato}</td>
              </tr>
            ))}
          </TablaTema>
        </div>
      </Panel>

      {enlace && <VentanaEnlace enlace={enlace} hasta={hora(enlace.caduca)} onCerrar={() => setEnlace(null)} />}
      {ventana === 'word' && <TraerWord api={api} onCerrar={() => setVentana('')} onTraido={(r) => { setVentana(''); setEditando({ ...r, llave: `nueva-${Date.now()}` }); setPlantillaTocada(true); setHoja('plantilla'); }} />}
      {ventana === 'campos' && <VentanaCampos campos={cat.campos} api={api} onCerrar={() => setVentana('')} onCambio={() => recargarCampos()} onRenombrar={renombrarCampo} />}
      {ventana === 'email' && <VentanaEmail documento={doc} emails={cat.emails} api={api} onCerrar={() => setVentana('')} onEmails={(l) => setCat((c) => ({ ...c, emails: l }))} onEnviado={(d) => { setVentana(''); tras(d, t('enviado', 'Enviado. Cada firmante tiene su enlace en el correo.')); }} />}
      {ventana === 'contrato' && <VentanaContrato doc={doc} catalogo={cat} t={t} onCerrar={() => setVentana('')} onHecho={async (r, p) => { setVentana(''); const l = await recargarLista(); setDoc(enBlanco({ ...cat, ...l })); setSucio(false); setParams({}, { replace: true }); setOk(r.contrato ? `${t('contrato_creado', 'Contrato creado')}: ${r.contrato.codigo}, ${p.nombre}. ${t('landing_libre', 'La landing queda libre.')}` : `${t('doc_guardado', 'PDF guardado en')} ${p.nombre}. ${t('landing_libre', 'La landing queda libre.')}`); }} />}
    </div>
  );
}
