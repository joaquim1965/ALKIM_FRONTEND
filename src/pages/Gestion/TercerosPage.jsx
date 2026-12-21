/**
 * TercerosPage — Gestión → Terceros (inquilinos, proveedores, todos).
 *
 * Plan core inmobiliaria, fase 0b (30/09/2026). Un tercero es UNA persona o
 * empresa, única por documento, con una ficha por papel. Si se da de alta un
 * documento que ya existe, el servidor añade la ficha nueva al tercero que ya
 * hay en lugar de duplicarlo.
 *
 *   /terceros?papel=inquilino|proveedor|todos&bajas=0|1
 *   /terceros/:id  ·  /terceros/:id/(inquilino|proveedor)  ·  /terceros/:id/reactivar
 *
 * Textos en s_dictionary, contexto «Terceros» (ES, EN, CA, FR):
 * DATABASE/MIGRATIONS/2026.10.02b - textos terceros.sql
 *
 * Grupo (30/10/2026): cada tercero tiene UN grupo (m_party_group: Inquilino,
 * Reformas, Proveedores…). La columna «Grupo» sustituye a «Papeles». Solo los
 * administradores (roles 2, 3, 4) añaden, cambian o quitan grupos (botón «Grupos»).
 * BACKEND/migrations/2026.10.30c - grupos de terceros.sql
 *
 * 30/10/2026 (2): las pestañas de arriba son los grupos (Inquilino, Reformas,
 * Proveedores… y Todos), URL /gestion/terceros/<codigo del grupo en minúsculas>;
 * buscador a la derecha de las pestañas; campo Empresa; columnas Nombre, Teléfono,
 * Empresa, Email, Tipo doc., Nº doc., Grupo, Municipio, Notas.
 * BACKEND/migrations/2026.10.30d - terceros empresa y columnas.sql
 *
 * 04/12/2026 (petición del usuario): un tercero puede estar en VARIOS grupos (x_party_group;
 * el primero es el principal, m_party.grupo_id). Delante del nombre, un círculo por grupo con
 * su letra inicial (colores de la barra de navegación). Casillas para elegir varios terceros
 * y añadirlos a un grupo, quitarlos de él o dejarlos solo en ese grupo.
 * BACKEND/migrations/2026.12.04a - terceros en varios grupos.sql
 *
 * Agrupaciones (04/12/2026, «caso 2, mixto»): «Agrupar por» Habitación o Empresa. Cada
 * agrupación sale con una cabecera (se pliega con ▾ y su nombre se puede cambiar con el lápiz;
 * vacío = nombre automático) y en la ficha, «Comparte habitación» y «Misma empresa».
 * BACKEND/services/agrupacionesTerceros.js · BACKEND/migrations/2026.12.04d - agrupaciones de terceros.sql
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Contact, Plus, KeyRound, Wrench, EyeOff, RotateCcw, Users, Trash2, Hammer, Search, ChevronDown, ChevronRight, Pencil } from 'lucide-react';
import { useStore } from '../../hooks/useStore';
import Button from '../../components/UI/Button';
import DataTable from '../../components/UI/DataTable';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import DocumentosObjeto from '../../components/Documentos/DocumentosObjeto';
import {
  CabeceraPagina, Panel, CabeceraPanel, Campo, Leyenda, Casilla, AvisoError, AvisoAtencion, SinDato,
  VentanaModal, CLASE_INPUT, Recuadro, Rotulo, BotonAnadir, TablaTema, claseFila, TD,
} from '../../components/UI/TemaPagina';
import CampoFecha from '../../components/UI/CampoFecha';
import SelectLista from '../../components/UI/SelectLista';

const TIPOS_DOC = ['NIF', 'NIE', 'PASAPORTE', 'CIF', 'OTRO'];
const FORMAS_PAGO = ['TRANSFERENCIA', 'DOMICILIACION', 'TARJETA', 'EFECTIVO', 'OTRA'];
const ROLES_ADMIN = [2, 3, 4]; // admin, superadmin, sysadmin: los únicos que editan los grupos
/** Direcciones antiguas (/gestion/terceros/proveedor) → pestaña del grupo. */
const ANTIGUAS = { proveedor: 'proveedores' };
const ICONO_GRUPO = { INQUILINO: KeyRound, PROVEEDORES: Wrench, REFORMAS: Hammer };

const VACIO = {
  grupo_ids: [], grupo_id: '', subgrupo: '', tipo_persona: 'FISICA', nombre: '', apellidos: '', empresa: '', razon_social: '', tipo_documento: 'NIF', documento: '',
  fecha_nacimiento: '', nacionalidad: '', email: '', telefono: '', iban: '', domicilio: '', codigo_postal: '',
  municipio: '', provincia: '', pais: 'ES', es_empresario: false, consentimiento_rgpd: false,
  fecha_consentimiento: '', finalidad_rgpd: '', borrar_despues_de: '', confidencial: false, notas: '',
};
// Ficha de inquilino sin campos (04/12/2026): el interruptor solo dice si es inquilino, avalista u ocupante.
const INQUILINO = {};
const PROVEEDOR = { gremio: '', tipo_iva_defecto: '', retencion_defecto: '', forma_pago: '', dias_pago: '', iban_pago: '' };

const fecha = (v) => (v ? String(v).slice(0, 10) : '');
const desde = (plantilla, datos) => Object.fromEntries(Object.keys(plantilla).map((k) => {
  const v = datos?.[k];
  if (typeof plantilla[k] === 'boolean') return [k, Boolean(Number(v))];
  if (k.startsWith('fecha') || k === 'borrar_despues_de') return [k, fecha(v)];
  return [k, v ?? plantilla[k]];
}));

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: authHeaders() });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) {
    const detalle = b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : null;
    throw Object.assign(new Error(detalle || b.message || `Error ${r.status}`), { cuerpo: b });
  }
  return b;
}


export default function TercerosPage() {
  const { t } = useTmTr('Terceros');
  const { t: tg } = useTmTr('GrupoTercero');
  const { user, can } = useStore();
  const puedeEscribir = can('m_party', 'Write');
  const esAdmin = ROLES_ADMIN.includes(Number(user?.rol));
  const { papel: papelUrl } = useParams();
  const navegar = useNavigate();
  const pestana = ANTIGUAS[papelUrl] || papelUrl || 'todos';   // código del grupo en minúsculas, o «todos»

  const [terceros, setTerceros] = useState([]);
  const [bajas, setBajas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [modal, setModal] = useState(null);           // { tercero: null | datos }
  const [form, setForm] = useState(VACIO);
  const [inq, setInq] = useState(null);               // null = sin ficha de inquilino
  const [prov, setProv] = useState(null);             // null = sin ficha de proveedor
  const [ocultos, setOcultos] = useState(false);
  // Selección para cambiar el grupo de varios a la vez (04/12/2026)
  const [marcados, setMarcados] = useState(() => new Set());
  const [grupoLote, setGrupoLote] = useState('');
  const [cambiandoLote, setCambiandoLote] = useState(false);
  // Agrupaciones (04/12/2026): 'nada' | 'habitacion' | 'empresa', recordado en este navegador.
  // Interruptor «Agrupar» (04/12/2026, petición del usuario): Sí = todas las agrupaciones
  // (habitaciones y empresas) a la vez; No = lista sin agrupar. Se recuerda en este navegador.
  const [agrupar, setAgruparEstado] = useState(() => { try { return localStorage.getItem('terceros.agrupar2') === '1'; } catch { return false; } });
  const setAgrupar = (v) => { setAgruparEstado(Boolean(v)); try { localStorage.setItem('terceros.agrupar2', v ? '1' : '0'); } catch { /* sin almacenamiento */ } };
  const [plegados, setPlegados] = useState(() => new Set());
  const [renombrando, setRenombrando] = useState(null);   // { tipo, clave, valor, auto }
  const [grupos, setGrupos] = useState([]);
  const [gruposListos, setGruposListos] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [editarGrupos, setEditarGrupos] = useState(false);
  const [nuevoGrupo, setNuevoGrupo] = useState('');
  const [nuevaLetra, setNuevaLetra] = useState('');   // letra del grupo nuevo (04/12/2026); vacía = inicial del nombre
  const [errorGrupos, setErrorGrupos] = useState('');

  const nombreGrupo = (g) => (g ? tg(g.codigo, g.nombre) : '');
  // Letra del círculo de cada grupo (04/12/2026): la guardada (Inquilino = Q) o la inicial del nombre.
  const letraDe = (g) => (g?.letra || nombreGrupo(g).trim().charAt(0)).toUpperCase();
  const Circulo = ({ g, oculto = false }) => (
    <span title={nombreGrupo(g)} aria-hidden={oculto || undefined}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navbar text-xs font-black text-on-navbar">
      <span aria-hidden="true">{letraDe(g)}</span>
      {!oculto && <span className="sr-only">{nombreGrupo(g)}</span>}
    </span>
  );
  // Opciones de grupo con su círculo delante (desplegables de la página).
  const opcionesGrupo = (lista, valor = (g) => String(g.id)) => lista.map((g) => ({ value: valor(g), label: nombreGrupo(g), icono: <Circulo g={g} oculto /> }));
  const cargarGrupos = useCallback(async () => {
    try { setGrupos((await pedir('/terceros/grupos?todos=1')).data || []); } catch (e) { setError(e.message); } finally { setGruposListos(true); }
  }, []);
  useEffect(() => { cargarGrupos(); }, [cargarGrupos]);
  // Grupo de la pestaña (null = Todos). Si el código no existe, se muestran todos.
  const grupoPestana = grupos.find((g) => g.codigo.toLowerCase() === pestana) || null;
  const grupo = grupoPestana?.id || '';

  const cargar = useCallback(async () => {
    setCargando(true); setError('');
    try { setTerceros((await pedir(`/terceros?papel=todos&bajas=${bajas ? 1 : 0}${grupo ? `&grupo=${grupo}` : ''}`)).data || []); }
    catch (e) { setError(e.message); }
    finally { setCargando(false); }
  }, [bajas, grupo]);
  useEffect(() => { if (gruposListos) cargar(); }, [cargar, gruposListos]);

  const abrir = async (tercero = null) => {
    setError(''); setAviso('');
    if (!tercero) {
      // Grupo de la pestaña; en «Todos», Inquilino. La ficha de inquilino o de proveedor se abre según el grupo.
      const g = grupoPestana || grupos.find((x) => x.codigo === 'INQUILINO') || grupos[0];
      setForm({ ...VACIO, grupo_ids: g ? [g.id] : [], grupo_id: g?.id || '' }); setOcultos(false);
      setInq(g?.codigo === 'INQUILINO' ? { ...INQUILINO } : null);
      setProv(['PROVEEDORES', 'REFORMAS'].includes(g?.codigo) ? { ...PROVEEDOR } : null);
      setModal({ tercero: null });
      return;
    }
    try {
      const d = (await pedir(`/terceros/${tercero.id}`)).data;
      setForm(desde(VACIO, d)); setOcultos(Boolean(d.datos_ocultos));
      setInq(d.inquilino ? desde(INQUILINO, d.inquilino) : null);
      setProv(d.proveedor ? desde(PROVEEDOR, d.proveedor) : null);
      setModal({ tercero: d });
    } catch (e) { setError(e.message); }
  };

  const guardar = async (ev) => {
    ev.preventDefault();
    if (!form.nombre.trim()) return setError(t('falta_nombre', 'Indica el nombre.'));
    if (!form.grupo_ids?.length) return setError(t('falta_grupo', 'Elige el grupo.'));
    setGuardando(true); setError('');
    try {
      const edita = Boolean(modal.tercero);
      const cuerpo = { ...form, grupo_id: form.grupo_ids[0], nombre: form.nombre.trim(), inquilino: inq ? { ...inq } : undefined, proveedor: prov || undefined };
      if (ocultos) {
        delete cuerpo.documento; delete cuerpo.iban; delete cuerpo.fecha_nacimiento;
      }
      const b = await pedir(edita ? `/terceros/${modal.tercero.id}` : '/terceros', { method: edita ? 'PUT' : 'POST', body: JSON.stringify(cuerpo) });
      // Quitar una ficha que el tercero tenía y ya no está marcada.
      if (edita && modal.tercero.inquilino && !inq) await pedir(`/terceros/${modal.tercero.id}/inquilino`, { method: 'DELETE' });
      if (edita && modal.tercero.proveedor && !prov) await pedir(`/terceros/${modal.tercero.id}/proveedor`, { method: 'DELETE' });
      if (b.data?.existente) setAviso(t('aviso_existente', 'Ya existía un contacto con ese documento: se le ha añadido la ficha nueva y no se han cambiado sus datos.'));
      else if (b.avisos?.length) setAviso(b.avisos.join(' '));
      setModal(null);
      await cargar();
    } catch (e) {
      setError(e.cuerpo?.code === 'PARTY_EXISTS' ? t('ya_existe', 'Ya existe un contacto con ese documento y esa ficha.') : e.message);
    } finally { setGuardando(false); }
  };

  const baja = async (x) => {
    if (!window.confirm(t('confirmar_baja', '¿Dar de baja este contacto? Se conserva su historia.'))) return;
    try { await pedir(`/terceros/${x.id}`, { method: 'DELETE' }); await cargar(); } catch (e) { setError(e.message); }
  };
  const reactivar = async (x) => {
    try { await pedir(`/terceros/${x.id}/reactivar`, { method: 'POST' }); await cargar(); } catch (e) { setError(e.message); }
  };

  // Grupos de varios terceros a la vez (04/12/2026): anadir | quitar | cambiar.
  const cambiarLote = async (modo) => {
    if (!grupoLote) return setError(t('elige_grupo', 'Elige un grupo'));
    setCambiandoLote(true); setError(''); setAviso('');
    try {
      const b = await pedir('/terceros/grupos/asignar', { method: 'POST', body: JSON.stringify({ ids: [...marcados], grupo_id: Number(grupoLote), modo }) });
      const partes = [t('grupos_cambiados', 'Grupos cambiados: {n}.').replace('{n}', b.data?.cambiados ?? 0)];
      if (b.data?.omitidos) partes.push(t('sin_quedar_sin_grupo', '{n} no se han quitado porque se quedarían sin ningún grupo.').replace('{n}', b.data.omitidos));
      setAviso(partes.join(' '));
      setMarcados(new Set());
      await Promise.all([cargar(), cargarGrupos()]);
    } catch (e) { setError(e.message); } finally { setCambiandoLote(false); }
  };
  const guardarNombreAgrupacion = async (ev) => {
    ev.preventDefault();
    try {
      await pedir('/terceros/agrupaciones', { method: 'PUT', body: JSON.stringify({ tipo: renombrando.tipo, clave: renombrando.clave, nombre: renombrando.valor.trim() }) });
      setRenombrando(null);
      await cargar();
    } catch (e) { setError(e.message); }
  };
  const plegar = (clave) => setPlegados((p) => { const n = new Set(p); if (n.has(clave)) n.delete(clave); else n.add(clave); return n; });
  const marcar = (id) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const accionGrupo = async (fn) => {
    setErrorGrupos('');
    try { await fn(); await cargarGrupos(); } catch (e) { setErrorGrupos(e.cuerpo?.code === 'GROUP_IN_USE' ? t('grupo_en_uso', e.message) : e.message); }
  };
  const anadirGrupo = (ev) => {
    ev.preventDefault();
    const nombre = nuevoGrupo.trim();
    if (!nombre) return;
    const letra = nuevaLetra.trim().toUpperCase() || undefined;
    accionGrupo(async () => { await pedir('/terceros/grupos', { method: 'POST', body: JSON.stringify({ nombre, letra }) }); setNuevoGrupo(''); setNuevaLetra(''); });
  };
  const renombrarGrupo = (g, nombre) => {
    if (!nombre.trim() || nombre.trim() === g.nombre) return;
    accionGrupo(() => pedir(`/terceros/grupos/${g.id}`, { method: 'PUT', body: JSON.stringify({ nombre: nombre.trim() }) }));
  };
  const cambiarLetra = (g, v) => {
    const letra = v.trim().toUpperCase();
    if (letra === (g.letra || '')) return;
    accionGrupo(() => pedir(`/terceros/grupos/${g.id}`, { method: 'PUT', body: JSON.stringify({ letra }) }));
  };
  const quitarGrupo = (g) => {
    if (!window.confirm(t('confirmar_quitar_grupo', '¿Quitar este grupo?'))) return;
    accionGrupo(() => pedir(`/terceros/grupos/${g.id}`, { method: 'DELETE' }));
  };

  const empresaDe = (x) => x.empresa || (x.tipo_persona === 'JURIDICA' ? x.razon_social : '');
  const nombreDe = (x) => x.razon_social || [x.nombre, x.apellidos].filter(Boolean).join(' ');
  const f = (k) => ({ value: form[k] ?? '', onChange: (e) => setForm((s) => ({ ...s, [k]: e.target.value })) });
  const fp = (k) => ({ value: prov?.[k] ?? '', onChange: (e) => setProv((s) => ({ ...s, [k]: e.target.value })) });

  // Orden pedido por el usuario (30/10/2026): Nombre, Teléfono, Empresa, Email, Tipo doc., Nº doc., Grupo, Municipio, Notas.
  const gruposDe = (x) => (x.grupo_ids || []).map((id) => grupos.find((g) => Number(g.id) === Number(id))).filter(Boolean);
  // Círculo con la letra inicial de cada grupo (04/12/2026): fondo de la barra de navegación y letra blanca.
  // El nombre completo va en el título y en texto oculto, para el lector de pantalla.
  const circulos = (x) => gruposDe(x).map((g) => <span key={g.id} className="mr-1 inline-flex"><Circulo g={g} /></span>);
  const columnas = [
    {
      id: 'sel', label: t('sel', 'Sel'), estrecha: true,
      render: (x) => <input type="checkbox" checked={marcados.has(x.id)} onChange={() => marcar(x.id)} aria-label={`${t('seleccionar', 'Seleccionar')} ${nombreDe(x)}`} className="h-4 w-4 cursor-pointer accent-primary" />,
    },
    { id: 'nombre', label: t('col_nombre', 'Nombre'), sortField: 'nombre', render: (x) => <span className="inline-flex items-center text-sm font-black tracking-tight">{circulos(x)}<span>{nombreDe(x)}{!Number(x.activo) && ` · ${t('de_baja', 'de baja')}`}</span></span> },
    // Subgrupo (04/12/2026): en inquilinos, el espacio de su contrato vigente o del último; si no, el campo libre.
    { id: 'subgrupo', label: t('col_subgrupo', 'Subgrupo'), sortField: 'subgrupo', render: (x) => (x.espacio || x.habitacion?.codigo || (x.habitaciones || []).find((h) => h.codigo)?.codigo || x.subgrupo || <SinDato />) },
    { id: 'telefono', label: t('col_telefono', 'Teléfono'), sortField: 'telefono', render: (x) => x.telefono || <SinDato /> },
    { id: 'empresa', label: t('col_empresa', 'Empresa'), sortField: 'empresa', render: (x) => empresaDe(x) || <SinDato /> },
    { id: 'email', label: t('col_email', 'Email'), sortField: 'email', render: (x) => x.email || <SinDato /> },
    { id: 'tipo_documento', label: t('col_tipo_documento', 'Tipo doc.'), sortField: 'tipo_documento', render: (x) => (x.tipo_documento ? t(`doc_${x.tipo_documento.toLowerCase()}`, x.tipo_documento) : <SinDato />) },
    { id: 'documento', label: t('col_numero_documento', 'Nº doc.'), sortField: 'documento', render: (x) => (x.datos_ocultos ? <EyeOff size={14} aria-label={t('oculto', 'Oculto')} /> : (x.documento ? <span className="font-mono text-xs">{x.documento}</span> : <SinDato />)) },
    { id: 'grupo', label: t('col_grupo', 'Grupo'), sortField: 'grupo_nombre', render: (x) => (gruposDe(x).length ? `${gruposDe(x).map(nombreGrupo).join(', ')}${x.gremio ? ` (${x.gremio})` : ''}` : <SinDato />) },
    { id: 'municipio', label: t('col_municipio', 'Municipio'), sortField: 'municipio', render: (x) => x.municipio || <SinDato /> },
    { id: 'notas', label: t('col_notas', 'Notas'), render: (x) => (x.notas ? <span className="block max-w-xs truncate text-xs select-text">{x.notas}</span> : <SinDato />) },
  ];
  // Reactivar va con las demás acciones, en la primera columna (CRITERIOS «Los botones van SIEMPRE en la primera columna»).
  const accionReactivar = (x) => (!Number(x.activo)
    ? <button type="button" onClick={() => reactivar(x)} title={t('reactivar', 'Reactivar')} aria-label={t('reactivar', 'Reactivar')} className="rounded p-1 transition-all hover:bg-surface-hover hover:text-on-surface-hover"><RotateCcw size={12} /></button>
    : null);

  const titulo = grupoPestana ? nombreGrupo(grupoPestana) : t('todos', 'Todos');
  const IconoGrupo = grupoPestana ? (ICONO_GRUPO[grupoPestana.codigo] || Users) : Contact;
  const icono = <IconoGrupo size={20} />;
  const botonNuevo = grupoPestana ? `${t('nuevo', 'Nuevo contacto')} · ${titulo}` : t('nuevo', 'Nuevo contacto');
  const q = buscar.trim().toLowerCase();
  const visibles = q
    ? terceros.filter((x) => `${nombreDe(x)} ${empresaDe(x)} ${x.documento || ''} ${x.email || ''} ${x.telefono || ''} ${x.gremio || ''} ${x.municipio || ''} ${x.notas || ''}`.toLowerCase().includes(q))
    : terceros;
  const juridica = form.tipo_persona === 'JURIDICA';
  // Empresa rellena = tipo Empresa (04/12/2026, petición del usuario); el contacto es su persona.
  const conEmpresa = Boolean(String(form.empresa || '').trim());

  // Bloques de la lista agrupada (04/12/2026): por nombre; «Sin agrupar», al final.
  // Habitación: cada espacio en «Actual» y «Anteriores 1, 2…» (un inquilino puede salir en varias).
  const tituloParte = (g) => (g.parte === 'actual' ? t('actual', 'Actual') : (g.parte === 'anteriores' ? `${t('anteriores', 'Anteriores')} ${g.numero}` : ''));
  const bloques = (() => {
    if (!agrupar) return [];
    const mapa = new Map();
    const sueltos = [];
    for (const x of visibles) {
      // Habitaciones (si el backend aún no manda `habitaciones`, la actual) y empresa, juntas.
      const habs = (x.habitaciones || (x.habitacion ? [{ ...x.habitacion, grupo: x.habitacion.clave }] : [])).map((g) => ({ ...g, tipo: 'HABITACION', grupo: `H:${g.grupo}` }));
      const emp = x.empresa_grupo ? [{ ...x.empresa_grupo, tipo: 'EMPRESA', grupo: `E:${x.empresa_grupo.clave}` }] : [];
      const suyos = [...habs, ...emp];
      if (!suyos.length) { sueltos.push(x); continue; }
      for (const g of suyos) {
        if (!mapa.has(g.grupo)) mapa.set(g.grupo, { ...g, titulo: [g.nombre, tituloParte(g)].filter(Boolean).join(' '), filas: [] });
        mapa.get(g.grupo).filas.push(x);
      }
    }
    // Empresas: solo se agrupan si tienen más de un contacto (04/12/2026, petición del usuario).
    // Los de una empresa sola van a «Sin agrupar», salvo que ya salgan en alguna habitación.
    for (const [clave, b] of [...mapa.entries()]) {
      if (b.tipo !== 'EMPRESA' || b.filas.length > 1) continue;
      mapa.delete(clave);
      for (const x of b.filas) {
        const enOtro = [...mapa.values()].some((o) => o.filas.includes(x));
        if (!enOtro && !sueltos.includes(x)) sueltos.push(x);
      }
    }
    // Primero las habitaciones (por espacio, Actual y Anteriores 1, 2…), después las empresas.
    const lista = [...mapa.values()].sort((a, b) => (a.tipo === b.tipo ? 0 : (a.tipo === 'HABITACION' ? -1 : 1))
      || a.nombre.localeCompare(b.nombre, 'es') || (a.numero || 0) - (b.numero || 0));
    if (sueltos.length) lista.push({ clave: '', grupo: '', nombre: t('sin_agrupar', 'Sin agrupar'), titulo: t('sin_agrupar', 'Sin agrupar'), filas: sueltos, sinNombre: true });
    return lista;
  })();
  const tabla = (filas, porPagina) => (
    <DataTable
      columns={columnas} data={filas} keyField="id" rowsPerPage={porPagina} sinBarra
      onEdit={(x) => abrir(x)}
      onDelete={(x) => (Number(x.activo) ? baja(x) : null)}
      extraActions={bajas ? accionReactivar : undefined}
      emptyMessage={t('vacio', 'Todavía no hay contactos.')}
    />
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <CabeceraPagina icono={<Contact size={24} />} titulo={t('titulo', 'Contactos')} subtitulo={t('subtitulo', 'Inquilinos, proveedores y demás personas o empresas con las que trabajas. Una persona, una ficha por papel.')}>
        {esAdmin && <Button size="sm" variant="outline" onClick={() => { setErrorGrupos(''); setEditarGrupos(true); }}><Users size={14} className="mr-1.5" />{t('grupos', 'Grupos')}</Button>}
      </CabeceraPagina>

      <div className="flex flex-wrap items-center gap-3">
        {/* Grupo: desplegable (30/10/2026); al entrar, «Todos». */}
        <label className="flex items-center gap-2">
          <span className="text-xs font-black uppercase tracking-widest">{t('grupo', 'Grupo')}</span>
          {/* Con el círculo de la letra delante de cada grupo (04/12/2026). */}
          <SelectLista value={grupoPestana ? pestana : 'todos'} onChange={(v) => navegar(`/gestion/terceros/${v}`)} ariaLabel={t('grupo', 'Grupo')}
            className={`${CLASE_INPUT} w-auto min-w-48 py-1.5 text-sm font-bold`}
            opciones={[{ value: 'todos', label: t('todos', 'Todos') }, ...opcionesGrupo(grupos, (g) => g.codigo.toLowerCase())]} />
        </label>
        {/* Agrupar Sí/No (04/12/2026): habitaciones y empresas a la vez */}
        <Casilla etiqueta={t('agrupar', 'Agrupar')} checked={agrupar} onChange={setAgrupar} />
        <label className="relative ml-auto">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder={t('buscar', 'Buscar…')} aria-label={t('buscar', 'Buscar…')}
            className={`${CLASE_INPUT} w-56 py-1.5 pl-9 text-sm md:w-72`} />
        </label>
      </div>

      {!modal && <AvisoError>{error}</AvisoError>}
      {/* Varios a la vez (04/12/2026): solo aparece con alguno marcado. */}
      {marcados.size > 0 && (
        <Panel className="flex flex-wrap items-center gap-3 p-4">
          <span className="text-sm font-black">{marcados.size} {t('seleccionados', 'seleccionados')}</span>
          <SelectLista value={grupoLote} onChange={(v) => setGrupoLote(String(v))} ariaLabel={t('elige_grupo', 'Elige un grupo')}
            className={`${CLASE_INPUT} w-auto min-w-48 py-1.5 text-sm font-bold`}
            opciones={[{ value: '', label: t('elige_grupo', 'Elige un grupo') }, ...opcionesGrupo(grupos.filter((g) => Number(g.activo) !== 0))]} />
          <Button size="sm" disabled={!grupoLote || cambiandoLote} onClick={() => cambiarLote('anadir')}>{t('anadir_al_grupo', 'Añadir al grupo')}</Button>
          <Button size="sm" variant="outline" disabled={!grupoLote || cambiandoLote} onClick={() => cambiarLote('quitar')}>{t('quitar_del_grupo', 'Quitar del grupo')}</Button>
          <Button size="sm" variant="outline" disabled={!grupoLote || cambiandoLote} onClick={() => cambiarLote('cambiar')}>{t('cambiar_al_grupo', 'Cambiar a solo este grupo')}</Button>
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setMarcados(new Set(visibles.map((x) => x.id)))}>{t('seleccionar_todos', 'Seleccionar todos')}</Button>
            <Button size="sm" variant="secondary" onClick={() => setMarcados(new Set())}>{t('quitar_seleccion', 'Quitar la selección')}</Button>
          </span>
        </Panel>
      )}
      <AvisoAtencion>{aviso}</AvisoAtencion>

      <Panel className="overflow-hidden">
        <CabeceraPanel anadir={{ texto: botonNuevo, onClick: () => abrir() }} icono={icono} titulo={titulo}
          contador={`${visibles.length} ${visibles.length === 1 ? t('tercero', 'contacto') : t('terceros', 'contactos')}`}>
          <Casilla etiqueta={t('ver_bajas', 'Ver bajas')} checked={bajas} onChange={setBajas} />
        </CabeceraPanel>
        {cargando
          ? <div className="px-5 py-12 text-center text-xs font-bold uppercase tracking-widest text-on-surface2">{t('cargando', 'Cargando…')}</div>
          : (
            <div className="p-3">
              {!agrupar ? tabla(visibles, 15) : (
                <div className="space-y-5">
                  {bloques.map((b) => {
                    const plegado = plegados.has(b.grupo);
                    const editando = renombrando && renombrando.grupo === b.grupo;
                    return (
                      <section key={b.grupo || 'sueltos'} className="space-y-2" aria-label={b.titulo}>
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" onClick={() => plegar(b.grupo)} aria-expanded={!plegado}
                            className="flex items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-surface-hover hover:text-on-surface-hover">
                            {plegado ? <ChevronRight size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                            <span className="text-base font-black">{b.titulo}</span>
                            <span className="text-xs font-bold">— {b.filas.length} {b.filas.length === 1 ? t('contacto', 'contacto') : t('contactos', 'contactos')}</span>
                          </button>
                          {!b.sinNombre && puedeEscribir && !editando && (
                            <button type="button" onClick={() => setRenombrando({ tipo: b.tipo, clave: b.clave, grupo: b.grupo, valor: b.propio ? b.nombre : '', auto: b.nombre_auto })}
                              title={t('renombrar_agrupacion', 'Cambiar el nombre')} aria-label={`${t('renombrar_agrupacion', 'Cambiar el nombre')}: ${b.nombre}`}
                              className="rounded p-1 hover:bg-surface-hover hover:text-on-surface-hover"><Pencil size={14} /></button>
                          )}
                        </div>
                        {editando && (
                          <form onSubmit={guardarNombreAgrupacion} className="flex flex-wrap items-center gap-2">
                            <input autoFocus value={renombrando.valor} maxLength={120} onChange={(e) => setRenombrando((r) => ({ ...r, valor: e.target.value }))}
                              placeholder={renombrando.auto} aria-label={t('renombrar_agrupacion', 'Cambiar el nombre')} className={`${CLASE_INPUT} w-72`} />
                            <Button type="submit" size="sm">{t('guardar', 'Guardar')}</Button>
                            <Button type="button" size="sm" variant="secondary" onClick={() => setRenombrando(null)}>{t('cancelar', 'Cancelar')}</Button>
                            <span className="text-xs font-bold">{t('nombre_agrupacion_ayuda', 'Vacío = nombre automático: {n}').replace('{n}', renombrando.auto)}</span>
                          </form>
                        )}
                        {!plegado && tabla(b.filas, 500)}
                      </section>
                    );
                  })}
                  {!bloques.length && <p className="px-2 py-6 text-center text-sm font-bold">{t('vacio', 'Todavía no hay contactos.')}</p>}
                </div>
              )}
            </div>
          )}
      </Panel>

      {modal && (
        <VentanaModal ancho="max-w-4xl" icono={icono} titulo={modal.tercero ? t('editar', 'Editar contacto') : botonNuevo} onCerrar={() => !guardando && setModal(null)}>
            {ocultos && <AvisoAtencion><span className="flex items-center gap-2"><EyeOff size={14} />{t('aviso_ocultos', 'Contacto confidencial: el documento, el IBAN, la fecha de nacimiento y los ingresos no se muestran con tu acceso.')}</span></AvisoAtencion>}
            <div className="mt-4"><AvisoError>{error}</AvisoError></div>
            {modal.tercero && (() => {
              // Relación del tercero (18/10/2026): inquilino, proveedor… y, por contrato, propiedad/espacio y estado.
              const cs = modal.tercero.contratos || [];
              const relaciones = [
                ...(modal.tercero.inquilino || cs.length ? [t('rel_inquilino', 'Inquilino')] : []),
                ...(modal.tercero.proveedor ? [t('rel_proveedor', 'Proveedor')] : []),
              ];
              const estadoDe = (c) => (c.vigente ? t('contrato_vigente', 'Contrato vigente') : (c.estado === 'BORRADOR' ? t('contrato_borrador', 'Contrato en borrador') : t('contrato_terminado', 'Contrato terminado')));
              return (
                <Recuadro as="section" className="mt-5 space-y-3">
                  <Rotulo>{t('bloque_relacion', 'Relación')}</Rotulo>
                  <p className="text-sm font-black">{relaciones.length ? relaciones.join(' · ') : <SinDato />}</p>
                  {/* Misma empresa (04/12/2026): cada nombre abre su ficha. «Comparte habitación» se quitó: lo da la vista agrupada. */}
                  {modal.tercero.vinculos?.empresa && (
                    <div className="space-y-1">
                      <p className="text-xs font-black uppercase tracking-widest">{t('misma_empresa', 'Misma empresa')} · {modal.tercero.vinculos.empresa.nombre}</p>
                      <ul className="ml-4 list-disc space-y-0.5 text-sm">
                        {modal.tercero.vinculos.empresa.contactos.map((c) => (
                          <li key={c.id}><button type="button" onClick={() => abrir({ id: c.id })} className="font-black underline underline-offset-4 hover:text-link-hover">{c.nombre}</button></li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {cs.length > 0 && (
                    <TablaTema columnas={[
                      { texto: t('rol', 'Rol') }, { texto: t('propiedad', 'Propiedad') }, { texto: t('propiedad_espacio', 'Propiedad-Espacio') }, { texto: t('estado', 'Estado') },
                    ]}>
                      {cs.map((c, i) => (
                        <tr key={`${c.contrato_id}-${c.rol}`} className={claseFila(i)}>
                          <td className={`${TD} text-xs font-black uppercase tracking-widest`}>{c.rol}</td>
                          <td className={`${TD} font-black`}>{c.propiedad_nombre}</td>
                          <td className={TD}>{c.espacios.length ? c.espacios.map((e) => `${e.codigo} · ${e.nombre}`).join(' + ') : `${c.propiedad_codigo} · ${t('propiedad_entera', 'Propiedad entera')}`}</td>
                          <td className={`${TD} font-black`}>{estadoDe(c)}</td>
                        </tr>
                      ))}
                    </TablaTema>
                  )}
                </Recuadro>
              );
            })()}
            <form onSubmit={guardar} className="mt-5 space-y-6">
              <fieldset className="grid gap-4 sm:grid-cols-3">
                <Leyenda>{t('bloque_identidad', 'Identidad')}</Leyenda>
                {/* Varios grupos (04/12/2026): el primero marcado es el principal. */}
                <div className="space-y-2 sm:col-span-3">
                  <span className="text-xs font-black uppercase tracking-widest">{t('grupos_del_tercero', 'Grupos (uno o varios)')}</span>
                  <div className="flex flex-wrap gap-x-5 gap-y-2">
                    {grupos.map((g) => (
                      <Casilla key={g.id} etiqueta={nombreGrupo(g)} checked={(form.grupo_ids || []).map(Number).includes(Number(g.id))}
                        onChange={(on) => setForm((st) => {
                          const actuales = (st.grupo_ids || []).map(Number).filter((x) => x !== Number(g.id));
                          return { ...st, grupo_ids: on ? [...actuales, Number(g.id)] : actuales };
                        })} />
                    ))}
                  </div>
                </div>
                <Campo etiqueta={t('tipo_persona', 'Tipo')}>
                  <select {...f('tipo_persona')} className={CLASE_INPUT}>
                    <option value="FISICA">{t('persona_fisica', 'Persona física')}</option>
                    <option value="JURIDICA">{t('persona_juridica', 'Empresa')}</option>
                  </select>
                </Campo>
                {/* Subgrupo delante del nombre (04/12/2026): con contrato vigente, su espacio (no se edita aquí). */}
                <Campo etiqueta={t('subgrupo', 'Subgrupo')}>
                  {modal.tercero?.vinculos?.espacio_actual
                    ? <input value={modal.tercero.vinculos.espacio_actual} readOnly title={t('subgrupo_espacio', 'Espacio de su contrato (el vigente o el último)')} aria-label={`${t('subgrupo', 'Subgrupo')}: ${t('subgrupo_espacio', 'Espacio de su contrato (el vigente o el último)')}`} className={`${CLASE_INPUT} opacity-80`} />
                    : <input maxLength={25} {...f('subgrupo')} className={CLASE_INPUT} />}
                </Campo>
                {/* Con Empresa rellena (04/12/2026, petición del usuario): el tipo es Empresa, pero es la
                    persona de contacto de esa empresa, así que se ven Nombre y Apellidos (no Razón social). */}
                <Campo etiqueta={juridica && !conEmpresa ? t('nombre_comercial', 'Nombre comercial') : t('nombre', 'Nombre')}><input autoFocus maxLength={100} {...f('nombre')} className={CLASE_INPUT} /></Campo>
                {juridica && !conEmpresa
                  ? <Campo etiqueta={t('razon_social', 'Razón social')}><input maxLength={200} {...f('razon_social')} className={CLASE_INPUT} /></Campo>
                  : <Campo etiqueta={t('apellidos', 'Apellidos')}><input maxLength={150} {...f('apellidos')} className={CLASE_INPUT} /></Campo>}
                <Campo etiqueta={t('empresa', 'Empresa')}>
                  <input maxLength={150} value={form.empresa ?? ''} className={CLASE_INPUT}
                    onChange={(e) => { const v = e.target.value; setForm((st) => ({ ...st, empresa: v, ...(v.trim() ? { tipo_persona: 'JURIDICA' } : {}) })); }} />
                </Campo>
                <Campo etiqueta={t('tipo_documento', 'Documento')}>
                  <select {...f('tipo_documento')} disabled={ocultos} className={CLASE_INPUT}>
                    {TIPOS_DOC.map((v) => <option key={v} value={v}>{t(`doc_${v.toLowerCase()}`, v)}</option>)}
                  </select>
                </Campo>
                <Campo etiqueta={t('documento', 'Número')}><input maxLength={20} disabled={ocultos} value={ocultos ? '••••••' : form.documento} onChange={(e) => setForm((s) => ({ ...s, documento: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} /></Campo>
                {!juridica && <Campo etiqueta={t('fecha_nacimiento', 'Fecha de nacimiento')}><CampoFecha disabled={ocultos} {...f('fecha_nacimiento')} className={CLASE_INPUT} /></Campo>}
                <Campo etiqueta={t('nacionalidad', 'Nacionalidad (ES, FR…)')}><input maxLength={2} value={form.nacionalidad} onChange={(e) => setForm((s) => ({ ...s, nacionalidad: e.target.value.toUpperCase() }))} className={CLASE_INPUT} /></Campo>
              </fieldset>

              <fieldset className="grid gap-4 sm:grid-cols-3">
                <Leyenda>{t('bloque_contacto', 'Contacto y cobros')}</Leyenda>
                <Campo etiqueta={t('email', 'Email')}><input type="email" maxLength={150} {...f('email')} className={CLASE_INPUT} /></Campo>
                <Campo etiqueta={t('telefono', 'Teléfono')}><input maxLength={30} {...f('telefono')} className={CLASE_INPUT} /></Campo>
                <Campo etiqueta={t('iban', 'IBAN')}><input maxLength={40} disabled={ocultos} value={ocultos ? '••••••' : form.iban} onChange={(e) => setForm((s) => ({ ...s, iban: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} /></Campo>
                <Campo etiqueta={t('domicilio', 'Dirección')} ancho="sm:col-span-3"><input maxLength={255} {...f('domicilio')} className={CLASE_INPUT} /></Campo>
                <Campo etiqueta={t('codigo_postal', 'Código postal')}><input maxLength={10} {...f('codigo_postal')} className={CLASE_INPUT} /></Campo>
                <Campo etiqueta={t('municipio', 'Municipio')}><input maxLength={100} {...f('municipio')} className={CLASE_INPUT} /></Campo>
                <Campo etiqueta={t('provincia', 'Provincia')}><input maxLength={100} {...f('provincia')} className={CLASE_INPUT} /></Campo>
              </fieldset>

              <fieldset className="grid gap-4 sm:grid-cols-3">
                <Leyenda>{t('bloque_rgpd', 'Protección de datos')}</Leyenda>
                <Casilla etiqueta={t('consentimiento_rgpd', 'Ha dado su consentimiento')} checked={form.consentimiento_rgpd} onChange={(v) => setForm((s) => ({ ...s, consentimiento_rgpd: v }))} />
                <Campo etiqueta={t('fecha_consentimiento', 'Fecha del consentimiento')}><CampoFecha {...f('fecha_consentimiento')} className={CLASE_INPUT} /></Campo>
                <Campo etiqueta={t('borrar_despues_de', 'Borrar después de')}><CampoFecha {...f('borrar_despues_de')} className={CLASE_INPUT} /></Campo>
                <Campo etiqueta={t('finalidad_rgpd', 'Finalidad')} ancho="sm:col-span-3"><input maxLength={255} {...f('finalidad_rgpd')} className={CLASE_INPUT} /></Campo>
                <Casilla etiqueta={t('confidencial', 'Confidencial (solo lo ven quienes gestionan)')} checked={form.confidencial} onChange={(v) => setForm((s) => ({ ...s, confidencial: v }))} />
                <Casilla etiqueta={t('es_empresario', 'Empresario o profesional (retención en locales)')} checked={form.es_empresario} onChange={(v) => setForm((s) => ({ ...s, es_empresario: v }))} />
              </fieldset>

              <Recuadro as="fieldset" className="space-y-4">
                <Casilla etiqueta={t('ficha_inquilino', 'Es inquilino, avalista u ocupante')} checked={Boolean(inq)} onChange={(v) => setInq(v ? { ...INQUILINO } : null)} />
              </Recuadro>

              <Recuadro as="fieldset" className="space-y-4">
                <Casilla etiqueta={t('ficha_proveedor', 'Es proveedor')} checked={Boolean(prov)} onChange={(v) => setProv(v ? { ...PROVEEDOR } : null)} />
                {prov && (
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Campo etiqueta={t('gremio', 'Gremio')}><input maxLength={50} {...fp('gremio')} className={CLASE_INPUT} /></Campo>
                    <Campo etiqueta={t('tipo_iva_defecto', 'IVA habitual (%)')}><input type="number" step="0.01" min="0" max="100" {...fp('tipo_iva_defecto')} className={CLASE_INPUT} /></Campo>
                    <Campo etiqueta={t('retencion_defecto', 'Retención habitual (%)')}><input type="number" step="0.01" min="0" max="100" {...fp('retencion_defecto')} className={CLASE_INPUT} /></Campo>
                    <Campo etiqueta={t('forma_pago', 'Forma de pago')}>
                      <select {...fp('forma_pago')} className={CLASE_INPUT}>
                        <option value="">—</option>
                        {FORMAS_PAGO.map((v) => <option key={v} value={v}>{t(`pago_${v.toLowerCase()}`, v)}</option>)}
                      </select>
                    </Campo>
                    <Campo etiqueta={t('dias_pago', 'Días de pago')}><input type="number" min="0" max="365" {...fp('dias_pago')} className={CLASE_INPUT} /></Campo>
                    <Campo etiqueta={t('iban_pago', 'IBAN de pago (si es otro)')}><input maxLength={40} value={prov.iban_pago ?? ''} onChange={(e) => setProv((s) => ({ ...s, iban_pago: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} /></Campo>
                  </div>
                )}
              </Recuadro>

              <Campo etiqueta={t('notas', 'Notas')}><textarea rows={8} maxLength={5000} {...f('notas')} className={`${CLASE_INPUT} min-h-[10rem] resize-y`} /></Campo>

              <div className="flex justify-end gap-3">
                <Button type="button" variant="secondary" onClick={() => setModal(null)}>{t('cancelar', 'Cancelar')}</Button>
                <Button type="submit" loading={guardando}>{t('guardar', 'Guardar')}</Button>
              </div>
            </form>

            {modal.tercero && (
              <Recuadro as="section" className="mt-6 space-y-3">
                <Rotulo>{t('bloque_documentos', 'Documentos')}</Rotulo>
                <DocumentosObjeto tabla="m_party" id={modal.tercero.id} />
              </Recuadro>
            )}
        </VentanaModal>
      )}

      {editarGrupos && esAdmin && (
        <VentanaModal ancho="max-w-lg" icono={<Users size={20} />} titulo={t('grupos_titulo', 'Grupos de contactos')} onCerrar={() => setEditarGrupos(false)}>
          <p className="mt-3 text-xs font-bold text-on-surface2">{t('grupos_ayuda', 'Cada contacto puede estar en uno o varios grupos. Solo los administradores pueden añadir, cambiar o quitar grupos.')}</p>
          <div className="mt-3"><AvisoError>{errorGrupos}</AvisoError></div>
          <ul className="mt-4 space-y-2">
            {grupos.map((g) => (
              <li key={g.id} className="flex items-center gap-2">
                {/* Letra del círculo (04/12/2026) */}
                <input defaultValue={letraDe(g)} maxLength={1} aria-label={t('grupo_letra', 'Letra del grupo')} title={t('grupo_letra', 'Letra del grupo')}
                  onBlur={(e) => cambiarLetra(g, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  className="h-8 w-8 shrink-0 rounded-full border border-white bg-navbar text-center text-sm font-black uppercase text-on-navbar" />
                <input defaultValue={g.nombre} maxLength={80} aria-label={t('grupo_nombre', 'Nombre del grupo')}
                  onBlur={(e) => renombrarGrupo(g, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                  className={`${CLASE_INPUT} flex-1`} />
                <span className="w-10 text-right text-xs font-black text-on-surface2">{g.terceros}</span>
                <button type="button" onClick={() => quitarGrupo(g)} disabled={g.terceros > 0}
                  aria-label={t('quitar', 'Quitar')} title={g.terceros > 0 ? t('grupo_en_uso', 'Este grupo tiene contactos: quítalos del grupo antes de borrarlo.') : t('quitar', 'Quitar')}
                  className="rounded p-1.5 transition-all hover:bg-surface-hover hover:text-on-surface-hover disabled:cursor-not-allowed disabled:opacity-30"><Trash2 size={14} /></button>
              </li>
            ))}
          </ul>
          <form onSubmit={anadirGrupo} className="mt-4 flex items-center gap-2">
            {/* Letra del círculo del grupo nuevo (04/12/2026): si se deja vacía, la inicial del nombre. */}
            <input value={nuevaLetra} onChange={(e) => setNuevaLetra(e.target.value.toUpperCase())} maxLength={1}
              placeholder={nuevoGrupo.trim().charAt(0).toUpperCase()} aria-label={t('grupo_letra', 'Letra del grupo')} title={t('grupo_letra', 'Letra del grupo')}
              className="h-8 w-8 shrink-0 rounded-full border border-white bg-navbar text-center text-sm font-black uppercase text-on-navbar placeholder:text-on-navbar placeholder:opacity-60" />
            <input value={nuevoGrupo} onChange={(e) => setNuevoGrupo(e.target.value)} maxLength={80} placeholder={t('grupo_nuevo', 'Nuevo grupo')} className={`${CLASE_INPUT} flex-1`} />
            <Button type="submit" size="sm" disabled={!nuevoGrupo.trim()}><Plus size={14} className="mr-1" />{t('anadir', 'Añadir')}</Button>
          </form>
          <div className="mt-5 flex justify-end">
            <Button type="button" variant="secondary" onClick={() => { setEditarGrupos(false); cargar(); }}>{t('cerrar', 'Cerrar')}</Button>
          </div>
        </VentanaModal>
      )}
    </div>
  );
}
