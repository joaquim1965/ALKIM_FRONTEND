/**
 * PropiedadesPage — Cartera → Propiedades (01/10/2026, Plan core inmobiliaria fase 1).
 *
 * Lista de propiedades de las entidades del usuario (la entidad activa filtra)
 * y ficha con pestañas: Datos · Espacios · Contratos · Compra · Mejoras · Titulares · Préstamos · Facturas · Documentos.
 * Sin UF (05/10/2026): los contratos van a la propiedad entera o a sus espacios.
 * Los espacios comunes se ven en el árbol pero no son alquilables.
 *
 *   /propiedades · /propiedades/tipos · /propiedades/:id
 *   /propiedades/:id/espacios[/:espacio]
 * Textos: s_dictionary, contextos «Propiedades», «TipoPropiedad», «TipoEspacio».
 */
import Toggle from '../../components/UI/Toggle';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParamUrl } from '../../hooks/useParamUrl';
import { useSearchParams } from 'react-router-dom';
import { Building, Copy, FileSignature, ChevronRight, CornerDownRight, Pencil, Trash2, Lock, FileText } from 'lucide-react';
import Button from '../../components/UI/Button';
import DataTable from '../../components/UI/DataTable';
import FichaConPestanas from '../../components/UI/FichaConPestanas';
import {
  CabeceraPagina, Panel, CabeceraPanel, Campo, Leyenda, Casilla, AvisoError, AvisoOk, SinDato,
  CLASE_INPUT, Recuadro, claseFila, BotonFila, BotonAnadir,
} from '../../components/UI/TemaPagina';
import DocumentosObjeto from '../../components/Documentos/DocumentosObjeto';
// Tipo principal de las facturas en la plantilla de propiedades (migración 2026.10.15d).
const GRUPO_FACTURAS = 'FACTURAS_PERIODICAS';
// Contratos → Documentos (16/10/2026): los PDF de los contratos, por años.
const GRUPO_CONTRATOS = 'CONTRATOS_ALQUILER';
import TitularesPestana from './TitularesPestana';
import PrestamosPestana from './PrestamosPestana';
import ContratosPestana from './ContratosPestana';
import ComunicacionesPestana from './ComunicacionesPestana';
import GarantiasPestana from './GarantiasPestana';
import ClavesPestana from './ClavesPestana';
import ComunidadPestana from './ComunidadPestana';
import GaleriaMultimedia, { GRUPO_MULTIMEDIA } from '../../components/Documentos/GaleriaMultimedia';
import { ordenArbol, subarbol } from '../../components/Documentos/ordenTipos';
import CompraPestana from './CompraPestana';
import ResumenCompra from './ResumenCompra';
import LecturaNotaSimple from './LecturaNotaSimple';
import LecturaCatastro, { CATEGORIAS_CATASTRO } from './LecturaCatastro';
import LecturaFactura, { DESTINO_DE_CATEGORIA } from './LecturaFactura';
import LecturaPrestamo from './LecturaPrestamo';
import LecturaContrato from './LecturaContrato';
import LecturaFacturaHacienda from './LecturaFacturaHacienda';
import HaciendaPestana from './HaciendaPestana';
import LecturaCompraventa from './LecturaCompraventa';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { useStore } from '../../hooks/useStore';
import { TIPOS_VIA, separarDireccion, pareceDireccionCompleta, abreviarDireccion, direccionCompleta, direccionCorta } from '../../utils/direccion';
import InputNumero from '../../components/UI/InputNumero';

const ESTADOS = ['EN_COMPRA', 'EN_REFORMA', 'DISPONIBLE', 'EN_EXPLOTACION', 'EN_VENTA', 'VENDIDA', 'BAJA'];
const VACIA = {
  entidad_gestora_id: '', codigo: '', nombre: '', tipo_id: '', ref_catastral: '', finca_registral: '', registro_propiedad: '',
  tipo_via: '', via: '', numero: '', escalera: '', planta: '', puerta: '', codigo_postal: '', municipio: '', provincia: '', pais: 'ES', direccion_corta: '',
  superficie_construida: '', superficie_util: '', anyo_construccion: '', valor_catastral: '', valor_catastral_construccion: '', anyo_valor_catastral: '',
  catastral_revisado: true, es_de_tercero: false, estado: 'DISPONIBLE', notas: '',
};
const ESPACIO_VACIO = { tipo_id: '', codigo: '', nombre: '', planta: '', puerta: '', ref_catastral: '', superficie_util: '', es_comun: false, coeficiente_reparto: '', renta_objetivo: '', orden: 0 };

async function pedir(url, opciones = {}) {
  const r = await apiFetch(url, { ...opciones, headers: authHeaders() });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.errors?.[0] ? `${b.errors[0].field ? `${b.errors[0].field}: ` : ''}${b.errors[0].message}` : (b.message || `Error ${r.status}`));
  return b;
}
const M2 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, useGrouping: 'always' });
const aplanar = (nodos, nivel = 0) => nodos.flatMap((n) => [{ ...n, nivel }, ...aplanar(n.hijos || [], nivel + 1)]);

export default function PropiedadesPage() {
  const { t } = useTmTr('Propiedades');
  const { t: tp } = useTmTr('TipoPropiedad');
  const { t: te } = useTmTr('TipoEspacio');
  const { t: td } = useTmTr('Documentos');
  const { can, user } = useStore();
  // Los roles 3 y 4 lo pueden todo en el backend aunque no tengan fila en xs_user_table.
  const puede = (tabla, nivel) => Number(user?.rol) >= 3 || can(tabla, nivel);
  const puedeEscribir = can('im_property', 'Write');
  const puedeTitulares = puede('x_property_owner', 'Write');
  const puedePrestamos = puede('ban_loan', 'Write');
  const veTitulares = puede('x_property_owner', 'Read');
  const vePrestamos = puede('ban_loan', 'Read');
  const veContratos = puede('im_contract', 'Read');
  const puedeContratos = puede('im_contract', 'Write');
  const puedeEspacios = can('im_space', 'Write');
  // Comunicaciones con los inquilinos (27/10/2026).
  const veComunicaciones = puede('im_communication', 'Read');
  const puedeComunicaciones = puede('im_communication', 'Write');
  const veGarantias = puede('im_equipment', 'Read');
  const puedeGarantias = puede('im_equipment', 'Write');
  const veClaves = puede('im_property_key', 'Read');       // Claves (30/10/2026)
  const puedeClaves = puede('im_property_key', 'Write');
  const veComunidad = puede('im_community_charge', 'Read');   // Cuotas y derramas (29/12/2026)
  const puedeComunidad = puede('im_community_charge', 'Write');

  const [propiedades, setPropiedades] = useState([]);
  const [tipos, setTipos] = useState({ propiedad: [], espacio: [] });
  const [entidades, setEntidades] = useState([]);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [bajas, setBajas] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const [ficha, setFicha] = useState(null);          // { id|null, datos, espacios }
  const [form, setForm] = useState(VACIA);
  const [guardando, setGuardando] = useState(false);
  const [copiada, setCopiada] = useState(false);
  // Cuenta asociada (19/12/2026): ban_account.propiedad_id. Se elige aquí y se guarda con «Guardar».
  const veCuentas = puede('ban_account', 'Read');
  const puedeCuentas = puedeEscribir && puede('ban_account', 'Write');
  const [cuentas, setCuentas] = useState([]); const [cuenta, setCuenta] = useState('');
  const [espacio, setEspacio] = useState(null);      // formulario de espacio { id|null, ...campos }
  const [docsEspacio, setDocsEspacio] = useState(null);
  const [pestanaEspacio, setPestanaEspacio] = useParamUrl('sub_espacio', 'datos');   // en la dirección (08/12/2026)
  // Sin UF (05/10/2026): contratos de la ficha abierta, para ver en Espacios
  // qué está alquilado y a quién; «Alquilar» abre Contratos con el espacio marcado.
  const [contratosFicha, setContratosFicha] = useState([]);
  const [pestanaFicha, setPestanaFicha] = useState(null);
  const [alquilar, setAlquilar] = useState(null);
  const [versionCompra, setVersionCompra] = useState(0);   // recarga el resumen de la compra
  const [versionPrestamos, setVersionPrestamos] = useState(0);   // recarga Préstamos tras leer una escritura
  const [versionContratos, setVersionContratos] = useState(0);   // recarga Contratos tras leer un contrato (16/10/2026)
  // Documentos recién subidos que se leen y se pasan a su formulario, uno detrás de otro (05-06/10/2026):
  // nota simple → ficha; facturas → Gastos de compra / Mejoras.
  const [porLeer, setPorLeer] = useState({ cola: [], hechos: 0 });
  // Documentos que se leen al subirlos (o con el botón «Leer datos» de su fila): docs_IA/NORMAS_DESARROLLO.md §12.
  // CONTRATO_ARRENDAMIENTO (16/10/2026): Contratos → Documentos → pasa a Contratos → Datos.
  // 27/11/2026: tipos creados a mano con otro código (Escritura de Compra, Hipoteca/Préstamo) se leen como los estándar.
  // «Hipoteca/Préstamo» agrupa FEIN, simulaciones, seguros…: solo con el botón de la fila, no al subirlos.
  const ALIAS_CATEGORIA = { ESCRITURA_DE_COMPRA: 'ESCRITURA_COMPRA', HIPOTECA_PRESTAMO: 'ESCRITURA_HIPOTECA' };
  // Catastro (01/12/2026): ficha catastral y certificados de valor catastral / de referencia (el IBI va por Facturas).
  const LEIBLES = ['NOTA_SIMPLE', 'ESCRITURA_COMPRA', 'ESCRITURA_DE_COMPRA', 'ESCRITURA_HIPOTECA', 'CONTRATO_ARRENDAMIENTO', ...CATEGORIAS_CATASTRO.filter((c) => c !== 'IBI'), ...Object.keys(DESTINO_DE_CATEGORIA)];
  const LEIBLES_FILA = [...LEIBLES, 'HIPOTECA_PRESTAMO'];
  const poner = (a) => setPorLeer((x) => ({ cola: [...x.cola, { ...a, categoria_codigo: ALIAS_CATEGORIA[a.categoria_codigo] || a.categoria_codigo }], hechos: x.cola.length ? x.hechos : 0 }));
  const encolar = (a) => { if (LEIBLES.includes(a.categoria_codigo)) poner(a); };
  const encolarFila = (a) => { if (LEIBLES_FILA.includes(a.categoria_codigo)) poner(a); };
  // Facturas (27/10/2026): TODA factura de la pestaña Facturas se lee para Hacienda al subirla
  // (y con «Datos para Hacienda» en su fila): LecturaFacturaHacienda → im_invoice.
  const [versionFacturas, setVersionFacturas] = useState(0);
  // Recibo del IBI (01/12/2026): después de sus datos para Hacienda, sus datos catastrales a la ficha.
  const encolarFactura = (a) => setPorLeer((x) => ({ cola: [...x.cola, { ...a, hacienda: true }, ...(a.categoria_codigo === 'IBI' ? [{ ...a, catastro: true }] : [])], hechos: x.cola.length ? x.hechos : 0 }));
  const siguiente = () => setPorLeer((x) => ({ cola: x.cola.slice(1), hechos: x.hechos + 1 }));
  const leyendo = porLeer.cola[0];
  const posicion = porLeer.hechos + porLeer.cola.length > 1 ? `${porLeer.hechos + 1} / ${porLeer.hechos + porLeer.cola.length}` : '';

  // Abrir una propiedad desde otra pantalla: ?id=N[&pestana=contratos]
  // (Cartera ▸ Contratos, 05/10/2026).
  const [params, setParams] = useSearchParams();
  const pestanaInicial = useRef(params.get('pestana') || null);
  const nombreTipoP = (c, n) => tp(c, n);
  const nombreTipoE = (c, n) => te(c, n);

  const cargar = useCallback(async () => {
    setCargando(true); setError('');
    try {
      const qs = new URLSearchParams({ ...(filtroEstado ? { estado: filtroEstado } : {}), ...(bajas ? { bajas: '1' } : {}) });
      setPropiedades((await pedir(`/propiedades?${qs}`)).data || []);
    } catch (e) { setError(e.message); }
    finally { setCargando(false); }
  }, [filtroEstado, bajas]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => {
    // Tipos y entidades se cargan por separado: si falla uno, el otro
    // desplegable no se queda vacío (04/10/2026).
    pedir('/propiedades/tipos')
      .then((r) => setTipos(r.data || { propiedad: [], espacio: [] }))
      .catch((e) => setError(`${t('error_tipos', 'Tipos de propiedad')}: ${e.message}`));
    pedir('/companies/mine')
      .then((r) => setEntidades((r.data || []).filter((e) => ['PROPIETARIO', 'ADMINISTRADOR'].includes(e.rol))))
      .catch((e) => setError(`${t('error_entidades', 'Entidades')}: ${e.message}`));
  }, []);

  // Total de documentos de cada pestaña (04/11/2026, petición del usuario): Documentos, Contratos,
  // Facturas y Multimedia. Mismo reparto que hacen esas pestañas con los grupos del catálogo.
  const [conteoDocs, setConteoDocs] = useState({});
  const cargarConteoDocs = useCallback(async (id) => {
    if (!id) { setConteoDocs({}); return; }
    try {
      const d = (await pedir(`/files/objeto/im_property/${id}`)).data;
      const tipos = ordenArbol(d.categorias || []);
      const codigosDe = (codigo) => {
        const raiz = tipos.find((c) => c.codigo === codigo);
        const ids = raiz ? subarbol(tipos, raiz.id) : new Set();
        return new Set(tipos.filter((c) => ids.has(Number(c.id))).map((c) => c.codigo));
      };
      const grupos = { contratos: codigosDe(GRUPO_CONTRATOS), facturas: codigosDe(GRUPO_FACTURAS), multimedia: codigosDe(GRUPO_MULTIMEDIA) };
      const n = { documentos: 0, contratos: 0, facturas: 0, multimedia: 0 };
      for (const a of d.archivos || []) {
        const g = Object.keys(grupos).find((k) => grupos[k].has(a.categoria_codigo));
        n[g || 'documentos'] += 1;
      }
      // Sin documentos no se pone número (igual que las demás pestañas).
      setConteoDocs(Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v || null])));
    } catch { setConteoDocs({}); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // El total se recalcula al abrir la ficha, al cambiar de pestaña y al subir o borrar documentos.
  useEffect(() => { cargarConteoDocs(ficha?.id); }, [ficha?.id, pestanaFicha, versionFacturas, cargarConteoDocs]); // eslint-disable-line react-hooks/exhaustive-deps
  const fichaIdRef = useRef(null);
  fichaIdRef.current = ficha?.id;
  useEffect(() => {
    const avisar = () => cargarConteoDocs(fichaIdRef.current);
    // Al mandar un documento a la papelera puede borrarse su contrato (05/11/2026): se recargan los contratos.
    const alCambiar = (e) => {
      avisar();
      if (e?.detail?.metodo === 'DELETE' && fichaIdRef.current) { cargarContratosRef.current?.(fichaIdRef.current); setVersionContratos((v) => v + 1); }
    };
    window.addEventListener('subidas-pendientes-cambiadas', avisar);
    window.addEventListener('documentos-cambiados', alCambiar);
    return () => { window.removeEventListener('subidas-pendientes-cambiadas', avisar); window.removeEventListener('documentos-cambiados', alCambiar); };
  }, [cargarConteoDocs]);

  const cargarContratosRef = useRef(null);
  const cargarContratos = async (id) => {
    if (!veContratos) return;
    try { setContratosFicha((await pedir(`/propiedades/${id}/contratos`)).data || []); } catch { setContratosFicha([]); }
  };
  cargarContratosRef.current = cargarContratos;
  /** Contrato en curso que alquila ese espacio (o la propiedad entera).
   *  04/11/2026 (petición del usuario): manda el campo «Finalizado». Un contrato no finalizado
   *  sigue ocupando aunque haya pasado su fecha fin (prórroga tácita); antes se miraba el estado
   *  y la fecha fin, y las habitaciones con el contrato vencido salían «Libre». */
  const contratoDeEspacio = (espacioId) => {
    const hoyTxt = new Date().toISOString().slice(0, 10);
    const enCurso = (c) => (c.en_curso !== undefined ? Number(c.en_curso) === 1   // 15/12/2026: último contrato sin fecha de salida
      : c.finalizado !== undefined ? Number(c.finalizado) !== 1
      : ['VIGENTE', 'PRORROGADO'].includes(c.estado));   // sin la columna (backend sin reiniciar)
    return contratosFicha.find((c) => enCurso(c) && c.fecha_inicio <= hoyTxt
      && (!c.espacios.length || c.espacios.some((e) => Number(e.espacio_id) === Number(espacioId))));
  };

  const recargarFicha = async (id) => {
    const d = (await pedir(`/propiedades/${id}`)).data;
    setFicha({ id, datos: d, espacios: d.espacios || [] });
    cargarContratos(id);
    return d;
  };

  const abrir = async (p = null) => {
    setError(''); setAviso(''); setEspacio(null); setDocsEspacio(null);
    if (!p) {
      setForm({ ...VACIA, entidad_gestora_id: entidades.length === 1 ? entidades[0].id : '', tipo_id: tipos.propiedad[0]?.id || '' });
      setFicha({ id: null, datos: null, espacios: [] });
      return;
    }
    try {
      const d = await recargarFicha(p.id);
      setForm(Object.fromEntries(Object.keys(VACIA).map((k) => [k, typeof VACIA[k] === 'boolean' ? Boolean(Number(d[k])) : (d[k] ?? '')])));
    } catch (e) { setError(e.message); }
  };

  // También si ya estás en esta pantalla (01/11/2026: la ruta del semáforo de subidas abre la
  // propiedad en la pestaña donde está el documento).
  // F5 (08/12/2026): la dirección guarda la ficha abierta y su pestaña (FichaConPestanas con `urlId`); solo se
  // abre si la ficha de la dirección no es la que ya está abierta.
  const fichaAbierta = useRef(null);
  fichaAbierta.current = ficha?.id || null;
  useEffect(() => {
    const id = Number(params.get('id'));
    if (!id || id === fichaAbierta.current) return;
    const pestana = params.get('pestana');
    if (pestana) { pestanaInicial.current = pestana; setPestanaFicha(pestana); }
    abrir({ id });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const abiertaId = ficha ? ficha.id : undefined;      // undefined = ninguna ficha, null = propiedad nueva
  const leerCuentas = useCallback(async (id) => {
    const { data } = await pedir('/propiedades/cuentas'); setCuentas(data);
    setCuenta(String(data.find((c) => id && c.propiedad_id === id)?.id || ''));
  }, []);
  useEffect(() => {
    if (abiertaId === undefined || !veCuentas) return;
    leerCuentas(abiertaId).catch((e) => setError(e.message));
  }, [abiertaId, veCuentas, leerCuentas]);
  /** Solo si ha cambiado. */
  const guardarCuenta = async (id) => {
    if (!puedeCuentas || cuenta === String(cuentas.find((c) => ficha.id && c.propiedad_id === ficha.id)?.id || '')) return;
    await pedir(`/propiedades/${id}/cuenta`, { method: 'PUT', body: JSON.stringify({ cuenta_id: cuenta || null }) }); await leerCuentas(id);
  };

  const guardar = async (ev) => {
    ev.preventDefault();
    setGuardando(true); setError('');
    try {
      if (ficha.id) {
        await pedir(`/propiedades/${ficha.id}`, { method: 'PUT', body: JSON.stringify(form) });
        await guardarCuenta(ficha.id);
        await recargarFicha(ficha.id);
        setAviso(t('guardada', 'Propiedad guardada.'));
      } else {
        const { data } = await pedir('/propiedades', { method: 'POST', body: JSON.stringify(form) });
        await guardarCuenta(data.id);
        await recargarFicha(data.id);
        setAviso(t('creada', 'Propiedad creada. Ya puedes añadir sus espacios y documentos.'));
      }
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setGuardando(false); }
  };

  const baja = async (p) => {
    // Con espacios no se puede borrar: primero hay que borrar los espacios (05/10/2026).
    if (Number(p.espacios)) {
      window.alert(t('baja_con_espacios', '«{nombre}» tiene {n} espacio(s). Bórralos primero en la pestaña Espacios de la propiedad.').replace('{nombre}', p.nombre).replace('{n}', p.espacios));
      return;
    }
    if (!window.confirm(t('confirmar_baja', '¿Dar de baja «{nombre}»? Se conserva su historia.').replace('{nombre}', p.nombre))) return;
    try { await pedir(`/propiedades/${p.id}`, { method: 'DELETE' }); await cargar(); } catch (e) { setError(e.message); }
  };

  // ── Espacios ──
  const nuevoEspacio = (padre = null) => {
    setError(''); setDocsEspacio(null); setPestanaEspacio('datos');
    // Tipo por defecto: Habitación (05/10/2026, petición del usuario).
    const tipo = tipos.espacio.find((x) => x.codigo === 'HABITACION') || tipos.espacio[0];
    setEspacio({ id: null, ...ESPACIO_VACIO, tipo_id: tipo?.id || '', es_comun: false });
  };
  const editarEspacio = (n) => {
    setError(''); setDocsEspacio(null); setPestanaEspacio('datos');
    setEspacio({ id: n.id, ...Object.fromEntries(Object.keys(ESPACIO_VACIO).map((k) => [k, typeof ESPACIO_VACIO[k] === 'boolean' ? Boolean(Number(n[k])) : (n[k] ?? '')])) });
  };
  const guardarEspacio = async (ev) => {
    ev.preventDefault();
    setGuardando(true); setError('');
    try {
      const { id, ...datos } = espacio;
      await pedir(`/propiedades/${ficha.id}/espacios${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(datos) });
      setEspacio(null);
      await recargarFicha(ficha.id);
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setGuardando(false); }
  };
  const borrarEspacio = async (n) => {
    if (!window.confirm(t('confirmar_borrar_espacio', '¿Borrar el espacio «{nombre}»?').replace('{nombre}', n.nombre))) return;
    setError('');
    try { await pedir(`/propiedades/${ficha.id}/espacios/${n.id}`, { method: 'DELETE' }); await recargarFicha(ficha.id); await cargar(); }
    catch (e) { setError(e.message); }
  };

  // Dirección escrita de una vez en «Calle» → se reparte en sus campos al
  // salir del campo, sin pisar lo que ya esté escrito (05/10/2026).
  const repartirDireccion = () => {
    if (!pareceDireccionCompleta(form.via)) return;
    const r = separarDireccion(form.via);
    if (!r?.numero) return;
    setForm((s) => {
      const n = { ...s, via: r.via };
      ['tipo_via', 'numero', 'escalera', 'planta', 'puerta'].forEach((k) => { if (r[k] && !s[k]) n[k] = r[k]; });
      return n;
    });
    setAviso(t('direccion_repartida', 'He repartido la dirección en sus campos. Revísala antes de guardar.'));
  };
  const f = (k) => ({ value: form[k] ?? '', onChange: (e) => setForm((s) => ({ ...s, [k]: e.target.value })) });
  const fe = (k) => ({ value: espacio?.[k] ?? '', onChange: (e) => setEspacio((s) => ({ ...s, [k]: e.target.value })) });
  const plano = aplanar(ficha?.espacios || []);
  // Contratos → Documentos (16/10/2026): primer nivel por espacio alquilable o la propiedad entera.
  const destinosContratos = useMemo(() => ({
    etiqueta: t('espacio', 'Espacio'),
    base: `${ficha?.datos?.nombre ? `${ficha.datos.nombre} · ` : ''}${t('propiedad_entera', 'Propiedad entera')}`,
    tabla: 'im_space',
    opciones: aplanar(ficha?.espacios || []).filter((e) => !Number(e.es_comun) && Number(e.activo ?? 1)).map((e) => ({ id: e.id, nombre: `${e.codigo} · ${e.nombre}` })),
  }), [ficha?.espacios, ficha?.datos?.nombre, t]);
  const admiteEspacios = Number(tipos.propiedad.find((x) => String(x.id) === String(form.tipo_id))?.admite_espacios ?? 1) === 1;

  const columnas = [
    // Orden (24/11/2026, petición del usuario): Nombre · Código · Dirección · C. postal · Población (Provincia). Sin «Tipo».
    { id: 'nombre', label: t('col_nombre', 'Nombre'), sortField: 'nombre', render: (x) => <span className="text-sm font-black tracking-tight">{x.nombre}{x.es_de_tercero ? ` · ${t('de_tercero', 'de un cliente')}` : ''}</span> },
    { id: 'codigo', label: t('col_codigo', 'Código'), sortField: 'codigo', render: (x) => <span className="font-mono text-xs font-black">{x.codigo}</span> },
    { id: 'direccion', label: t('col_direccion', 'Dirección'), render: (x) => direccionCorta(x) || <SinDato /> },
    { id: 'codigo_postal', label: t('col_cp', 'C. postal'), sortField: 'codigo_postal', render: (x) => (x.codigo_postal ? <span className="font-mono">{x.codigo_postal}</span> : <SinDato />) },
    { id: 'poblacion', label: t('col_poblacion', 'Población (Provincia)'), sortField: 'municipio',
      render: (x) => (x.municipio ? `${x.municipio}${x.provincia ? ` (${x.provincia})` : ''}` : (x.provincia ? `(${x.provincia})` : <SinDato />)) },
    { id: 'entidad', label: t('col_entidad', 'Entidad'), sortField: 'entidad_nombre', render: (x) => x.entidad_nombre },
    { id: 'estado', label: t('col_estado', 'Estado'), sortField: 'estado', render: (x) => t(`estado_${x.estado.toLowerCase()}`, x.estado) },
    { id: 'titulares', label: t('col_titulares', 'Titulares'), render: (x) => x.titulares || <SinDato /> },
    { id: 'espacios', label: t('col_espacios', 'Espacios'), sortField: 'espacios', render: (x) => <span className="font-mono">{x.espacios}</span> },
  ];

  const pestanaDatos = (
    <form onSubmit={guardar} className="space-y-6">
      <AvisoError>{error}</AvisoError>
      <AvisoOk>{aviso}</AvisoOk>
      <fieldset className="grid gap-4 rejilla-campos">
        <Leyenda>{t('bloque_identidad', 'Identificación')}</Leyenda>
        <Campo etiqueta={t('codigo', 'Código corto')}><input required maxLength={20} value={form.codigo} onChange={(e) => setForm((s) => ({ ...s, codigo: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('nombre', 'Nombre')} ancho="sm:col-span-2"><input required maxLength={150} {...f('nombre')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('tipo', 'Tipo')}>
          <select required {...f('tipo_id')} className={CLASE_INPUT} disabled={!puedeEscribir}>
            {tipos.propiedad.map((x) => <option key={x.id} value={x.id}>{nombreTipoP(x.codigo, x.nombre)}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={t('entidad_gestora', 'Entidad que la gestiona')}>
          <select required {...f('entidad_gestora_id')} className={CLASE_INPUT} disabled={!puedeEscribir}>
            <option value="">—</option>
            {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            {ficha?.datos && !entidades.some((e) => e.id === ficha.datos.entidad_gestora_id) && <option value={ficha.datos.entidad_gestora_id}>{ficha.datos.entidad_nombre}</option>}
          </select>
        </Campo>
        <Campo etiqueta={t('estado', 'Estado')}>
          <select {...f('estado')} className={CLASE_INPUT} disabled={!puedeEscribir}>
            {ESTADOS.map((v) => <option key={v} value={v}>{t(`estado_${v.toLowerCase()}`, v)}</option>)}
          </select>
        </Campo>
        <div className="flex items-end pb-2"><Casilla etiqueta={t('es_de_tercero', 'Es de un cliente (encargo)')} checked={form.es_de_tercero} onChange={(v) => setForm((s) => ({ ...s, es_de_tercero: v }))} /></div>
      </fieldset>

      <fieldset className="grid gap-4 rejilla-campos">
        <Leyenda>{t('bloque_direccion', 'Dirección')}</Leyenda>
        <Campo etiqueta={t('tipo_via', 'Tipo de vía')}>
          <select {...f('tipo_via')} className={CLASE_INPUT} disabled={!puedeEscribir}>
            <option value="">—</option>
            {TIPOS_VIA.map(([c, n]) => <option key={c} value={c}>{t(`via_${c}`, n)}</option>)}
          </select>
        </Campo>
        <Campo etiqueta={t('via', 'Calle')} ancho="sm:col-span-2"><input maxLength={150} {...f('via')} onBlur={repartirDireccion} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('numero', 'Número')}><input maxLength={10} {...f('numero')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('escalera', 'Escalera')}><input maxLength={10} {...f('escalera')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('planta', 'Planta')}><input maxLength={10} {...f('planta')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('puerta', 'Puerta')}><input maxLength={10} {...f('puerta')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('codigo_postal', 'Código postal')}><input maxLength={10} {...f('codigo_postal')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('municipio', 'Municipio')} ancho="sm:col-span-2"><input maxLength={100} {...f('municipio')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('provincia', 'Provincia')} ancho="sm:col-span-2"><input maxLength={100} {...f('provincia')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        {/* Dirección abreviada (05/10/2026): vacía = la automática, que se ve
            como sugerencia. La completa se monta sola y se puede copiar. */}
        <Campo etiqueta={t('direccion_corta', 'Dirección abreviada')} ancho="sm:col-span-2">
          <input maxLength={150} {...f('direccion_corta')} placeholder={abreviarDireccion(form)} className={CLASE_INPUT} disabled={!puedeEscribir}
            title={t('direccion_corta_ayuda', 'Para contratos y documentos. Si la dejas vacía se usa la automática.')} />
        </Campo>
        <Campo etiqueta={t('direccion_completa', 'Dirección completa')} ancho="sm:col-span-full">
          <div className="flex gap-2">
            <input readOnly value={direccionCompleta(form)} className={`${CLASE_INPUT} flex-1`} aria-readonly="true" />
            <BotonFila icono={<Copy size={15} />} titulo={copiada ? t('copiada', 'Copiada') : t('copiar', 'Copiar')}
              onClick={() => { navigator.clipboard?.writeText(`${direccionCorta(form)}\n${direccionCompleta(form)}`).then(() => { setCopiada(true); setTimeout(() => setCopiada(false), 1500); }); }} />
          </div>
        </Campo>
        <p className="text-xs font-bold sm:col-span-full">{t('direccion_corta_ayuda', 'Para contratos y documentos. Si la dejas vacía se usa la automática.')}</p>
        {veCuentas && (
          <Campo etiqueta={t('cuenta_asociada', 'Cuenta asociada')} ancho="sm:col-span-full">
            <select value={cuenta} onChange={(e) => setCuenta(e.target.value)} className={CLASE_INPUT} disabled={!puedeCuentas}>
              <option value="">{t('cuenta_ninguna', 'Ninguna')}</option>
              {cuentas.map((c) => {
                const deOtra = c.propiedad_id && c.propiedad_id !== ficha?.id;
                return <option key={c.id} value={c.id} disabled={Boolean(deOtra)}>{[c.alias, c.banco, c.iban.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')].filter(Boolean).join(' · ')}{deOtra ? ` (${t('cuenta_de', 'de')} ${c.propiedad})` : ''}</option>;
              })}
            </select>
          </Campo>
        )}
        {veCuentas && <p className="select-text text-xs font-bold sm:col-span-full">{t('cuenta_asociada_ayuda', 'Su IBAN se pone en los contratos. También la usan los extractos, las conciliaciones y el IRPF de esta propiedad.')}</p>}
      </fieldset>

      <fieldset className="grid gap-4 rejilla-campos">
        <Leyenda>{t('bloque_catastro', 'Catastro y registro')}</Leyenda>
        <Campo etiqueta={t('ref_catastral', 'Referencia catastral')} ancho="sm:col-span-2"><input maxLength={25} value={form.ref_catastral} onChange={(e) => setForm((s) => ({ ...s, ref_catastral: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('finca_registral', 'Finca registral')}><input maxLength={30} {...f('finca_registral')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('registro_propiedad', 'Registro de la propiedad')}><input maxLength={100} {...f('registro_propiedad')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('superficie_construida', 'Superficie construida (m²)')}><InputNumero {...f('superficie_construida')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('superficie_util', 'Superficie útil (m²)')}><InputNumero {...f('superficie_util')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('anyo_construccion', 'Año de construcción')}><input type="number" min="1500" max="2100" {...f('anyo_construccion')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <div />
        <Campo etiqueta={t('valor_catastral', 'Valor catastral (€)')}><InputNumero dec={2} {...f('valor_catastral')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <Campo etiqueta={t('valor_catastral_construccion', 'De construcción (€)')}><InputNumero dec={2} {...f('valor_catastral_construccion')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        {/* Suelo y % de construcción (01/12/2026): se calculan, no se escriben. Texto seleccionable para el lector de pantalla. */}
        {(() => {
          const vc = Number(form.valor_catastral); const vcc = Number(form.valor_catastral_construccion);
          const ok = vc > 0 && form.valor_catastral_construccion !== '' && vcc >= 0 && vcc <= vc;
          const euros = (n) => `${n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' })} €`;
          return (
            <>
              <Campo etiqueta={t('valor_catastral_suelo', 'Del suelo (€, calculado)')}><div className={`${CLASE_INPUT} font-mono`} aria-live="polite">{ok ? euros(Math.round((vc - vcc) * 100) / 100) : '—'}</div></Campo>
              <Campo etiqueta={t('pct_construccion', '% construcción (calculado)')}><div className={`${CLASE_INPUT} font-mono`} aria-live="polite">{ok ? `${(Math.round((vcc / vc) * 1e6) / 1e4).toLocaleString('es-ES', { maximumFractionDigits: 4 })} %` : '—'}</div></Campo>
            </>
          );
        })()}
        <Campo etiqueta={t('anyo_valor_catastral', 'Año del recibo IBI')}><input type="number" min="1990" max="2100" {...f('anyo_valor_catastral')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
        <div className="flex items-end pb-2 sm:col-span-2"><Casilla etiqueta={t('catastral_revisado', 'Valor catastral revisado (imputación 1,1 %)')} checked={form.catastral_revisado} onChange={(v) => setForm((s) => ({ ...s, catastral_revisado: v }))} /></div>
      </fieldset>

      <Campo etiqueta={t('notas', 'Notas')}><textarea rows={2} {...f('notas')} className={CLASE_INPUT} disabled={!puedeEscribir} /></Campo>
      {puedeEscribir && (
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" onClick={() => setFicha(null)}>{t('cerrar', 'Cerrar')}</Button>
          <Button type="submit" loading={guardando}>{t('guardar', 'Guardar')}</Button>
        </div>
      )}
    </form>
  );

  const pestanaEspacios = ficha?.id && (
    <div className="space-y-4">
      <AvisoError>{error}</AvisoError>
      {!admiteEspacios && <p className="text-sm font-bold">{t('no_admite_espacios', 'Este tipo de propiedad no se divide en espacios.')}</p>}
      {admiteEspacios && puedeEspacios && !espacio && (
        <BotonAnadir texto={t('nuevo_espacio', 'Añadir espacio')} onClick={() => nuevoEspacio()} pequeno />
      )}

      {espacio && (
        <Recuadro as="form" onSubmit={guardarEspacio} className="grid gap-3 rejilla-campos">
          <h3 className="font-black tracking-tight text-on-surface2 sm:col-span-full">{espacio.id ? t('editar_espacio', 'Editar espacio') : t('nuevo_espacio', 'Añadir espacio')}</h3>
          {/* Pestañas del formulario de espacio (05/10/2026): lo básico y «Otros datos». */}
          <div role="tablist" className="tab-bar flex gap-1 sm:col-span-full" aria-label={t('editar_espacio', 'Editar espacio')}>
            {[['datos', t('pestana_datos', 'Datos')], ['otros', t('otros_datos', 'Otros datos')]].map(([id, txt]) => (
              <button key={id} type="button" role="tab" aria-selected={pestanaEspacio === id} onClick={() => setPestanaEspacio(id)}
                className={`tab-base ${pestanaEspacio === id ? 'tab-active' : ''}`}>{txt}</button>
            ))}
          </div>
          {pestanaEspacio === 'datos' && (<>
          <Campo etiqueta={t('tipo_espacio', 'Tipo')}>
            <select required value={espacio.tipo_id} onChange={(e) => {
              setEspacio((s) => ({ ...s, tipo_id: e.target.value }));
            }} className={CLASE_INPUT}>
              {tipos.espacio.map((x) => <option key={x.id} value={x.id}>{nombreTipoE(x.codigo, x.nombre)}</option>)}
            </select>
          </Campo>
          <Campo etiqueta={t('codigo', 'Código corto')}><input required maxLength={20} value={espacio.codigo} onChange={(e) => setEspacio((s) => ({ ...s, codigo: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} /></Campo>
          <Campo etiqueta={t('nombre', 'Nombre')} ancho="sm:col-span-2"><input required maxLength={100} {...fe('nombre')} className={CLASE_INPUT} /></Campo>
          </>)}
          {pestanaEspacio === 'otros' && (<>
          {/* Zona común: Sí/No, primer campo de «Otros datos»; por defecto No (05/10/2026). */}
          {/* Interruptor en lugar de desplegable Sí/No (15/12/2026, norma del usuario). */}
          <div className="flex items-end pb-1">
            <Toggle checked={Boolean(espacio.es_comun)} onChange={(si) => setEspacio((s) => ({ ...s, es_comun: si }))}
              label={t('es_comun', 'Zona común (no se alquila; reparte gastos)')} />
          </div>
          <Campo etiqueta={t('superficie_util', 'Superficie útil (m²)')}><InputNumero {...fe('superficie_util')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('coeficiente_reparto', 'Coeficiente de reparto (%)')}><InputNumero {...fe('coeficiente_reparto')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('renta_objetivo', 'Renta objetivo (€/mes)')}><InputNumero dec={2} {...fe('renta_objetivo')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('planta', 'Planta')}><input maxLength={10} {...fe('planta')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('puerta', 'Puerta')}><input maxLength={10} {...fe('puerta')} className={CLASE_INPUT} /></Campo>
          <Campo etiqueta={t('ref_catastral', 'Referencia catastral')} ancho="sm:col-span-2"><input maxLength={25} value={espacio.ref_catastral} onChange={(e) => setEspacio((s) => ({ ...s, ref_catastral: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} /></Campo>
          </>)}
          <div className="flex justify-end gap-2 sm:col-span-full">
            <Button type="button" variant="secondary" onClick={() => setEspacio(null)}>{t('cancelar', 'Cancelar')}</Button>
            <Button type="submit" loading={guardando}>{t('guardar', 'Guardar')}</Button>
          </div>
        </Recuadro>
      )}

      {plano.length === 0
        ? <p className="text-sm font-bold">{t('sin_espacios', 'Todavía no tiene espacios. Si se alquila entera, no hace falta ninguno.')}</p>
        : (
          <ul className="overflow-hidden rounded-2xl border border-border" aria-label={t('arbol', 'Árbol de espacios')}>
            {plano.map((n, i) => (
              <li key={n.id} className={`flex flex-wrap items-center gap-2 px-3 py-2 ${claseFila(i)}`}>
                {/* Acciones a la izquierda, como en todas las listas */}
                <span className="flex shrink-0 items-center gap-0.5">
                  <BotonFila icono={<FileText size={15} />} titulo={t('documentos_espacio', 'Documentos del espacio')} onClick={() => setDocsEspacio(docsEspacio?.id === n.id ? null : n)} />
                  {puedeEspacios && <>
                    <BotonFila icono={<Pencil size={15} />} titulo={t('editar_espacio', 'Editar espacio')} onClick={() => editarEspacio(n)} />
                    <BotonFila icono={<Trash2 size={15} />} titulo={t('borrar_espacio', 'Borrar espacio')} onClick={() => borrarEspacio(n)} />
                  </>}
                </span>
                <span className="flex flex-wrap items-center gap-2" style={{ paddingLeft: `${n.nivel * 1.5}rem` }}>
                  {n.nivel > 0 ? <CornerDownRight size={14} /> : <ChevronRight size={14} />}
                  <span className="font-mono text-xs font-black">{n.codigo}</span>
                  <span className="text-sm font-black tracking-tight">{n.nombre}</span>
                  <span className="text-xs font-bold">· {nombreTipoE(n.tipo_codigo, n.tipo_nombre)}{n.superficie_util ? ` · ${M2.format(Number(n.superficie_util))} m²` : ''}</span>
                  {Number(n.es_comun) === 1 && <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 text-[11px] font-black uppercase tracking-widest"><Lock size={11} />{t('comun', 'común · no alquilable')}</span>}
                </span>
                {Number(n.es_comun) !== 1 && veContratos && (() => {
                  const c = contratoDeEspacio(n.id);
                  return c
                    ? <span className="ml-auto text-xs font-black">{t('alquilado_a', 'Alquilado a')} {c.partes.find((x) => x.rol === 'TITULAR')?.nombre || '—'} · {M2.format(Number(c.renta_mensual))} €/{t('mes', 'mes')}</span>
                    : (
                      <span className="ml-auto flex items-center gap-2">
                        <span className="text-xs font-black uppercase tracking-widest">{t('libre', 'Libre')}</span>
                        {puedeContratos && <BotonFila icono={<FileSignature size={15} />} texto={t('alquilar', 'Alquilar')} onClick={() => { setAlquilar([n.id]); setPestanaFicha('contratos'); }} />}
                      </span>
                    );
                })()}
              </li>
            ))}
          </ul>
        )}

      {docsEspacio && (
        <Recuadro as="section">
          <h3 className="mb-3 font-black tracking-tight text-on-surface2">{t('documentos_de', 'Documentos de {nombre}').replace('{nombre}', `${docsEspacio.codigo} · ${docsEspacio.nombre}`)}</h3>
          <DocumentosObjeto tabla="im_space" id={docsEspacio.id} soloLectura={!puedeEspacios} />
        </Recuadro>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <CabeceraPagina icono={<Building size={24} />} titulo={t('titulo', 'Propiedades')} subtitulo={t('subtitulo', 'Los inmuebles y sus espacios. Los contratos se hacen sobre la propiedad entera o sobre sus espacios.')}>
      </CabeceraPagina>

      {!ficha && <AvisoError>{error}</AvisoError>}

      <Panel className="overflow-hidden">
        <CabeceraPanel anadir={puedeEscribir ? { texto: t('nueva', 'Nueva propiedad'), onClick: () => abrir() } : null} icono={<Building size={20} />} titulo={t('titulo', 'Propiedades')}
          contador={`${propiedades.length} ${propiedades.length === 1 ? t('propiedad', 'propiedad') : t('propiedades', 'propiedades')}`}>
          <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)} className="input-base px-3 py-2 text-sm" aria-label={t('col_estado', 'Estado')}>
            <option value="">{t('todos_estados', 'Todos los estados')}</option>
            {ESTADOS.map((v) => <option key={v} value={v}>{t(`estado_${v.toLowerCase()}`, v)}</option>)}
          </select>
          <Casilla etiqueta={t('ver_bajas', 'Ver bajas')} checked={bajas} onChange={setBajas} />
        </CabeceraPanel>
        {cargando
          ? <div className="px-5 py-12 text-center text-xs font-bold uppercase tracking-widest text-on-surface2">{t('cargando', 'Cargando…')}</div>
          : (
            <div className="p-3">
              <DataTable
                columns={columnas} data={propiedades} keyField="id" rowsPerPage={15} tableId="propiedades" defaultSort={{ field: 'nombre', dir: 'asc' }}
                searchFn={(x, q) => `${x.codigo} ${x.nombre} ${x.via || ''} ${x.codigo_postal || ''} ${x.municipio || ''} ${x.provincia || ''} ${x.ref_catastral || ''}`.toLowerCase().includes(q)}
                onEdit={(x) => abrir(x)}
                onDelete={(x) => (puedeEscribir && Number(x.activo) ? baja(x) : null)}
                emptyMessage={t('vacio', 'Todavía no hay propiedades.')}
              />
            </div>
          )}
      </Panel>

      {ficha && (
        <FichaConPestanas
          titulo={ficha.datos ? `${ficha.datos.codigo} · ${ficha.datos.nombre}` : t('nueva', 'Nueva propiedad')}
          rastro={ficha.datos?.nombre || null}
          subtitulo={ficha.datos ? `${ficha.datos.entidad_nombre} · ${t(`estado_${String(ficha.datos.estado).toLowerCase()}`, ficha.datos.estado)}` : null}
          guardado={Boolean(ficha.id)}
          inicial={pestanaInicial.current || undefined}
          urlId={ficha.id || undefined}
          activa={pestanaFicha || undefined}
          onActiva={setPestanaFicha}
          etiquetaCerrar={t('cerrar', 'Cerrar')}
          onCerrar={() => { pestanaInicial.current = null; setPestanaFicha(null); setAlquilar(null); setContratosFicha([]); setFicha(null); setEspacio(null); setDocsEspacio(null); }}
          pestanas={[
            { id: 'datos', etiqueta: t('pestana_datos', 'Datos'), contenido: pestanaDatos },
            { id: 'espacios', etiqueta: t('pestana_espacios', 'Espacios'), contador: plano.length || null, requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: pestanaEspacios },
            ...(veComunicaciones ? [{ id: 'comunicaciones', etiqueta: t('pestana_comunicaciones', 'Comunicaciones'), requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <ComunicacionesPestana propiedadId={ficha.id} propiedadNombre={[ficha.datos?.codigo, ficha.datos?.nombre].filter(Boolean).join(' · ')} espacios={plano} contratos={contratosFicha} puedeEscribir={puedeComunicaciones} /> }] : []),
            { id: 'compra', etiqueta: t('pestana_compra', 'Compra'), requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <CompraPestana propiedadId={ficha.id} version={versionCompra} puedeEscribir={puedeEscribir} onCambio={() => setVersionCompra((v) => v + 1)} cabecera={<ResumenCompra propiedadId={ficha.id} version={versionCompra} puedeEscribir={puedeEscribir} />} /> },
            // Pestañas Mejoras y Garantías quitadas (15/12/2026, petición del usuario). Copia: _to_delete/2026-12-15.
            ...(veTitulares ? [{ id: 'titulares', etiqueta: t('pestana_titulares', 'Titulares'), requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <TitularesPestana propiedadId={ficha.id} puedeEscribir={puedeTitulares && !Number(ficha.datos?.es_de_tercero)} onCambio={cargar} /> }] : []),
            ...(vePrestamos ? [{ id: 'prestamos', etiqueta: t('pestana_prestamos', 'Préstamos'), requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <PrestamosPestana propiedadId={ficha.id} version={versionPrestamos} puedeEscribir={puedePrestamos} /> }] : []),
            // Cuotas y derramas de comunidad con sus plazos (29/12/2026, petición del usuario).
            ...(veComunidad ? [{ id: 'comunidad', etiqueta: t('pestana_comunidad', 'Comunidad'), requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <ComunidadPestana propiedadId={ficha.id} puedeEscribir={puedeComunidad} /> }] : []),
            // Resumen para la Renta por año (28/10/2026): de momento solo gastos.
            { id: 'hacienda', etiqueta: t('pestana_hacienda', 'Hacienda'), requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <HaciendaPestana propiedadId={ficha.id} propiedadNombre={[ficha.datos?.codigo, ficha.datos?.nombre].filter(Boolean).join(' · ')} puedeEscribir={puedeEscribir} version={versionFacturas} /> },
            // Pestañas Mejoras y Garantías quitadas (15/12/2026, petición del usuario). Copia: _to_delete/2026-12-15.
            ...(veClaves ? [{ id: 'claves', etiqueta: t('pestana_claves', 'Claves'), requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <ClavesPestana propiedadId={ficha.id} puedeEscribir={puedeClaves} /> }] : []),
            // Al final y en este orden (04/11/2026, petición del usuario): Documentos, Contratos, Facturas y
            // Multimedia, cada una con el total de documentos que tiene.
            { id: 'documentos', etiqueta: t('pestana_documentos', 'Documentos'), contador: conteoDocs.documentos, requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <DocumentosObjeto tabla="im_property" id={ficha.id} soloLectura={!puedeEscribir} onSubido={encolar} leibles={LEIBLES_FILA} onLeer={encolarFila} excluirGrupo={[GRUPO_FACTURAS, GRUPO_CONTRATOS, GRUPO_MULTIMEDIA]} avisoExcluido={`${td('facturas_en_pestana', 'Las facturas están en la pestaña «Facturas».')} ${td('contratos_en_pestana', 'Los contratos están en la pestaña «Contratos» → Documentos.')} ${td('fotos_en_pestana', 'Las fotos y vídeos están en la pestaña «Multimedia».')}`} /> },
            ...(veContratos ? [{ id: 'contratos', etiqueta: t('pestana_contratos', 'Contratos'), contador: contratosFicha.filter((c) => Number(c.finalizado) !== 1).length || null,   /* contratos vigentes = no finalizados (04/11/2026, petición del usuario) */ requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <ContratosPestana abrirContratoId={Number(params.get('contrato')) || null} propiedadId={ficha.id} propiedadNombre={ficha.datos?.nombre} espacios={plano} puedeEscribir={puedeContratos} preseleccion={alquilar} onPreseleccionUsada={() => setAlquilar(null)} onCambio={() => { cargarContratos(ficha.id); cargar(); }}
              version={versionContratos}
              documentos={<DocumentosObjeto tabla="im_property" id={ficha.id} soloLectura={!puedeEscribir} onSubido={encolar} leibles={LEIBLES_FILA} onLeer={encolarFila} grupo={GRUPO_CONTRATOS} porAnyo destinos={destinosContratos} />} /> }] : []),
            // Facturas (15/10/2026): los documentos del grupo FACTURAS, por años. En
            // Documentos ese grupo no sale (mismos archivos, otra vista).
            { id: 'facturas', etiqueta: t('pestana_facturas', 'Facturas'), contador: conteoDocs.facturas, requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <DocumentosObjeto version={versionFacturas} tabla="im_property" id={ficha.id} soloLectura={!puedeEscribir} onSubido={encolarFactura} leibles onLeer={encolarFactura} grupo={GRUPO_FACTURAS} porAnyo tipoHacienda /> },
            // Multimedia (29/10/2026): fotos y vídeos, una sola vez, con enlaces entre carpetas.
            { id: 'multimedia', etiqueta: t('pestana_multimedia', 'Multimedia'), contador: conteoDocs.multimedia, requiereGuardado: true, ayudaDesactivada: t('guarda_primero', 'Guarda primero la propiedad'), contenido: ficha.id && <GaleriaMultimedia propiedadId={ficha.id} puedeEscribir={puedeEscribir} /> },
          ]}
        />
      )}
      {leyendo && ficha?.id && leyendo.categoria_codigo === 'NOTA_SIMPLE' && (
        <LecturaNotaSimple
          key={leyendo.id}
          propiedadId={ficha.id}
          archivo={leyendo}
          posicion={posicion}
          onCerrar={siguiente}
          onAplicado={async (cambios) => {
            await recargarFicha(ficha.id);
            setForm((f) => ({ ...f, ...Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, v ?? ''])) }));
            setAviso(t('nota_aplicada', 'Datos de la nota simple guardados.'));
            cargar();
          }}
        />
      )}
      {leyendo && ficha?.id && !leyendo.hacienda && (leyendo.catastro || CATEGORIAS_CATASTRO.includes(leyendo.categoria_codigo)) && (
        <LecturaCatastro
          key={`catastro-${leyendo.id}`}
          propiedadId={ficha.id}
          archivo={leyendo}
          posicion={posicion}
          onCerrar={siguiente}
          onAplicado={async (cambios) => {
            await recargarFicha(ficha.id);
            setForm((f) => ({ ...f, ...Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, k === 'catastral_revisado' ? v === '1' || v === true : (v ?? '')])) }));
            setAviso(t('catastro_aplicado', 'Datos catastrales guardados.'));
            cargar();
          }}
        />
      )}
      {leyendo && ficha?.id && leyendo.categoria_codigo === 'ESCRITURA_COMPRA' && (
        <LecturaCompraventa
          key={leyendo.id}
          propiedadId={ficha.id}
          archivo={leyendo}
          posicion={posicion}
          onCerrar={siguiente}
          onAplicado={async (cambios) => {
            await recargarFicha(ficha.id);
            setForm((f) => ({ ...f, ...Object.fromEntries(Object.entries(cambios || {}).map(([k, v]) => [k, v ?? ''])) }));
            setVersionCompra((v) => v + 1);
            setAviso(t('cv_aplicada', 'Datos de la escritura de compraventa guardados.'));
            cargar();
          }}
        />
      )}
      {leyendo && ficha?.id && leyendo.categoria_codigo === 'ESCRITURA_HIPOTECA' && (
        <LecturaPrestamo
          key={leyendo.id}
          propiedadId={ficha.id}
          archivo={leyendo}
          posicion={posicion}
          onCerrar={siguiente}
          onAplicado={() => setVersionPrestamos((v) => v + 1)}
        />
      )}
      {leyendo && ficha?.id && leyendo.categoria_codigo === 'CONTRATO_ARRENDAMIENTO' && (
        <LecturaContrato
          key={leyendo.id}
          propiedadId={ficha.id}
          archivo={leyendo}
          posicion={posicion}
          espacios={plano}
          onCerrar={siguiente}
          onAplicado={() => { setVersionContratos((v) => v + 1); cargarContratos(ficha.id); cargar(); }}
        />
      )}
      {leyendo && ficha?.id && leyendo.hacienda && (
        <LecturaFacturaHacienda
          key={leyendo.id}
          propiedadId={ficha.id}
          archivo={leyendo}
          posicion={posicion}
          onCerrar={siguiente}
          onGuardado={() => setVersionFacturas((v) => v + 1)}
        />
      )}
      {leyendo && ficha?.id && !leyendo.hacienda && DESTINO_DE_CATEGORIA[leyendo.categoria_codigo] && (
        <LecturaFactura
          key={leyendo.id}
          propiedadId={ficha.id}
          archivo={leyendo}
          posicion={posicion}
          onCerrar={siguiente}
          onAplicado={() => setVersionCompra((v) => v + 1)}
        />
      )}
    </div>
  );
}
