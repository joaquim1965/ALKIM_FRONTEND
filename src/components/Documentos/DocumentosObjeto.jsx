/**
 * DocumentosObjeto — pestaña «Documentos» común (fase 0c, 30/09/2026).
 *
 * Plan core inmobiliaria §8.4. Se usa en la ficha de cualquier objeto que
 * admita documentos (entidad, socio, tercero; después propiedad, contrato…):
 *
 *   <DocumentosObjeto tabla="m_company" id={3} />
 *
 * Muestra lo que falta (categorías obligatorias sin archivo), los archivos por
 * categoría (propios y vinculados), y permite subir, descargar (enlace firmado
 * de 5 minutos), editar, vincular a otra entidad y mandar a la papelera.
 *
 * API: /files/objeto/:objeto/:id · POST /files · PATCH /files/:id ·
 *      GET /files/:id/descarga · POST|DELETE /files/:id/vinculos · DELETE /files/:id
 * Textos: s_dictionary, contexto «Documentos» y «CategoriaArchivo» (4 idiomas).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, Download, Trash2, Pencil, Plus, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, ScanText, Link2, Unlink, AlertTriangle, Lock, CheckCircle2, X, Eye, EyeOff, KeyRound, RotateCw, ArrowUp, ArrowDown, Star, FolderTree } from 'lucide-react';
import ZonaArchivos, { VentanaEmergente, carpetasDe, conRuta, rutaArchivo } from '../UI/ZonaArchivos';
import SelectLista from '../UI/SelectLista';
import { anchoLista } from '../../utils/anchoLista';
import TiposDocumento, { confirmarBorrarGrupo } from './TiposDocumento';
import { destinoIrpf, nombreCasillaIrpf } from '../../utils/casillasIrpf';
import CampoCasillaIrpf from './CampoCasillaIrpf';
import VisorOffice, { esOffice } from './VisorOffice';
import VisorFactura from './VisorFactura';
import { useStore } from '../../hooks/useStore';
import { ordenArbol, subarbol, NIVEL_MAXIMO } from './ordenTipos';
import Button from '../UI/Button';
import ExploradorDocumentos from './ExploradorDocumentos';
import Tooltip from '../UI/Tooltip';
import { apiFetch, authHeaders } from '../../services/api';
import { useTmTr } from '../../contexts/TmTrContext';
import { formatTamano, formatImporte, formatFechaDocumento } from '../../utils/format';
import { leerDocumentoIdentidad, leerDomicilio } from '../../utils/lectorDni';
import { normalizarImagen, LADO_DNI, LADO_A4 } from '../../utils/imagenes';
import { ventanaTrasError } from '../../utils/avisoVentana';
import { Campo, Casilla, AvisoError, AvisoOk, CLASE_INPUT, Recuadro, claseFila, BotonFila , BotonAnadir, VentanaModal } from '../UI/TemaPagina';
import CampoFecha from '../UI/CampoFecha';

const hoy = () => new Date().toISOString().slice(0, 10);
// Fecha AAAA-MM-DD en hora LOCAL (04/10/2026). El servidor manda las DATE como
// medianoche de Madrid en UTC («2029-10-10T22:00:00.000Z» = 11/10/2029): cortar
// el texto daba un día menos, y al guardar la fecha retrocedía un día cada vez.
const fecha = (v) => {
  if (!v) return '';
  const texto = String(v);
  if (!texto.includes('T')) return texto.slice(0, 10);
  const d = new Date(texto);
  if (Number.isNaN(d.getTime())) return texto.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const tamano = formatTamano;

/**
 * Tipo para Hacienda de las facturas (27/10/2026, petición del usuario). Con la prop
 * `tipoHacienda` (pestaña Facturas) sale un desplegable OBLIGATORIO al subir y al editar.
 * Se propone por el tipo de documento (o el de su rama) y se puede cambiar.
 */
export const TIPOS_HACIENDA = [
  ['NO_ADMITIDO', 'No se admite (multas, etc.)', 'Hacienda no lo admite como gasto.'],
  ['GASTO_CORRIENTE', 'Gasto corriente', 'Se aplica entero en el año.'],
  ['ELECTRODOMESTICO', 'Electrodomésticos', 'Se amortiza al 10 % anual.'],
  ['MEJORA', 'Ampliación o mejora', 'Suma al valor de adquisición y se amortiza al 3 % anual.'],
];
const HACIENDA_POR_TIPO = {
  FACT_GASTOS_ANYO: 'GASTO_CORRIENTE', REPARACION_Y_CONSERVACION: 'GASTO_CORRIENTE',
  FACT_VALOR_ADQUISICION: 'MEJORA', AMPLIACION_Y_MEJORAS: 'MEJORA', AMPLICION_Y_MEJORAS: 'MEJORA',
  MUEBLES_ELECTRODOMESTICOS: 'ELECTRODOMESTICO',
  NO_DEDUCIBLES: 'NO_ADMITIDO',   // «No computables» (04/11/2026): siempre «No se admite»
};

/**
 * Extensión del archivo al final de «Nombre del archivo», sin poder editarla (27/10/2026,
 * petición del usuario). Las fotos JPEG salen como .jpg (así se guardan al normalizarlas).
 */
function Extension({ ext, nombre }) {
  const e = String(ext || (/\.([^.]+)$/.exec(nombre || '') || [])[1] || '').toLowerCase().replace(/^jpeg$/, 'jpg');
  if (!e) return null;
  return (
    <span title={e} className="shrink-0 select-none rounded-lg border border-border bg-surface2 px-3 py-2 font-mono text-sm font-bold text-on-surface2">.{e}</span>
  );
}

async function pedir(url, opciones = {}) {
  let r;
  try {
    r = await apiFetch(url, { ...opciones, headers: authHeaders() });
  } catch (e) {
    // «Failed to fetch» (03/11/2026): la petición no llegó al servidor o se cortó por el camino.
    throw Object.assign(new Error('No se ha podido contactar con el servidor de ALKIM (la petición se ha cortado). Comprueba que el backend está en marcha y vuelve a intentarlo.'), { code: 'NETWORK', causa: e });
  }
  const b = await r.json().catch(() => ({}));
  if (!r.ok) { const err = new Error(b.errors?.[0]?.message || b.message || `Error ${r.status}`); err.code = b.code; throw err; }
  return b;
}


// Categorías que son el documento de identidad de una persona: al subirlas se
// piden (y se guardan en la ficha) el tipo, el número y la caducidad (04/10/2026).
const CATEGORIAS_IDENTIDAD = ['DNI', 'DNI_ANVERSO', 'DNI_REVERSO'];
const TIPOS_DOCUMENTO = ['DNI', 'NIE', 'PASAPORTE'];
// Nacionalidad de la MRZ (3 letras) → código de 2 letras de la ficha.
const PAIS_2 = { ESP: 'ES', FRA: 'FR', PRT: 'PT', ITA: 'IT', DEU: 'DE', D: 'DE', GBR: 'GB', AND: 'AD', NLD: 'NL', BEL: 'BE', CHE: 'CH', USA: 'US', ARG: 'AR', MAR: 'MA', ROU: 'RO', COL: 'CO', VEN: 'VE', ECU: 'EC', PER: 'PE', CHN: 'CN' };
// Lado largo máximo al normalizar: DNI y firma 1600 px; el resto, A4 a 300 ppp.
const LADO_PEQUENO = ['DNI', 'DNI_ANVERSO', 'DNI_REVERSO', 'FIRMA'];

// Nombre con el que se guarda el archivo (04/10/2026, aprobados por el usuario).
// {E} entidad · {S} socio · {F} fecha del documento · {A} ejercicio · {D} descripción.
// Sin plantilla (Sin clasificar…), se queda el nombre original del archivo.
const PLANTILLAS = {
  DNI_ANVERSO: 'DNI {E} Anverso', DNI_REVERSO: 'DNI {E} Reverso', FIRMA: 'Firma {E}', DNI: 'DNI {E}',
  NIF_ENTIDAD: 'NIF {E}', ESCRITURA_CONSTITUCION: 'Docs constitucion {E}', ESTATUTOS: 'Estatutos {E}',
  PACTO_SOCIOS: 'Pacto de socios {E}', ALTA_CENSAL: 'Alta M036 {E} {F}', TITULARIDAD_REAL: 'Titularidad real {E}',
  NOMBRAMIENTO_ADMIN: 'Nombramiento administradores {E} {F}', PODERES: 'Poderes {E} {F}',
  CERT_BANCARIO: 'Certificado bancario {E} {D}', CUENTAS_ANUALES: 'Cuentas anuales {E} {A}', ACTAS: 'Acta {E} {F}',
  CONTRATO_GESTORIA: 'Contrato gestoria {E}', ESCRITURA_PARTICIPACIONES: 'Participaciones {S} {E}',
  CERT_DIGITAL: 'Certificado digital {E}',
  DESIGNACION_REPRESENTANTES: 'Designacion representantes {E} {F}',
};
function nombrePropuesto(codigo, objeto, s) {
  const plantilla = PLANTILLAS[codigo];
  if (!plantilla || !objeto) return '';
  // DNI de un socio: «DNI {socio}», no el de la entidad.
  const entidad = objeto.socio ? objeto.entidad_nombre : objeto.nombre;
  const texto = (codigo === 'DNI' && objeto.socio ? 'DNI {S}' : plantilla)
    .replace('{E}', entidad || '').replace('{S}', objeto.socio || '')
    .replace('{F}', s.fecha_documento || '').replace('{A}', s.ejercicio || '').replace('{D}', s.descripcion || '');
  return texto.replace(/\s+/g, ' ').trim();
}

// Certificado digital (04/10/2026): el navegador a veces no da tipo a un .p12.
const esCertificado = (f) => /\.(p12|pfx|cer|crt)$/i.test(f?.name || '');
const esP12 = (f) => /\.(p12|pfx)$/i.test(f?.name || '');
const conTipo = (f) => conRuta(((g) => {
  if (/\.(p12|pfx)$/i.test(g.name) && g.type !== 'application/x-pkcs12') return new File([g], g.name, { type: 'application/x-pkcs12' });
  if (/\.(cer|crt)$/i.test(g.name) && g.type !== 'application/pkix-cert') return new File([g], g.name, { type: 'application/pkix-cert' });
  // .zip (06/10/2026): según el navegador llega como x-zip-compressed, octet-stream o sin tipo.
  if (/\.zip$/i.test(g.name) && g.type !== 'application/zip') return new File([g], g.name, { type: 'application/zip' });
  return g;
})(f), f);   // la ruta de la carpeta se conserva (09/10/2026)

// ── Subir una carpeta (09/10/2026, decisión del usuario) ──────────────────────
// La carpeta soltada pasa a ser un SUBTIPO del tipo marcado en la ventana (o un tipo
// principal si está marcado «Sin clasificar»), y cada subcarpeta un subtipo suyo, a
// cualquier profundidad (09/10/2026). Nombres en «Frase Con Texto» («BAÑO1 KAV» →
// «Baño1 Kav»). Si ya existe uno con ese nombre en ese sitio, se usa. Si la carpeta es
// más honda que el máximo de niveles, lo que sobra va delante del nombre («2025 - foto»).
const fraseConTexto = (texto) => String(texto || '').trim().toLowerCase().replace(/\s+/g, ' ')
  .replace(/(^|[\s(\-_.,/])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
/** Nombres de las carpetas de un archivo, en «Frase Con Texto» (null si viene suelto). */
function destinoCarpeta(f) {
  const partes = carpetasDe(f);
  return partes.length ? { partes: partes.map(fraseConTexto) } : null;
}

/** Campo de contraseña con el ojo para verla u ocultarla. */
function CampoContrasena({ valor, onCambio, etiquetaVer, etiquetaOcultar, ...resto }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="flex gap-2">
      <input type={ver ? 'text' : 'password'} value={valor} autoComplete="new-password" onChange={(e) => onCambio(e.target.value)} className={`${CLASE_INPUT} font-mono`} {...resto} />
      <button type="button" onClick={() => setVer((v) => !v)} aria-label={ver ? etiquetaOcultar : etiquetaVer} title={ver ? etiquetaOcultar : etiquetaVer}
        className="rounded-xl border border-border px-3 hover:bg-surface-hover hover:text-on-surface-hover">{ver ? <EyeOff size={18} /> : <Eye size={18} />}</button>
    </div>
  );
}

// Comparar sin tildes, mayúsculas ni signos («Romeo Comas» = «ROMEO COMAS»).
const igualTexto = (a, b) => String(a || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  === String(b || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Texto libre del reverso: menos fiable, se marca «revisar».
const REVISAR = ['domicilio', 'municipio', 'provincia'];

/**
 * @param ficha               (opcional) datos ACTUALES de la ficha abierta, para comparar.
 * @param onSubido            (opcional) recibe cada archivo recién subido (fila de s_files con categoria_codigo).
 * @param leibles / onLeer     (opcional) tipos que se pueden leer (nota simple, escrituras, facturas) y qué hacer
 *                             al pulsar «Leer datos» en la fila de uno ya subido (06/10/2026).
 *                            Lo usa la propiedad para leer la nota simple sola (05/10/2026).
 * @param onDatosDocumento    (opcional) recibe los datos leídos del DNI que el usuario
 *                            eligió: la ficha los muestra y se guardan con «Guardar».
 *                            Sin él, se guardan al subir (PATCH /companies/:id/documento).
 */
/*
 * 15/10/2026 (pestaña «Facturas» de la propiedad):
 * @param grupo         (opcional) código del tipo principal que se enseña SOLO (con sus subtipos).
 * @param excluirGrupo  (opcional) código (o lista de códigos, 16/10/2026) de los tipos principales que NO se enseñan aquí.
 * @param avisoExcluido (opcional) texto que se pone en lugar del grupo excluido.
 * @param destinos      (opcional, 16/10/2026) primer nivel de la lista y campo obligatorio al subir:
 *                      { etiqueta, base, tabla, opciones: [{ id, nombre }] }. Cada documento va al
 *                      objeto principal («base», p. ej. la propiedad) o a una opción (p. ej. un
 *                      espacio), que se guarda como vínculo (xs_file_relation). Contratos → Documentos.
 * @param porAnyo       (opcional) dentro de cada tipo, los documentos se agrupan por ejercicio
 *                      (plegable; abierto el año en curso), hay filtro de ejercicio y, al
 *                      subir sin ejercicio, se pone el año de la fecha del documento (o el actual).
 */
export default function DocumentosObjeto({ tabla, id, soloLectura = false, onDocumentoIdentidad, ficha = null, onDatosDocumento, onSubido, leibles = [], onLeer, grupo = null, excluirGrupo = null, avisoExcluido = '', porAnyo = false, destinos = null, tipoHacienda = false, haciendaPorDefecto = '', conRaiz = false, conEnlaces = true, version = 0 }) {
  const { t } = useTmTr('Documentos');
  const { t: tc } = useTmTr('CategoriaArchivo');
  const navegar = useNavigate();   // estrella de los documentos conciliados (23/12/2026)
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [retencion, setRetencion] = useState(null);
  const [visorFactura, setVisorFactura] = useState(null);
  const [verCasillas, setVerCasillas] = useState(false);   // ventana «C»: casillas IRPF (11/12/2026)
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [subida, setSubida] = useState(null);
  const [editandoTipos, setEditandoTipos] = useState(false);
  // Grupos y subgrupos plegados: no se ven sus documentos ni sus subgrupos (06/10/2026).
  // Se guardan POR USUARIO y por ficha en la base de datos (tabla s_user_estado, 09/10/2026):
  // al entrar se consultan y la pestaña se abre como la dejó ese usuario, en cualquier navegador.
  // API: GET / PUT /users/me/estado/:clave (BACKEND/controllers/estadoUsuarioController.js).
  const clavePlegados = `documentos.plegados.${tabla}.${id}`;
  const [plegados, setPlegados] = useState(() => new Set());
  // Orden de las facturas dentro de cada año (09/12/2026, petición del usuario): por nombre
  // o por total, pulsando el rótulo de la columna en la fila del año. Por defecto, nombre DESCENDENTE (25/12/2026,
  // petición del usuario: con «AAAA.MM …» delante, la factura más reciente arriba).
  const [ordenFacturas, setOrdenFacturas] = useState({ campo: 'nombre', asc: false });
  const cambiarOrden = (campo) => setOrdenFacturas((o) => (o.campo === campo ? { campo, asc: !o.asc } : { campo, asc: campo !== 'nombre' }));
  const ordenarFacturas = (lista) => {
    if (!tipoHacienda) return lista;
    const nombre = (a) => String((a.es_enlace && a.enlace_nombre) || a.nombre_original || '');
    const total = (a) => (Number(a.con_datos_factura) === 1 && a.factura_total != null ? Number(a.factura_total) : -1);
    const signo = ordenFacturas.asc ? 1 : -1;
    return [...lista].sort((a, b) => signo * (ordenFacturas.campo === 'total'
      ? (total(a) - total(b)) || nombre(a).localeCompare(nombre(b), undefined, { numeric: true, sensitivity: 'base' })
      : nombre(a).localeCompare(nombre(b), undefined, { numeric: true, sensitivity: 'base' })));
  };
  const plegadosLeidos = useRef(false);   // no se guarda nada hasta haber leído lo guardado
  useEffect(() => {
    let vivo = true;
    plegadosLeidos.current = false;
    pedir(`/users/me/estado/${encodeURIComponent(clavePlegados)}`)
      .then((r) => { if (vivo && Array.isArray(r.data?.valor)) setPlegados(new Set(r.data.valor)); })
      .catch(() => { /* sin estado guardado: todo desplegado */ })
      .finally(() => { if (vivo) plegadosLeidos.current = true; });
    return () => { vivo = false; };
  }, [clavePlegados]);
  useEffect(() => {
    if (!plegadosLeidos.current) return undefined;
    // Medio segundo de espera: varios clics seguidos se guardan de una vez.
    const temporizador = setTimeout(() => {
      pedir(`/users/me/estado/${encodeURIComponent(clavePlegados)}`, { method: 'PUT', body: JSON.stringify({ valor: [...plegados] }) }).catch(() => {});
    }, 500);
    return () => clearTimeout(temporizador);
  }, [plegados, clavePlegados]);
  const [filtroTipo, setFiltroTipo] = useState('');   // '' = todos los grupos   // lápiz de «Tipos de documentos»          // formulario de subida
  const [edicion, setEdicion] = useState(null);        // { archivo, campos }
  // Edición rápida de un grupo de año (02/11/2026): ejercicio y sufijo de todos sus documentos.
  const [lote, setLote] = useState(null);              // { titulo, archivos, ejercicio, sufijo, quitarSufijo }
  const [vinculo, setVinculo] = useState(null);        // { archivo, entidad_id }
  // Enlace a otro tipo (19/11/2026): { archivo, categoria_id, nombre } al crear; con enlace_id, cambiar su nombre.
  const [enlace, setEnlace] = useState(null);
  const [entidades, setEntidades] = useState([]);

  const nombreCat = (c) => tc(c.codigo || c.categoria_codigo, c.nombre || c.categoria_nombre);
  // Propiedades sin «Obligatorio» (09/10/2026, petición del usuario): ni casilla, ni columna,
  // ni el «*» de los tipos, ni el aviso «⚠ falta». La migración 2026.10.09zb los deja todos en No.
  const sinObligatorio = tabla === 'im_property';
  const obl = (c) => (!sinObligatorio && Number(c.obligatorio) ? ' *' : '');

  // Lista estable de excluidos: un array nuevo en cada render no debe recargar la lista.
  const claveExcluidos = [].concat(excluirGrupo || []).join(',');
  const excluidos = claveExcluidos ? claveExcluidos.split(',') : [];
  const cargar = useCallback(async () => {
    setError('');
    try {
      // Tipos en el orden del catálogo, cada subtipo bajo su tipo (06/10/2026).
      // conEnlaces (30/10/2026, Multimedia): también las fotos enlazadas en cada carpeta, como filas de enlace.
      const d = (await pedir(`/files/objeto/${tabla}/${id}${conEnlaces ? '?enlaces=1' : ''}`)).data;
      let categorias = ordenArbol(d.categorias || []);
      // Enlaces a otros tipos (19/11/2026): hacen falta TODOS los tipos y enlaces, también los que esta vista no enseña.
      const categoriasTodas = categorias;
      const enlacesTodos = d.enlaces || [];
      let archivos = [...(d.archivos || []), ...(conEnlaces ? d.enlaces || [] : [])];
      // Solo un grupo, o todo menos un grupo (15/10/2026): mismos documentos, otra vista.
      // Varios excluidos (16/10/2026): Documentos no enseña ni FACTURAS ni CONTRATOS.
      if (!grupo && excluidos.length) {
        const ids = new Set();
        for (const codigo of excluidos) {
          const raiz = categorias.find((c) => c.codigo === codigo);
          if (raiz) subarbol(categorias, raiz.id).forEach((x) => ids.add(x));
        }
        const fuera = new Set(categorias.filter((c) => ids.has(Number(c.id))).map((c) => c.codigo));
        categorias = ordenArbol(categorias.filter((c) => !ids.has(Number(c.id))));
        archivos = archivos.filter((a) => !fuera.has(a.categoria_codigo));
      } else if (grupo) {
        const clave = grupo;
        const raiz = categorias.find((c) => c.codigo === clave);
        const ids = raiz ? subarbol(categorias, raiz.id) : new Set();
        const dentro = (c) => ids.has(Number(c.id));
        const codigosDentro = new Set(categorias.filter(dentro).map((c) => c.codigo));
        // Con `grupo`, la raíz no se enseña: sus hijos salen como grupos principales (15/10/2026).
        // conRaiz (30/10/2026, Multimedia): la raíz SÍ se enseña, con sus carpetas debajo.
        categorias = ordenArbol(categorias.filter((c) => (grupo ? dentro(c) && (conRaiz || c.codigo !== grupo) : !dentro(c))));
        archivos = archivos.filter((a) => codigosDentro.has(a.categoria_codigo) === Boolean(grupo));
      }
      setDatos({ ...d, categorias, archivos, categoriasTodas, enlacesTodos });
    }
    catch (e) { setError(e.message); }
  }, [tabla, id, grupo, claveExcluidos, conRaiz, conEnlaces]); // eslint-disable-line react-hooks/exhaustive-deps
  // `version` (09/12/2026, petición del usuario): cuando la pantalla de fuera cambia algo (p. ej. al
  // guardar los datos de una factura leída), sube `version` y aquí se recarga la lista SIN
  // desmontar el componente: los años abiertos, el orden y la posición se conservan. Antes la
  // pestaña Facturas se remontaba con `key` y volvía con todos los años cerrados.
  useEffect(() => { cargar(); }, [cargar, version]);
  // Botón «Recargar» (15/10/2026): vuelve a pedir la lista sin recargar la
  // página; se conservan el tipo elegido, lo plegado y la posición.
  // También vuelve a pedir los textos (nombres de los tipos), por si se han
  // creado o renombrado tipos en otra pantalla (15/10/2026).
  const { fetchLanguage, language } = useStore();
  const [recargando, setRecargando] = useState(false);
  const recargar = async () => {
    setRecargando(true);
    try { await Promise.all([cargar(), fetchLanguage?.(language)]); } finally { setRecargando(false); }
  };
  const [visor, setVisor] = useState(null);   // archivo Word/Excel abierto en el visor

  // Años (solo con `porAnyo`, 15/10/2026). `ejercicio` es el dato que manda:
  // no se reconstruye desde la fecha porque, al borrarlo, Contratos volvía a
  // mostrar el mismo año y parecía que no se había eliminado.
  const anyoDe = (a) => String(a.ejercicio || 'sin');
  const sufijoDe = (a) => String(a.sufijo || '').trim().toUpperCase();
  const periodoYSufijo = (a) => {
    const ejercicio = a.ejercicio ? String(a.ejercicio) : '';
    const sufijo = sufijoDe(a);
    if (!ejercicio && !sufijo) return '';
    const periodo = ejercicio || t('sin_anyo', 'Sin año');
    return `${t('ejercicio', 'Ejercicio')} ${periodo}${sufijo ? `-${sufijo}` : ''}`;
  };
  const anyoActual = String(new Date().getFullYear());
  const [filtroAnyo, setFiltroAnyo] = useState('');
  const [anyosCambiados, setAnyosCambiados] = useState(() => new Set());   // los que difieren de su estado por defecto
  // Abierto de entrada (02/01/2027, petición del usuario): el año elegido en «Ejercicio» o, sin elegir, el actual.
  // «Expandir todos» y cambiar de ejercicio vuelven a ese estado en todas las carpetas.
  const anyoDeEntrada = filtroAnyo || anyoActual;
  const anyoAbierto = (codigo, y) => (String(y).split('|')[0] === anyoDeEntrada) !== anyosCambiados.has(`${codigo}|${y}`);
  const plegarAnyo = (codigo, y) => setAnyosCambiados((s) => {
    const n = new Set(s); const k = `${codigo}|${y}`;
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });

  // Destino de un documento (con `destinos`): la opción con la que está vinculado, o 'base'.
  const idsDestino = new Set((destinos?.opciones || []).map((o) => Number(o.id)));
  const destinoDe = (a) => {
    if (!destinos) return 'base';
    const v = (a.vinculos || []).find((x) => x.objeto_tabla === destinos.tabla && idsDestino.has(Number(x.objeto_id)));
    return v ? String(v.objeto_id) : 'base';
  };
  const vinculoDestino = (a) => (a.vinculos || []).filter((x) => x.objeto_tabla === destinos?.tabla && idsDestino.has(Number(x.objeto_id)));
  /** Grupos por tipo y árbol de tipos de una lista de documentos (16/10/2026: también por destino). */
  const construir = (lista) => {
    const porCategoria = construirGrupos(lista);
    return { porCategoria, arbol: construirArbol(porCategoria) };
  };
  const construirGrupos = (lista) => {
    const grupos = new Map();
    for (const a of lista) {
      if (porAnyo && filtroAnyo && anyoDe(a) !== filtroAnyo) continue;
      const k = a.categoria_codigo || 'SIN_CLASIFICAR';
      if (!grupos.has(k)) grupos.set(k, { codigo: k, nombre: a.categoria_nombre, archivos: [] });
      grupos.get(k).archivos.push(a);
    }
    // Multimedia (03/11/2026, petición del usuario): las fotos y vídeos, por nombre ascendente
    // (FOTO001, FOTO002…), igual que en la vista Galería. El resto, por fecha (como viene).
    if (grupo === 'FOTOS') {
      for (const g of grupos.values()) g.archivos.sort((a, b) => String(a.nombre_original).localeCompare(String(b.nombre_original), 'es', { numeric: true }));
    }
    // Mismo orden que «Tipos de documentos» (arrastrando filas); los subtipos, sangrados.
    const pos = new Map((datos?.categorias || []).map((c, i) => [c.codigo, i]));
    return [...grupos.values()]
      .map((g) => ({ ...g, nivel: datos?.categorias?.find((c) => c.codigo === g.codigo)?.nivel || 0 }))
      .sort((a, b) => (pos.get(a.codigo) ?? Infinity) - (pos.get(b.codigo) ?? Infinity));
  };
  // Grupos con sus subgrupos, a cualquier profundidad (09/10/2026; antes un solo nivel).
  // Un grupo sale si tiene documentos él o algo de lo que cuelga de él; la flecha de su
  // cabecera pliega o despliega sus documentos y todo lo que tiene debajo.
  // Cada fila: { g (grupo con sus archivos), nivel, total (documentos suyos y de debajo), tieneHijos }.
  const construirArbol = (porCategoria) => {
    const cats = datos?.categorias || [];
    const porCodigo = new Map(porCategoria.map((g) => [g.codigo, g]));
    const total = new Map();
    for (const c of [...cats].reverse()) {     // de abajo arriba: los hijos ya están sumados
      const propios = porCodigo.get(c.codigo)?.archivos.length || 0;
      const deHijos = cats.filter((h) => h.padre_id != null && Number(h.padre_id) === Number(c.id)).reduce((n, h) => n + (total.get(h.codigo) || 0), 0);
      total.set(c.codigo, propios + deHijos);
    }
    let filas = cats.filter((c) => total.get(c.codigo) > 0).map((c) => ({
      g: porCodigo.get(c.codigo) || { codigo: c.codigo, nombre: c.nombre, archivos: [] },
      id: c.id, nivel: c.nivel || 0, total: total.get(c.codigo),
      tieneHijos: cats.some((h) => h.padre_id != null && Number(h.padre_id) === Number(c.id) && total.get(h.codigo) > 0),
    }));
    const enCatalogo = new Set(cats.map((c) => c.codigo));
    for (const g of porCategoria) if (!enCatalogo.has(g.codigo)) filas.push({ g, id: null, nivel: 0, total: g.archivos.length, tieneHijos: false });   // de otro catálogo
    if (!filtroTipo) return filas;
    const raiz = filas.find((f) => f.g.codigo === filtroTipo);
    if (!raiz) return [];
    const ids = raiz.id != null ? subarbol(cats, raiz.id) : new Set();
    return filas.filter((f) => f === raiz || ids.has(Number(f.id))).map((f) => ({ ...f, nivel: f.nivel - raiz.nivel }));
  };
  const { porCategoria, arbol } = useMemo(() => construir(datos?.archivos || []), [datos, porAnyo, filtroAnyo, filtroTipo]); // eslint-disable-line react-hooks/exhaustive-deps
  // Con `destinos`: un bloque por destino (la base primero y luego las opciones en su orden), solo los que tienen documentos.
  const bloques = useMemo(() => {
    if (!destinos) return null;
    const orden = [{ id: 'base', nombre: destinos.base }, ...destinos.opciones.map((o) => ({ id: String(o.id), nombre: o.nombre }))];
    return orden.map((d) => ({ ...d, ...construir((datos?.archivos || []).filter((a) => destinoDe(a) === d.id)) }))
      .filter((b) => b.porCategoria.length);
  }, [datos, porAnyo, filtroAnyo, filtroTipo, destinos]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lo plegado esconde todo lo que tiene debajo (más nivel, hasta volver a su nivel).
  // `pre` (16/10/2026): con destinos, lo plegado es de cada bloque («12|CONTRATO_ARRENDAMIENTO»).
  const visiblesDe = (lista, pre = '') => {
    const salida = [];
    for (let k = 0, tapa = null; k < lista.length; k += 1) {
      const f = lista[k];
      if (tapa != null && f.nivel > tapa) continue;
      tapa = plegados.has(pre + f.g.codigo) ? f.nivel : null;
      salida.push(f);
    }
    return salida;
  };
  const plegar = (codigo) => setPlegados((p) => { const n = new Set(p); if (n.has(codigo)) n.delete(codigo); else n.add(codigo); return n; });
  // «Ir a la carpeta» (23/12/2026, petición del usuario): al elegir una carpeta o subcarpeta se cierran todas las demás
  // y queda abierta solo la elegida (con las carpetas de las que cuelga, para que se vea). '' = todas abiertas.
  const [carpetaVista, setCarpetaVista] = useState('');
  // «Navegar» (24/12/2026, petición del usuario): explorador de carpetas, como el de «Mover», para ir directamente a una.
  const [navegando, setNavegando] = useState(false);
  const irDesdeExplorador = (d) => {
    setNavegando(false);
    if (d.tabla === tabla && Number(d.id) === Number(id)) {
      const c = (datos?.categorias || []).find((k) => Number(k.id) === Number(d.carpeta));
      if (c) irACarpeta(c.codigo);
      return;
    }
    // Otra ficha: se abre su pestaña de documentos.
    if (d.tabla === 'im_property') navegar(`/cartera/propiedades?id=${d.id}&pestana=documentos`);
  };
  const irACarpeta = (codigo) => {
    setCarpetaVista(codigo);
    if (!codigo) { setPlegados(new Set()); return; }
    const i = arbol.findIndex((f) => f.g.codigo === codigo);
    if (i < 0) return;
    const abiertas = new Set([codigo]);
    for (let k = i - 1, nivel = arbol[i].nivel; k >= 0 && nivel > 0; k -= 1) {
      if (arbol[k].nivel < nivel) { abiertas.add(arbol[k].g.codigo); nivel = arbol[k].nivel; }
    }
    setPlegados(new Set(arbol.map((f) => f.g.codigo).filter((c) => !abiertas.has(c))));
    setTimeout(() => document.querySelector(`[data-carpeta="${CSS.escape(codigo)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
  };
  const sangria = (c) => (c?.nivel ? `${'\u00A0\u00A0\u00A0'.repeat(c.nivel)}↳ ` : '');

  const nuevaSubida = (categoria = null, destino = null) => {
    setAviso(''); setError('');
    const c = categoria || datos?.categorias?.[0];
    const d = datos?.objeto?.documento;
    setSubida({
      destino: destino || '',   // con `destinos`: '' sin elegir (obligatorio) · 'base' · id de la opción
      ficheros: [], categoria_id: c?.id || '', fecha_documento: '', ejercicio: '', sufijo: '', fecha_caducidad: fecha(d?.fecha_caducidad_doc),
      confidencial: Boolean(Number(c?.confidencial)), descripcion: '', detalles: [],
      doc: { tipo_documento: d?.tipo_documento || 'DNI', nif: d?.nif || '', fecha_caducidad_doc: fecha(d?.fecha_caducidad_doc) },
    });
  };
  // Cada archivo lleva SU tipo y SU nombre (04/10/2026): anverso y reverso del
  // DNI se suben juntos y cada uno sale con su nombre. El nombre es el
  // propuesto por el tipo, salvo que el usuario lo cambie.
  const categoria = (id) => datos?.categorias.find((x) => String(x.id) === String(id));
  // Autorizaciones de imagen de los vídeos testimonio (03/12/2026, petición del usuario): un vídeo
  // (MARKETING_VIDEO) se sube y se guarda con al menos una autorización (MARKETING_AUTORIZACION).
  const esVideoCat = (id) => categoria(id)?.codigo === 'MARKETING_VIDEO';
  const autorizacionesDisponibles = (datos?.archivos || []).filter((x) => x.categoria_codigo === 'MARKETING_AUTORIZACION' && x.principal);
  const esVideoSubida = (s) => Boolean(s) && (esVideoCat(s.categoria_id) || s.ficheros.some((_, i) => esVideoCat(s.detalles?.[i]?.categoria_id)));
  /** Casillas para elegir las autorizaciones de un vídeo (texto seleccionable para el lector de pantalla). */
  const listaAutorizaciones = (elegidas, onCambio) => (
    <fieldset className="space-y-2 rounded-2xl border border-border p-3">
      <legend className="px-2 text-[11px] font-black uppercase tracking-widest">{t('autorizaciones_video', 'Autorizaciones de imagen de este vídeo (al menos una)')}</legend>
      {autorizacionesDisponibles.length ? autorizacionesDisponibles.map((x) => (
        <Casilla key={x.id} etiqueta={x.nombre_original} checked={elegidas.includes(x.id)}
          onChange={(v) => onCambio(v ? [...elegidas, x.id] : elegidas.filter((id) => id !== x.id))} />
      )) : <p className="select-text text-sm font-bold">{t('sin_autorizaciones', 'Sube primero la autorización de imagen firmada (tipo «Autorizaciones»): sin ella no se puede subir el vídeo.')}</p>}
    </fieldset>
  );
  /** «Compra › Vendedor docs»: el tipo y los que tiene encima, traducidos (02/11/2026). */
  const rutaTipo = (g) => {
    const nombres = [];
    let c = (g?.id != null && categoria(g.id)) || g;
    for (let n = 0; c && n < 12; n += 1) {
      nombres.unshift(nombreCat(c));
      c = c.padre_id != null ? categoria(c.padre_id) : null;
    }
    return nombres.join(' › ');
  };
  // Tipo para Hacienda propuesto: el del tipo o el del primero de su rama que lo tenga.
  const haciendaDe = (id) => {
    let c = categoria(id);
    for (let n = 0; c && n < 12; n += 1) {
      if (HACIENDA_POR_TIPO[c.codigo]) return HACIENDA_POR_TIPO[c.codigo];
      c = c.padre_id != null ? categoria(c.padre_id) : null;
    }
    // Facturas generales de una entidad (22/12/2026): cualquier carpeta suya es gasto corriente (`haciendaPorDefecto`).
    return id != null && id !== '' ? haciendaPorDefecto : '';
  };
  const nombreHacienda = (v) => t(`hacienda_${v}`, (TIPOS_HACIENDA.find(([k]) => k === v) || [null, v])[1]);
  const ayudaHacienda = (v) => t(`hacienda_ayuda_${v}`, (TIPOS_HACIENDA.find(([k]) => k === v) || [])[2] || '');
  // Valor de un archivo de la subida: el elegido a mano o el propuesto por su tipo (o el de la carpeta base).
  // Desde el 09/12/2026 el tipo lo define siempre la carpeta (no hay elección a mano).
  const haciendaDeDetalle = (det, sub) => haciendaDe(det?.carpeta ? baseCarpetas(sub)?.id : (det?.categoria_id ?? sub.categoria_id)) || '';
  /** ¿El tipo `id` es `ancestro` o cuelga de él (en cualquier nivel)? (24/11/2026) */
  const estaDentroDe = (id, ancestro) => {
    let c = categoria(id);
    for (let n = 0; c && n < 12; n += 1) {
      if (String(c.id) === String(ancestro)) return true;
      c = c.padre_id != null ? categoria(c.padre_id) : null;
    }
    return false;
  };
  const idDeCodigo = (codigo) => datos?.categorias.find((x) => x.codigo === codigo)?.id;
  const nombreDe = (d, s) => (d.nombreManual ? d.nombre.trim() : nombrePropuesto(categoria(d.categoria_id)?.codigo, datos?.objeto, s));
  /** Tipo que parece por el nombre del archivo (solo se propone): «Nota simple…» → Nota simple; «Factura…», «Fra…», «Tasación…» → Valor de adquisición. */
  const tipoPorNombre = (nombre = '') => {
    if (/nota[\s_.-]*simple/i.test(nombre)) return idDeCodigo('NOTA_SIMPLE') || null;
    if (/hipotec|pr[eé]stamo|prestec|pr[eé]stec|\bfein\b/i.test(nombre)) return idDeCodigo('ESCRITURA_HIPOTECA') || null;
    if (/factura|\bfra\b|tasaci|taxaci/i.test(nombre)) return idDeCodigo('FACT_VALOR_ADQUISICION') || idDeCodigo('FACTURA_COMPRA') || null;
    // Contratos de alquiler (16/10/2026): solo si ese tipo está en la lista (Contratos → Documentos).
    if (/contrat|arrendam|alquiler|lloguer/i.test(nombre)) return idDeCodigo('CONTRATO_ARRENDAMIENTO') || null;
    return null;
  };
  /** Detalles por archivo al cambiar la lista: se conservan los que ya había. */
  const detallesPara = (ficheros, s) => ficheros.map((_, i) => {
    if (s.detalles?.[i]) return s.detalles[i];
    // De una carpeta: el tipo y el subtipo salen de la carpeta (se crean al subir si no existen).
    const carpeta = destinoCarpeta(ficheros[i]);
    if (carpeta) return { carpeta, categoria_id: '', nombre: '', nombreManual: false };
    const base = categoria(s.categoria_id)?.codigo;
    // Dos archivos de DNI: el primero anverso, el segundo reverso.
    let cat = s.categoria_id;
    if (esCertificado(ficheros[i]) && idDeCodigo('CERT_DIGITAL')) return { categoria_id: idDeCodigo('CERT_DIGITAL'), nombre: '', nombreManual: false, contrasena: '' };
    if (['DNI_ANVERSO', 'DNI_REVERSO'].includes(base) && ficheros.length > 1 && i < 2) cat = idDeCodigo(i === 0 ? 'DNI_ANVERSO' : 'DNI_REVERSO') || cat;
    // Por el nombre del archivo NO se cambia el tipo: se PREGUNTA (06/10/2026, petición del usuario; por defecto No).
    // Plantillas (26/10/2026, petición del usuario): si el nombre lleva «plantilla», no se
    // propone cambiar de grupo (no sale el aviso amarillo «¿Cambia a grupo…?»).
    const plantilla = /plantilla/i.test(ficheros[i].name);
    return { categoria_id: cat, nombre: '', nombreManual: false, sugerida: plantilla ? null : tipoPorNombre(ficheros[i].name) };
  });
  // ¿Alguno de los archivos es el DNI de una persona?
  const esIdentidad = (s) => Boolean(datos?.objeto?.documento)
    && (s?.detalles || [{ categoria_id: s?.categoria_id }]).some((d) => CATEGORIAS_IDENTIDAD.includes(categoria(d.categoria_id)?.codigo));
  // ── Lectura del DNI (04/10/2026) ──────────────────────────────────────
  // Al soltar imágenes de DNI de una persona, el navegador lee las líneas «<<<»:
  // la que las tiene es el REVERSO, la otra el ANVERSO. De esas líneas salen
  // tipo, número, caducidad, nacimiento y nacionalidad; si chocan con lo que ya
  // tiene la ficha, se pregunta (decidido con el usuario).
  const leidos = useRef(new WeakMap());
  const fichaDoc = datos?.objeto?.documento ? { ...datos.objeto.documento, ...(ficha || {}) } : null;
  const ETIQUETAS_DOC = {
    razon_social: t('nombre_completo', 'Nombre y apellidos'),
    tipo_documento: t('tipo_documento', 'Tipo de documento'), nif: t('numero_documento', 'Nº de documento'),
    fecha_caducidad_doc: t('fecha_caducidad', 'Caduca el'), fecha_nacimiento: t('fecha_nacimiento', 'Fecha de nacimiento'),
    nacionalidad: t('nacionalidad', 'Nacionalidad'), domicilio: t('domicilio', 'Dirección'), municipio: t('municipio', 'Municipio'),
    provincia: t('provincia', 'Provincia'), pais: t('pais', 'País'),
  };
  const verValor = (k, v) => (v && k.startsWith('fecha') ? formatFechaDocumento(v) : (v || '—'));
  /**
   * Recalcula tipos de archivo y la tabla «Datos del documento» a partir de lo leído.
   * Marcado de salida: lo que la ficha tiene vacío. Lo que choca o es igual, sin marcar.
   */
  const aplicarLecturas = (s) => {
    const rev = idDeCodigo('DNI_REVERSO'); const anv = idDeCodigo('DNI_ANVERSO');
    const entradas = s.ficheros.map((f) => leidos.current.get(f) || null);
    const lect = entradas.map((e) => e?.resultado || null);
    const hayReverso = lect.some((r) => r?.valida || r?.pareceReverso);
    const detalles = s.detalles.map((d, i) => {
      if (d.categoriaManual || !CATEGORIAS_IDENTIDAD.includes(categoria(d.categoria_id)?.codigo) || !lect[i] || !hayReverso) return d;
      return { ...d, categoria_id: (lect[i].valida || lect[i].pareceReverso) ? (rev || d.categoria_id) : (anv || d.categoria_id) };
    });
    const mrz = lect.find((r) => r?.valida) || null;
    const dom = entradas.find((e) => e?.domicilio && Object.keys(e.domicilio).length)?.domicilio || {};
    if (!mrz && !dom.domicilio) return { ...s, detalles, mrz: null, filas: [] };
    const leido = {
      ...(mrz ? {
        razon_social: [mrz.nombre, mrz.apellidos].filter(Boolean).join(' ') || null,
        tipo_documento: mrz.tipo_documento, nif: mrz.numero || null, fecha_caducidad_doc: mrz.caducidad,
        fecha_nacimiento: mrz.nacimiento, nacionalidad: PAIS_2[mrz.nacionalidad] || null,
        pais: mrz.pais === 'ESP' && mrz.tipo_documento === 'DNI' ? 'ES' : null,
      } : {}),
      domicilio: dom.domicilio || null, municipio: dom.municipio || null, provincia: dom.provincia || null,
    };
    const usar = { ...(s.usar || {}) };
    const filas = Object.entries(leido).filter(([, v]) => v).map(([k, v]) => {
      const enFicha = fichaDoc?.[k] ? (k.startsWith('fecha') ? fecha(fichaDoc[k]) : fichaDoc[k]) : '';
      const igual = enFicha && igualTexto(enFicha, v);
      // El domicilio (texto libre) nunca va marcado de salida: hay que revisarlo.
      if (usar[k] === undefined) usar[k] = !enFicha && !REVISAR.includes(k);
      return { campo: k, ficha: enFicha, leido: v, igual, distinto: Boolean(enFicha) && !igual, revisar: REVISAR.includes(k) };
    });
    return { ...s, detalles, mrz, filas, usar };
  };
  // Lanza la lectura de las imágenes nuevas que vayan como DNI de una persona.
  useEffect(() => {
    if (!subida || !fichaDoc) return;
    subida.ficheros.forEach((f, i) => {
      const cod = categoria(subida.detalles[i]?.categoria_id)?.codigo;
      if (!CATEGORIAS_IDENTIDAD.includes(cod) || leidos.current.has(f) || !/^image\//.test(f.type)) return;
      const entrada = { estado: 'leyendo', resultado: null, domicilio: null };
      leidos.current.set(f, entrada);
      setSubida((x) => (x ? { ...x, version: (x.version || 0) + 1 } : x));
      leerDocumentoIdentidad(f)
        .then(async (r) => {
          entrada.resultado = r;
          entrada.estado = r.valida || r.pareceReverso ? 'reverso' : 'anverso';
          // En el reverso, además, el domicilio (texto libre).
          if (entrada.estado === 'reverso') {
            entrada.estado = 'domicilio';
            setSubida((x) => (x ? aplicarLecturas(x) : x));
            try { entrada.domicilio = await leerDomicilio(f); } catch { entrada.domicilio = {}; }
            entrada.estado = 'reverso';
          }
        })
        .catch(() => { entrada.estado = 'error'; })
        .finally(() => setSubida((x) => (x ? aplicarLecturas(x) : x)));
    });
  }, [subida?.ficheros, subida?.detalles, fichaDoc?.nif]); // eslint-disable-line react-hooks/exhaustive-deps
  const leyendo = (s) => s.ficheros.some((f) => ['leyendo', 'domicilio'].includes(leidos.current.get(f)?.estado));
  /** Datos que pasan a la ficha: los marcados de la tabla, o lo escrito a mano si no se leyó nada. */
  const cambiosFicha = (s) => {
    if (s.filas?.length) return Object.fromEntries(s.filas.filter((f) => s.usar?.[f.campo] && !f.igual).map((f) => [f.campo, f.leido]));
    if (!esIdentidad(s)) return {};
    return Object.fromEntries(Object.entries({ tipo_documento: s.doc.tipo_documento, nif: s.doc.nif.trim(), fecha_caducidad_doc: s.doc.fecha_caducidad_doc })
      .filter(([k, v]) => v && !igualTexto(v, k.startsWith('fecha') ? fecha(fichaDoc?.[k]) : fichaDoc?.[k])));
  };

  // ── Certificado digital: leerlo antes de subir (titular, NIF, caducidad) ──
  const leerCertificado = async (i) => {
    const f = subida.ficheros[i]; const det = subida.detalles[i] || {};
    const poner = (c) => setSubida((x) => { const detalles = [...x.detalles]; detalles[i] = { ...detalles[i], ...c }; return { ...x, detalles }; });
    poner({ leyendoCert: true, cert: null, certError: '' });
    try {
      const fd = new FormData(); fd.append('archivo', f); if (det.contrasena) fd.append('contrasena', det.contrasena);
      poner({ leyendoCert: false, cert: (await pedir('/files/certificado/leer', { method: 'POST', body: fd })).data });
    } catch (e) { poner({ leyendoCert: false, certError: e.message }); }
  };
  // Un .cer/.crt no lleva contraseña: se lee en cuanto se añade.
  useEffect(() => {
    if (!subida) return;
    subida.ficheros.forEach((f, i) => {
      const d = subida.detalles[i];
      if (d && categoria(d.categoria_id)?.codigo === 'CERT_DIGITAL' && !esP12(f) && !d.cert && !d.certError && !d.leyendoCert) leerCertificado(i);
    });
  }, [subida?.ficheros, subida?.detalles]); // eslint-disable-line react-hooks/exhaustive-deps
  const certPendiente = (s) => s.ficheros.some((f, i) => categoria(s.detalles[i]?.categoria_id)?.codigo === 'CERT_DIGITAL' && !s.detalles[i]?.cert);

  // Ajustes del TIPO desde la ventana de subida (08/10/2026, petición del usuario):
  // obligatorio, confidencial, caduca y meses de aviso. Se guardan al momento en
  // el tipo (PUT /files/categorias/:id) y valen para todos los documentos de ese tipo.
  const [guardandoTipo, setGuardandoTipo] = useState(false);
  const cambiarTipo = async (c, cambios) => {
    if (!c || c.codigo === 'SIN_CLASIFICAR') return;
    const nuevo = {
      obligatorio: Boolean(Number(c.obligatorio)), confidencial: Boolean(Number(c.confidencial)),
      caduca: Boolean(Number(c.caduca)), meses_aviso: c.meses_aviso || 2, ...cambios,
    };
    setGuardandoTipo(true); setError('');
    try {
      await pedir(`/files/categorias/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...nuevo, nombre: c.nombre || nombreCat(c), objeto_tabla: tabla, condicion: c.condicion || null }),
      });
      if (cambios.confidencial) setSubida((x) => (x ? { ...x, confidencial: true } : x));
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setGuardandoTipo(false); }
  };
  // Caducado: fecha de caducidad anterior a hoy (hora local).
  const caducado = (a) => Boolean(a.fecha_caducidad) && fecha(a.fecha_caducidad) < fecha(new Date().toISOString());

  const algunaCaduca = (s) => (s?.detalles || []).some((d) => Number(categoria(d.categoria_id)?.caduca) === 1 && !CATEGORIAS_IDENTIDAD.includes(categoria(d.categoria_id)?.codigo));

  /**
   * Tipos y subtipos de las carpetas: busca los que ya existen (mismo nombre, sin
   * mirar mayúsculas ni tildes) y crea los que falten, dejando cada subcarpeta como
   * subtipo de su carpeta. Devuelve { 'Tipo' | 'Tipo|Subtipo' → id }.
   */
  // Tipo bajo el que se cuelgan las carpetas: el marcado en la ventana (null = como tipos principales).
  const baseCarpetas = (s) => { const c = categoria(s?.categoria_id); return c && c.codigo !== 'SIN_CLASIFICAR' ? c : null; };

  /**
   * Tipos de las carpetas: busca los que ya existen (mismo nombre en el mismo sitio, sin
   * mirar mayúsculas ni tildes) y crea los que falten, cada uno dentro del de su carpeta
   * madre y la primera dentro del tipo marcado. Devuelve, por archivo, { id, sobra }:
   * el tipo donde va y las carpetas que no caben por el máximo de niveles.
   */
  const asegurarCarpetas = async (detalles, base) => {
    const porArchivo = new Map();
    if (!detalles.some((d) => d?.carpeta)) return porArchivo;
    const leer = async () => (await pedir(`/files/categorias?objeto=${encodeURIComponent(tabla)}`)).data.filter((c) => c.codigo !== 'SIN_CLASIFICAR');
    let cats = await leer();
    const nivelBase = base ? (ordenArbol(cats).find((c) => Number(c.id) === Number(base.id))?.nivel ?? 0) : -1;
    const caben = NIVEL_MAXIMO - nivelBase;   // carpetas que se pueden convertir en tipos
    const buscar = (nombre, padre) => cats.find((c) => (padre == null ? c.padre_id == null : Number(c.padre_id) === Number(padre))
      && (igualTexto(c.nombre, nombre) || igualTexto(nombreCat(c), nombre)));
    const crear = async (nombre) => (await pedir('/files/categorias', { method: 'POST', body: JSON.stringify({ nombre, objeto_tabla: tabla }) })).data.id;
    const nuevos = new Map();   // id nuevo → id de su padre
    const hechos = new Map();   // ruta → id
    for (const [i, d] of detalles.entries()) {
      if (!d?.carpeta) continue;
      let padre = base ? Number(base.id) : null; let ruta = String(padre);
      const usar = d.carpeta.partes.slice(0, caben);
      for (const nombre of usar) {
        ruta += `|${nombre}`;
        let id = hechos.get(ruta) ?? buscar(nombre, padre)?.id;
        if (id == null) { id = await crear(nombre); cats.push({ id, nombre, padre_id: padre }); nuevos.set(Number(id), padre); } // eslint-disable-line no-await-in-loop
        hechos.set(ruta, id);
        padre = Number(id);
      }
      porArchivo.set(i, { id: padre, sobra: d.carpeta.partes.slice(caben) });
    }
    if (nuevos.size) {
      // Cada tipo nuevo, dentro del de su carpeta madre (al final de los que ya tenía).
      cats = (await leer()).map((c) => (nuevos.has(Number(c.id)) ? { ...c, padre_id: nuevos.get(Number(c.id)) } : c));
      const lista = ordenArbol(cats);
      await pedir('/files/categorias/orden', { method: 'PUT', body: JSON.stringify({ objeto_tabla: tabla, tipos: lista.map((c) => ({ id: c.id, padre_id: c.padre_id })) }) });
    }
    return porArchivo;
  };

  const subir = async (ev) => {
    ev.preventDefault();
    if (!subida.ficheros.length) return setError(t('falta_fichero', 'Elige al menos un archivo.'));
    if (destinos && !subida.destino) return setError(t('falta_destino', 'Indica a qué va: {e} o {b}.').replace('{e}', destinos.etiqueta.toLowerCase()).replace('{b}', destinos.base));
    if (tipoHacienda) {
      const faltan = subida.ficheros.filter((f, i) => !haciendaDeDetalle(subida.detalles[i] || { categoria_id: subida.categoria_id }, subida)).map((f) => f.name);
      if (faltan.length) return setError(t('falta_tipo_hacienda', 'Elige una carpeta con tipo para Hacienda para: {n}.').replace('{n}', faltan.join(', ')));
    }
    // Periodo y fecha (04/11/2026, petición del usuario): si el ejercicio no es el año de la fecha
    // del documento, se avisa; pulsando «Subir» otra vez se sube igualmente.
    {
      const anyoFecha = String(subida.fecha_documento || '').slice(0, 4);
      const ej = String(subida.ejercicio || '').trim();
      if (ej && anyoFecha && ej !== anyoFecha && subida.periodoAvisado !== `${ej}|${anyoFecha}`) {
        setSubida((s) => ({ ...s, periodoAvisado: `${ej}|${anyoFecha}` }));
        return setError(t('periodo_no_coincide', 'El ejercicio ({e}) no coincide con el año de la fecha del documento ({a}). Corrígelo o pulsa «Subir» otra vez para subirlo igualmente.').replace('{e}', ej).replace('{a}', anyoFecha));
      }
    }
    if (esVideoSubida(subida) && !(subida.autorizaciones || []).length) return setError(t('falta_autorizacion', 'Elige al menos una autorización de imagen para el vídeo.'));
    setOcupado(true); setError('');
    const subidos = [];
    const repetidos = []; // ya subidos antes (misma huella, 29/10/2026): se saltan y se avisa al final
    let diferidos = 0;    // guardados en el PC porque R2 no responde (subida diferida, 01/11/2026)
    let heics = 0;        // fotos HEIC convertidas a JPG en el servidor (03/11/2026)
    const avisosServidor = [];   // p. ej. «No computables» corregido a «No se admite» (04/11/2026)
    // Un archivo con error ya no para a los demás (19/11/2026, petición del usuario): se sube el
    // resto y los que fallan se quedan en la ventana, con su motivo, para reintentar.
    const fallidos = [];         // [{ i, mensaje }]
    try {
      const deCarpeta = await asegurarCarpetas(subida.detalles, baseCarpetas(subida));
      for (const [i, fichero] of subida.ficheros.entries()) {
        try { // eslint-disable-line no-await-in-loop
        const base = subida.detalles[i] || { categoria_id: subida.categoria_id, nombreManual: false, nombre: '' };
        // De una carpeta: su tipo; si la carpeta era más honda que el máximo, lo que sobra va delante del nombre.
        const destino = base.carpeta ? deCarpeta.get(i) : null;
        const det = destino
          ? { ...base, categoria_id: destino.id, ...(destino.sobra.length ? { nombre: `${destino.sobra.join(' - ')} - ${fichero.name.replace(/\.[^.]+$/, '')}`.slice(0, 190), nombreManual: true } : {}) }
          : base;
        // ¿Se puede leer el archivo? (03/11/2026): si el navegador no puede (p. ej. una foto que solo
        // está en iCloud/OneDrive y no descargada, o que ha cambiado después de elegirla), la subida
        // fallaba con un «Failed to fetch» sin decir cuál. Ahora se dice el archivo y el motivo.
        try { await fichero.slice(0, 1).arrayBuffer(); } catch {
          throw new Error(t('no_se_lee', 'No se puede leer «{n}» del ordenador. Si está en iCloud, OneDrive o Google Drive, descárgalo antes (o cópialo a una carpeta normal) y vuelve a elegirlo.').replace('{n}', fichero.name));
        }
        const esDni = CATEGORIAS_IDENTIDAD.includes(categoria(det.categoria_id)?.codigo) && Boolean(datos?.objeto?.documento);
        // Solo se guarda la versión normalizada (decidido con el usuario).
        const cod = categoria(det.categoria_id)?.codigo;
        const normalizado = await normalizarImagen(fichero, LADO_PEQUENO.includes(cod) ? LADO_DNI : LADO_A4);
        const fd = new FormData();
        fd.append('archivo', normalizado);
        fd.append('objeto_tabla', tabla);
        fd.append('objeto_id', id);
        const cadDni = cambiosFicha(subida).fecha_caducidad_doc || fecha(fichaDoc?.fecha_caducidad_doc) || subida.doc.fecha_caducidad_doc;
        const valores = { ...subida, categoria_id: det.categoria_id, fecha_caducidad: esDni ? (cadDni || '') : subida.fecha_caducidad };
        // Facturas (15/10/2026): sin ejercicio, el año de la fecha del documento o el actual.
        // Antes que el actual, el del nombre del archivo (11/12/2026): «2024.06 IBI.pdf» es de 2024; si trae día
        // («2024.09.29 IKEA.pdf»), también la fecha. Si no, unos recibos de 2024 se iban al ejercicio en curso.
        if (porAnyo && !valores.ejercicio) {
          const delNombre = String(fichero.name || '').match(/^(20\d{2}|19\d{2})(?:[.\-_ ](0[1-9]|1[0-2]))?(?:[.\-_ ](0[1-9]|[12]\d|3[01]))?(?!\d)/);
          if (delNombre && !valores.fecha_documento && delNombre[2] && delNombre[3]) valores.fecha_documento = `${delNombre[1]}-${delNombre[2]}-${delNombre[3]}`;
          valores.ejercicio = (valores.fecha_documento || '').slice(0, 4) || (delNombre ? delNombre[1] : '') || anyoActual;
        }
        for (const k of ['categoria_id', 'fecha_documento', 'ejercicio', 'sufijo', 'fecha_caducidad', 'descripcion']) if (valores[k] !== '') fd.append(k, valores[k]);
        fd.append('confidencial', subida.confidencial ? '1' : '0');
        if (tipoHacienda) fd.append('tipo_hacienda', haciendaDeDetalle(base, subida));
        if (nombreDe(det, subida)) fd.append('nombre', nombreDe(det, subida));
        if (det.contrasena) fd.append('contrasena', det.contrasena);
        if (esVideoCat(det.categoria_id)) fd.append('autorizaciones', (subida.autorizaciones || []).join(','));
        let subido;
        try {
          const respuesta = await pedir('/files', { method: 'POST', body: fd });
          subido = respuesta.data;
          if (respuesta.diferido) diferidos += 1;
          if (respuesta.convertido_heic) heics += 1;
          if (respuesta.avisos?.length) avisosServidor.push(...respuesta.avisos);
        } catch (e) {
          if (e.code === 'NETWORK') throw Object.assign(new Error(`«${fichero.name}»: ${e.message}`), { code: 'NETWORK' });
          if (e.code !== 'FILE_DUPLICATE') throw e;
          repetidos.push(e.message);
          continue; // eslint-disable-line no-continue
        }
        // Con `destinos` (16/10/2026): el documento se vincula a la opción elegida (p. ej. el espacio).
        if (subido && destinos && subida.destino && subida.destino !== 'base') {
          await pedir(`/files/${subido.id}/vinculos`, { method: 'POST', body: JSON.stringify({ objeto_tabla: destinos.tabla, objeto_id: Number(subida.destino) }) });
        }
        if (subido) subidos.push({ ...subido, destino: destinos ? subida.destino : null });
        } catch (e) {
          const mensaje = String(e.message || '').includes(fichero.name) ? e.message : `«${fichero.name}»: ${e.message}`;
          fallidos.push({ i, mensaje });
          // Sin conexión con el servidor: no se insiste con los siguientes; se quedan todos para reintentar.
          if (/Failed to fetch|NetworkError/i.test(mensaje) || e.code === 'NETWORK') {
            for (let j = i + 1; j < subida.ficheros.length; j += 1) fallidos.push({ i: j, mensaje: `«${subida.ficheros[j].name}»` });
            break;
          }
        }
      }
      // Datos del DNI: a la ficha abierta, que los guarda con «Guardar» (04/10/2026).
      // Sin ficha abierta (otras pantallas), se guardan ya.
      const cambios = cambiosFicha(subida);
      if (Object.keys(cambios).length) {
        if (onDatosDocumento) onDatosDocumento(cambios);
        else if (esIdentidad(subida)) {
          const doc = { tipo_documento: cambios.tipo_documento || fichaDoc?.tipo_documento || 'DNI', ...cambios };
          await pedir(`/companies/${id}/documento`, { method: 'PATCH', body: JSON.stringify(doc) });
          onDocumentoIdentidad?.(doc);
        }
      }
      setAviso([
        subidos.length - diferidos > 0 && t('subidos', '{n} archivo(s) subido(s).').replace('{n}', subidos.length - diferidos),
        ...avisosServidor,
        heics > 0 && t('heic_convertidas', 'Se han convertido {n} foto(s) HEIC a JPG de calidad similar.').replace('{n}', heics),
        diferidos > 0 && t('subidos_diferidos', '{n} archivo(s) guardado(s) en el ordenador: no hay conexión con el almacenamiento y se subirán solos cuando vuelva.').replace('{n}', diferidos),
      ].filter(Boolean).join(' '));
      if (diferidos) window.dispatchEvent(new CustomEvent('subidas-pendientes-cambiadas'));
      // Los que han fallado se quedan en la ventana (con su tipo y nombre); si no hay, se cierra.
      if (fallidos.length) {
        const quedan = new Set(fallidos.map((f) => f.i));
        setSubida((s) => (s ? { ...s, ficheros: s.ficheros.filter((_, k) => quedan.has(k)), detalles: s.ficheros.map((_, k) => s.detalles[k] || null).filter((_, k) => quedan.has(k)) } : s));
      } else setSubida(null);
      await cargar();
      // Después de cargar(), que borra el error.
      const errores = [
        fallidos.length > 0 && `${t('fallidos_subida', 'No se han podido subir (siguen en la ventana para reintentar):')} ${fallidos.map((f) => f.mensaje).join(' ')}`,
        repetidos.length > 0 && `${t('repetidos_servidor', 'No se han subido porque ya estaban subidos:')} ${repetidos.join(' ')}`,
      ].filter(Boolean);
      if (errores.length) setError(errores.join(' '));
      subidos.forEach((a) => onSubido?.(a));
    } catch (e) { setError(e.message); }
    finally { setOcupado(false); }
  };

  // Ver: se abre en una PESTAÑA NUEVA del navegador (PDF, imagen). Descargar:
  // se guarda con su nombre original (backend ?modo=ver, 03/10/2026).
  //
  // La pestaña se abre en el mismo clic, ANTES de pedir el enlace: si se abre
  // después del `await`, el navegador ya no lo cuenta como acción del usuario
  // y lo bloquea como ventana emergente (o la abre en la misma pestaña).
  const descargar = async (a, modo = 'descarga') => {
    // Facturas (27/10/2026): «Ver» abre el visor con los datos a la izquierda y la factura en grande.
    if (modo === 'ver' && tipoHacienda && tabla === 'im_property') { setVisorFactura(a); return; }
    // Word y Excel no se ven en el navegador: se abren en el visor (15/10/2026).
    if (modo === 'ver' && esOffice(a)) { setVisor(a); return; }
    const ventana = modo === 'ver' ? window.open('', '_blank') : null;
    if (ventana) ventana.document.title = a.nombre_original || 'Documento';
    try {
      const { data } = await pedir(`/files/${a.id}/descarga${modo === 'ver' ? '?modo=ver' : ''}`);
      if (ventana) { ventana.opener = null; ventana.location.href = data.url; }
      else if (modo === 'ver') window.open(data.url, '_blank', 'noopener');
      else {
        const enlace = document.createElement('a');
        enlace.href = data.url; enlace.rel = 'noopener';
        document.body.appendChild(enlace); enlace.click(); enlace.remove();
      }
    } catch (e) { ventanaTrasError(ventana, e); setError(e.message); }   // sin R2: aviso en la pestaña (02/12/2026)
  };

  // Certificado: se descarga descifrado (solo propietario/administrador, queda auditado).
  const descargarCifrado = async (a) => {
    try {
      const r = await apiFetch(`/files/${a.id}/descifrado`, { headers: authHeaders() });
      if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(b.message || `Error ${r.status}`); }
      const url = URL.createObjectURL(await r.blob());
      const enlace = document.createElement('a'); enlace.href = url; enlace.download = a.nombre_original;
      document.body.appendChild(enlace); enlace.click(); enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { setError(e.message); }
  };
  // Contraseña del certificado: el ojo la pide al servidor y la vuelve a ocultar.
  const [claves, setClaves] = useState({});
  const verContrasena = async (a) => {
    if (claves[a.id]) return setClaves((c) => { const n = { ...c }; delete n[a.id]; return n; });
    try { const { data } = await pedir(`/files/${a.id}/secreto`); setClaves((c) => ({ ...c, [a.id]: data.contrasena || '—' })); }
    catch (e) { setError(e.message); }
  };

  // Papelera del recuadro: borra el tipo elegido en el desplegable (04/10/2026).
  const TIPOS_FIJOS = ['SIN_CLASIFICAR', 'DNI', 'DNI_ANVERSO', 'DNI_REVERSO', 'FIRMA', 'CERT_DIGITAL'];
  const borrarTipoElegido = async () => {
    const c = datos?.categorias.find((x) => x.codigo === filtroTipo);
    if (!c) return;
    setError('');
    try {
      const { data } = await pedir(`/files/categorias/${c.id}/uso?objeto=${encodeURIComponent(tabla)}`);
      if (!confirmarBorrarGrupo(t, nombreCat(c), data)) return;
      await pedir(`/files/categorias/${c.id}?objeto=${encodeURIComponent(tabla)}`, { method: 'DELETE' });
      setFiltroTipo('');
      await cargar();
    } catch (e) { setError(e.message); }
  };

  const guardarLote = async (ev) => {
    ev.preventDefault();
    // Se aplica lo que hay en los dos campos; en blanco = se quita (02/11/2026, petición del usuario).
    const ejercicio = String(lote.ejercicio || '').trim();
    if (ejercicio && !/^\d{4}$/.test(ejercicio)) return setError(t('lote_ejercicio_mal', 'El ejercicio son 4 cifras (p. ej. 2024).'));
    const sufijo = String(lote.sufijo || '').trim().toUpperCase();
    const cambios = { ejercicio: ejercicio ? Number(ejercicio) : null, sufijo: sufijo || null };
    setOcupado(true); setError('');
    try {
      for (const a of lote.archivos) await pedir(`/files/${a.id}`, { method: 'PATCH', body: JSON.stringify(cambios) }); // eslint-disable-line no-await-in-loop
      setLote(null);
      await cargar();
      setAviso(t('lote_hecho', '{n} documento(s) actualizado(s).').replace('{n}', lote.archivos.length));
    } catch (e) { setError(e.message); }
    finally { setOcupado(false); }
  };

  const guardarEdicion = async (ev) => {
    ev.preventDefault();
    setOcupado(true); setError('');
    try {
      const c = edicion.campos;
      if (esVideoCat(c.categoria_id) && !(c.autorizaciones || []).length) throw new Error(t('falta_autorizacion', 'Elige al menos una autorización de imagen para el vídeo.'));
      const ejercicio = String(c.ejercicio || '').trim();
      const sufijo = String(c.sufijo || '').trim().toUpperCase();
      const respEdicion = await pedir(`/files/${edicion.archivo.id}`, { method: 'PATCH', body: JSON.stringify({
        ...c,
        ejercicio: ejercicio ? Number(ejercicio) : null,
        sufijo: sufijo || null,
        confidencial: Boolean(c.confidencial),
      }) });
      // Cambio de espacio (16/10/2026): fuera el vínculo anterior y, si no es la base, el nuevo.
      if (destinos && edicion.destino !== destinoDe(edicion.archivo)) {
        for (const v of vinculoDestino(edicion.archivo)) await pedir(`/files/${edicion.archivo.id}/vinculos/${v.id}`, { method: 'DELETE' });
        if (edicion.destino !== 'base') await pedir(`/files/${edicion.archivo.id}/vinculos`, { method: 'POST', body: JSON.stringify({ objeto_tabla: destinos.tabla, objeto_id: Number(edicion.destino) }) });
      }
      setEdicion(null);
      await cargar();
      if (respEdicion?.avisos?.length) setAviso(respEdicion.avisos.join(' '));
      // Si se cambia a «Nota simple», se lee igual que al subirla (05/10/2026).
      const nueva = categoria(c.categoria_id)?.codigo;
      if (nueva !== edicion.archivo.categoria_codigo) onSubido?.({ ...edicion.archivo, categoria_id: c.categoria_id, categoria_codigo: nueva });
    } catch (e) { setError(e.message); }
    finally { setOcupado(false); }
  };

  // El aviso de un borrado que no se ha hecho (plazo de conservación u otro error)
  // sale DEBAJO DE LA FILA del documento, no arriba de la lista: arriba quedaba
  // fuera de la vista y parecía que la papelera no hacía nada (26/10/2026).
  // `retencion` = { archivo, mensaje, confirmar, forzar }.
  // Una sola confirmación (27/10/2026, petición del usuario): sin la ventana del navegador.
  // Al pulsar la papelera se comprueba el plazo de conservación (sin borrar) y sale el aviso
  // rojo debajo del documento con su botón para confirmar.
  const papelera = async (a) => {
    setRetencion(null);
    try {
      const r = await pedir(`/files/${a.id}?comprobar=1`, { method: 'DELETE' });
      const enPlazo = Boolean(r?.data?.conservacion);
      // Contrato creado con este documento (05/11/2026): se avisa de que se borra con él.
      const contratos = r?.data?.contratos || [];
      const delContrato = contratos.length ? ` ${t('borra_contratos', 'También se borrará el contrato {codigos}, que se creó con este documento.').replace('{codigos}', contratos.map((c) => c.codigo).join(', '))}` : '';
      // Autorización de imagen (03/12/2026): sus vídeos testimonio van con ella a la papelera.
      const videos = r?.data?.videos || [];
      const conVideos = videos.length ? ` ${t('arrastra_videos', 'También se mandarán a la papelera estos vídeos testimonio, porque dependen de esta autorización: {v}.').replace('{v}', videos.map((v) => `«${v.nombre}»`).join(', '))}` : '';
      setRetencion({
        archivo: a,
        confirmar: true,
        forzar: enPlazo,
        // Con enlaces en otros tipos (20/11/2026, petición del usuario): la confirmación sale en una
        // ventana con la lista de enlaces que se eliminarán, y botones «Eliminar» y «Cancelar».
        enlaces: enlacesDe(a),
        mensaje: (enPlazo
          ? `${r.data.mensaje} ${t('retencion_forzar', 'Si se subió por error, puedes eliminarlo igualmente (irá a la papelera).')}`
          : t('confirmar_papelera', '¿Mover «{nombre}» a la papelera? Se puede restaurar durante 30 días.').replace('{nombre}', a.nombre_original)) + delContrato + conVideos,
      });
    } catch (e) { setRetencion({ archivo: a, mensaje: e.message, confirmar: false }); }
  };

  const papeleraConfirmada = async () => {
    const a = retencion.archivo;
    const forzar = retencion.forzar;
    setRetencion(null);
    try { await pedir(`/files/${a.id}${forzar ? '?forzar=1' : ''}`, { method: 'DELETE' }); await cargar(); }
    catch (e) { setRetencion({ archivo: a, mensaje: e.message, confirmar: false }); }
  };

  const abrirVinculo = async (a) => {
    setError('');
    try {
      if (!entidades.length) setEntidades((await pedir('/companies/mine')).data || []);
      setVinculo({ archivo: a, entidad_id: '' });
    } catch (e) { setError(e.message); }
  };
  const vincular = async (ev) => {
    ev.preventDefault();
    if (!vinculo.entidad_id) return;
    setOcupado(true);
    try {
      await pedir(`/files/${vinculo.archivo.id}/vinculos`, { method: 'POST', body: JSON.stringify({ objeto_tabla: 'm_company', objeto_id: Number(vinculo.entidad_id) }) });
      setVinculo(null);
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setOcupado(false); }
  };
  // Enlaces de Multimedia (30/10/2026): dónde está la foto de verdad y quitar el enlace.
  const carpetaOriginal = (a) => {
    // El original puede no estar en esta vista (una factura enlazada en Documentos): viene con el enlace.
    if (a.origen_categoria_id) return rutaCat(a.origen_categoria_id) || nombreCat({ codigo: a.origen_categoria_codigo, nombre: a.origen_categoria_nombre });
    const o = (datos?.archivos || []).find((x) => x.id === a.id && !x.es_enlace);
    return o ? nombreCat({ codigo: o.categoria_codigo, nombre: o.categoria_nombre }) : '';
  };
  // ── Enlaces a otros tipos (19/11/2026, petición del usuario) ────────────────
  // Una factura sigue en Facturas y se ve también en su electrodoméstico (o en varios),
  // cada enlace con su nombre propio si se quiere. No se copia ni se mueve nada.
  /** «GRUPO ▸ Subgrupo ▸ Tipo» de un tipo. */
  const rutaCat = (catId) => {
    const todas = datos?.categoriasTodas || [];
    const partes = [];
    let c = todas.find((x) => Number(x.id) === Number(catId));
    for (let n = 0; c && n < 12; n += 1) {
      partes.unshift(nombreCat(c));
      const padre = c.padre_id;
      c = padre == null ? null : todas.find((x) => Number(x.id) === Number(padre));
    }
    return partes.join(' ▸ ');
  };
  /** Enlaces de un documento (en todos los tipos, no solo los de esta vista). */
  const enlacesDe = (a) => (datos?.enlacesTodos || []).filter((e) => e.id === a.id);
  const esFoto = (a) => /^image\//.test(a.tipo_mime || '');
  /** Tipos donde se puede enlazar: ni Facturas (cuentan una vez), ni el suyo, ni donde ya está enlazado. */
  const tiposParaEnlazar = (a) => {
    const todas = datos?.categoriasTodas || [];
    const raiz = todas.find((c) => c.codigo === 'FACTURAS_PERIODICAS');
    const fuera = raiz ? subarbol(todas, raiz.id) : new Set();
    const ya = new Set(enlacesDe(a).map((e) => Number(e.categoria_id)));
    return todas.filter((c) => c.codigo !== 'SIN_CLASIFICAR' && !fuera.has(Number(c.id)) && Number(c.id) !== Number(a.categoria_id) && !ya.has(Number(c.id)));
  };
  const guardarEnlace = async (ev) => {
    ev.preventDefault();
    if (!enlace.enlace_id && !enlace.categoria_id) return;
    setOcupado(true); setError('');
    try {
      if (enlace.enlace_id) {
        await pedir(`/files/${enlace.archivo.id}/vinculos/${enlace.enlace_id}`, { method: 'PATCH', body: JSON.stringify({ nombre: enlace.nombre.trim() }) });
      } else {
        await pedir(`/files/${enlace.archivo.id}/vinculos`, { method: 'POST', body: JSON.stringify({ objeto_tabla: tabla, objeto_id: Number(id), categoria_id: Number(enlace.categoria_id), ...(enlace.nombre.trim() ? { nombre: enlace.nombre.trim() } : {}) }) });
      }
      setEnlace(null);
      await cargar();
    } catch (e) { setError(e.message); }
    finally { setOcupado(false); }
  };
  const quitarEnlace = async (a) => {
    try { await pedir(`/files/${a.id}/vinculos/${a.enlace_id}`, { method: 'DELETE' }); await cargar(); }
    catch (e) { setError(e.message); }
  };
  const desvincular = async (a, v) => {
    try { await pedir(`/files/${a.id}/vinculos/${v.id}`, { method: 'DELETE' }); await cargar(); }
    catch (e) { setError(e.message); }
  };

  // Una fila de documento (15/10/2026: función para poder agruparlas por año).
  /** Factura con datos cuya base + IVA no da el total (diferencia de más de 2 céntimos). */
  // «Gastos de la hipoteca» (10/12/2026, petición del usuario): columnas Total · Intereses · Comisiones · Capital en vez
  // de Total · IVA · Base; descuadra si intereses + capital + comisiones no da el total.
  const esHipoteca = (codigo) => codigo === 'FACT_HIPOTECA';
  const columnasFactura = (hip) => (hip
    ? [['total', t('total_factura', 'Total'), 'factura_total'], ['intereses', t('intereses_factura', 'Intereses'), 'factura_intereses'],
      ['comisiones', t('comisiones_factura', 'Comisiones'), 'factura_comisiones'], ['capital', t('capital_factura', 'Capital'), 'factura_capital']]
    : [['total', t('total_factura', 'Total'), 'factura_total'], ['iva', t('iva_factura', 'IVA'), 'factura_iva'], ['base', t('base_factura', 'Base'), 'factura_base']]);
  const descuadrada = (a) => {
    // En los de la compra, el total puede llevar suplidos sin IVA (notaría, gestoría): no es un descuadre.
    if (Number(a.con_datos_factura) !== 1 || a.factura_total == null || Number(a.datos_compra) === 1) return false;
    if (esHipoteca(a.categoria_codigo) && (a.factura_intereses != null || a.factura_capital != null)) {
      return Math.abs(Number(a.factura_intereses || 0) + Number(a.factura_capital || 0) + Number(a.factura_comisiones || 0) - Number(a.factura_total)) > 0.02;
    }
    return a.factura_base != null && a.factura_iva != null && Math.abs(Number(a.factura_base) + Number(a.factura_iva) - Number(a.factura_total)) > 0.02;
  };
  // `sangria` (17/12/2026, petición del usuario): 1 = dentro de un año, 2 = dentro de un tipo de suministro, para que
  // se vea a qué grupo pertenece la fila.
  const filaArchivo = (a, i, sangria = 0) => (
              // Al clicarla queda marcada con el color del tema: lo hace utils/filaMarcada.js para todas las tablas (14/12/2026).
              <li key={a.es_enlace ? `enlace-${a.enlace_id}` : a.id} className={`flex flex-wrap items-center gap-3 py-2 pr-4 ${['pl-4', 'pl-10', 'pl-16'][sangria] || 'pl-4'} ${caducado(a) ? 'bg-destructive text-on-destructive' : claseFila(i)}`}>
                {/* Acciones a la izquierda, como en todas las listas */}
                <span className="flex shrink-0 items-center gap-0.5">
                  {!Number(a.cifrado) && a.extension !== 'zip' && <BotonFila icono={<Eye size={15} />} titulo={t('ver', 'Ver')} onClick={() => descargar(a, 'ver')} />}
                  <BotonFila icono={<Download size={15} />} titulo={t('descargar', 'Descargar')} onClick={() => (Number(a.cifrado) ? descargarCifrado(a) : descargar(a))} />
                  {!soloLectura && <>
                    {/* `leibles === true` (27/10/2026): en Facturas se leen todos, para Hacienda. */}
                    {a.principal && (leibles === true || leibles.includes(a.categoria_codigo)) && onLeer && (
                      <BotonFila icono={<ScanText size={15} />} titulo={tipoHacienda ? t('datos_factura', 'Datos para Hacienda') : t('leer_datos', 'Leer datos y pasarlos a la ficha')} onClick={() => onLeer(a)} />
                    )}
                    {a.es_enlace && <BotonFila icono={<Unlink size={15} />} titulo={esFoto(a) ? t('quitar_enlace', 'Quitar enlace (la foto original no se toca)') : t('quitar_enlace_doc', 'Quitar enlace (el documento original no se toca)')} onClick={() => quitarEnlace(a)} />}
                    {a.es_enlace && <BotonFila icono={<Pencil size={15} />} titulo={t('enlace_renombrar', 'Cambiar el nombre del enlace')} onClick={() => { setError(''); setEnlace({ archivo: a, enlace_id: a.enlace_id, nombre: a.enlace_nombre || '' }); }} />}
                    {!a.es_enlace && a.principal && <BotonFila icono={<Link2 size={15} />} titulo={t('enlazar', 'Ver también en otro tipo…')} onClick={() => { setError(''); setEnlace({ archivo: a, categoria_id: '', nombre: '' }); }} />}
                    {!a.es_enlace && <BotonFila icono={<Pencil size={15} />} titulo={t('editar', 'Editar')} onClick={() => { setError(''); setEdicion({ archivo: a, destino: destinoDe(a), campos: { nombre: String(a.nombre_original || '').replace(/\.[^.]+$/, ''), categoria_id: a.categoria_id, fecha_documento: fecha(a.fecha_documento), ejercicio: a.ejercicio || '', sufijo: a.sufijo || '', fecha_caducidad: fecha(a.fecha_caducidad), poliza_numero: a.poliza_numero || '', descripcion: a.descripcion || '', confidencial: Boolean(Number(a.confidencial)), autorizaciones: (a.autorizaciones || []).map((x) => x.id), ...(tipoHacienda ? { tipo_hacienda: a.tipo_hacienda || haciendaDe(a.categoria_id), casilla_irpf: a.factura_casilla_irpf || '' } : {}) } }); }} />}
                    {a.principal && <BotonFila icono={<Trash2 size={15} />} titulo={t('papelera', 'Mover a la papelera')} onClick={() => papelera(a)} />}
                  </>}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 flex-wrap items-center gap-y-1 text-sm font-black tracking-tight [&>*]:shrink-0">
                    {/* 20/12/2026: en fila flexible; si no, con la etiqueta «Pendiente de subir» el nombre quedaba fuera y solo se veía «…». El nombre entero, en otra línea si no cabe. */}
                    {/* Usado en Conciliaciones (23/12/2026, petición del usuario): estrella azul del tema; lleva al movimiento. */}
                    {a.conciliado_mov && (
                      <button type="button" className="mr-1.5 inline-flex rounded p-0.5 hover:opacity-80" title={t('conciliado', 'Conciliado')} aria-label={t('conciliado_ir', 'Conciliado: ir al movimiento del banco')}
                        onClick={() => navegar(`/tesoreria/conciliaciones?mov=${a.conciliado_mov}`)}>
                        <Star size={16} strokeWidth={2} className="estrella-conciliada" aria-hidden="true" />
                      </button>
                    )}
                    {caducado(a) && <span className="mr-2 rounded-full border-2 border-on-destructive px-2 text-[10px] uppercase tracking-widest">{t('caducado', 'Caducado')}</span>}
                    {Number(a.confidencial) === 1 && <Lock size={13} className="mr-1 inline" aria-label={t('confidencial_corto', 'Confidencial')} />}
                    {Number(a.cifrado) === 1 && <KeyRound size={13} className="mr-1 inline" aria-label={t('cifrado', 'Guardado cifrado')} />}
                    {Number(a.subida_pendiente) === 1 && <span className="mr-2 rounded-full border-2 border-on-destructive bg-destructive px-2 text-[10px] uppercase tracking-widest text-on-destructive">{t('pendiente_subir', 'Pendiente de subir')}</span>}
                    {Number(a.cifrado)
                      ? <span title={t('cifrado', 'Guardado cifrado')} className="min-w-0 !shrink break-words">{(a.es_enlace && a.enlace_nombre) || a.nombre_original}</span>
                      : <button type="button" onClick={() => descargar(a, 'ver')} title={t('ver', 'Ver')} className="min-w-0 !shrink break-words text-left underline-offset-2 hover:underline">{(a.es_enlace && a.enlace_nombre) || a.nombre_original}</button>}
                  </p>
                  <p className="text-xs font-bold">
                    {[formatFechaDocumento(a.fecha_documento), periodoYSufijo(a), tamano(a.tamanyo_bytes),
                      a.tipo_hacienda && `${t('hacienda_corto', 'Hacienda')}: ${nombreHacienda(a.tipo_hacienda)}`,
                      // Documentos de la compra (20/12/2026): sus importes salen de la pestaña Compra.
                      tipoHacienda && Number(a.datos_compra) === 1 && t('datos_en_compra', 'importes de la pestaña Compra'),
                      tipoHacienda && a.incluido_en && t('incluido_en', 'incluida en «{n}»').replace('{n}', a.incluido_en),
                      tipoHacienda && !a.incluido_en && !Number(a.con_datos_factura) && t('sin_datos_factura', 'sin datos para Hacienda'),
                      a.fecha_caducidad && `${t('caduca', 'caduca')} ${formatFechaDocumento(a.fecha_caducidad)}`,
                      a.poliza_numero && `${t('poliza_numero', 'Nº de póliza')} ${a.poliza_numero}`,
                      a.es_enlace ? (a.enlace_nombre ? t('enlace_doc_nombre', 'Enlace a «{n}», que está en «{c}»').replace('{n}', a.nombre_original)
                        : esFoto(a) ? t('enlace_de', 'Enlace: la foto está en «{c}»') : t('enlace_doc_de', 'Enlace: el documento está en «{c}»')).replace('{c}', carpetaOriginal(a))
                        : !a.principal && t('vinculado', 'vinculado desde otro objeto'), a.descripcion].filter(Boolean).join(' · ')}
                  </p>
                  {Number(a.con_contrasena) === 1 && (
                    <p className="flex items-center gap-2 text-xs font-bold">
                      {t('contrasena_cert', 'Contraseña del certificado')}:
                      <span className="font-mono">{claves[a.id] ?? '••••••••'}</span>
                      <button type="button" onClick={() => verContrasena(a)} aria-label={claves[a.id] ? t('ocultar_contrasena', 'Ocultar contraseña') : t('ver_contrasena', 'Ver contraseña')}
                        title={claves[a.id] ? t('ocultar_contrasena', 'Ocultar contraseña') : t('ver_contrasena', 'Ver contraseña')} className="rounded p-1 hover:bg-surface-hover hover:text-on-surface-hover">
                        {claves[a.id] ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </p>
                  )}
                  {a.vinculos?.length > 0 && (
                    <p className="text-xs font-bold">
                      {t('se_ve_en', 'También se ve en')}: {a.vinculos.map((v) => (
                        <span key={v.id} className="mr-2">{v.objeto_tabla} {v.objeto_id}
                          {!soloLectura && a.principal && <button type="button" className="ml-1" aria-label={t('desvincular', 'Desvincular')} onClick={() => desvincular(a, v)}><Unlink size={12} className="inline" /></button>}
                        </span>
                      ))}
                    </p>
                  )}
                  {/* Testimonios (03/12/2026): qué autorizaciones tiene cada vídeo y qué vídeos dependen de cada autorización. */}
                  {a.autorizaciones?.length > 0 && <p className="select-text text-xs font-bold">{t('autorizado_por', 'Autorizaciones')}: {a.autorizaciones.map((x) => x.nombre_original).join(', ')}</p>}
                  {a.videos?.length > 0 && <p className="select-text text-xs font-bold">{t('videos_de_autorizacion', 'Vídeos')}: {a.videos.map((x) => x.nombre_original).join(', ')}</p>}
                  {/* Dónde más se ve (19/11/2026): sus enlaces a otros tipos, con su nombre si lo tienen. */}
                  {!a.es_enlace && enlacesDe(a).length > 0 && (
                    <p className="select-text text-xs font-bold">
                      {t('enlazado_en', 'Enlazado en')}: {enlacesDe(a).map((e) => (
                        <span key={e.enlace_id} className="mr-2">{rutaCat(e.categoria_id)}{e.enlace_nombre ? ` («${e.enlace_nombre}»)` : ''}
                          {!soloLectura && <button type="button" className="ml-1" title={t('quitar_enlace_doc', 'Quitar enlace (el documento original no se toca)')} aria-label={`${t('quitar_enlace_doc', 'Quitar enlace (el documento original no se toca)')}: ${rutaCat(e.categoria_id)}`} onClick={() => quitarEnlace(e)}><Unlink size={12} className="inline" /></button>}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                {/* Facturas (04/11/2026, petición del usuario): tres columnas tras el documento —
                    Total · IVA · Base—, alineadas a la derecha. Vacías si no hay datos. */}
                {/* Facturas (09/12/2026, petición del usuario): columna de aviso entre el nombre y el Total; si base + IVA ≠ total
                    (más de 2 céntimos), señal de peligro del color del texto, con el motivo en el tooltip. */}
                {/* Casilla IRPF propia de la factura (11/12/2026): se ve junto a la factura; si no, va a la de su carpeta. */}
                {tipoHacienda && a.factura_casilla_irpf && (
                  <span className="shrink-0 text-xs font-black select-text" title={t('casilla_propia', 'Casilla propia')}>
                    {t('casilla_corta', 'Casilla')}: {a.factura_casilla_irpf}
                  </span>
                )}
                {tipoHacienda && (
                  <span className="flex w-6 shrink-0 justify-center">
                    {descuadrada(a) && (
                      <AlertTriangle size={16} strokeWidth={3} role="img"
                        aria-label={esHipoteca(a.categoria_codigo) ? t('factura_descuadrada_hip', 'El total no coincide con intereses + capital + comisiones') : t('factura_descuadrada', 'El total no coincide con la base + IVA')}
                        title={esHipoteca(a.categoria_codigo) ? t('factura_descuadrada_hip', 'El total no coincide con intereses + capital + comisiones') : t('factura_descuadrada', 'El total no coincide con la base + IVA')} />
                    )}
                  </span>
                )}
                {tipoHacienda && columnasFactura(esHipoteca(a.categoria_codigo)).map(([k, rot, campo]) => [k, rot, a[campo]]).map(([k, rot, v]) => (
                  <div key={k} className="w-28 shrink-0 text-right">
                    <p className="text-[10px] font-black uppercase tracking-widest">{rot}</p>
                    <p className={`select-text font-mono text-sm ${k === 'total' ? 'font-black' : 'font-bold'}`}>
                      {Number(a.con_datos_factura) === 1 && v != null ? formatImporte(v, '€') : ''}
                    </p>
                  </div>
                ))}
                {retencion?.archivo.id === a.id && !a.es_enlace && !(retencion.confirmar && retencion.enlaces?.length) && (
                  <div className="basis-full">
                    <AvisoError>
                      <span>{retencion.mensaje}</span>
                      <span className="mt-2 flex gap-2">
                        {retencion.confirmar && <button type="button" onClick={papeleraConfirmada} className="rounded-lg border border-white px-3 py-1 text-xs font-black uppercase tracking-widest">{retencion.forzar ? t('eliminar_igualmente', 'Eliminar igualmente') : t('mover_papelera', 'Mover a la papelera')}</button>}
                        <button type="button" onClick={() => setRetencion(null)} className="rounded-lg border border-white px-3 py-1 text-xs font-black uppercase tracking-widest">{retencion.confirmar ? t('cancelar', 'Cancelar') : t('cerrar', 'Cerrar')}</button>
                      </span>
                    </AvisoError>
                  </div>
                )}
              </li>
  );
  // Documentos de un tipo, por ejercicio: del más nuevo al más viejo.
  // La fecha no sustituye al ejercicio. Si se borran ejercicio y sufijo, desaparece
  // el subgrupo y el documento queda suelto dentro de su tipo, igual que en Documentos.
  // Un sufijo sin ejercicio sí conserva el grupo «Sin año-SUFIJO», porque el sufijo
  // sigue siendo una agrupación elegida expresamente por el usuario.
  const porAnyos = (g, pre = '') => {
    const grupos = new Map();
    const sueltos = [];
    for (const a of g.archivos) {
      const suf = sufijoDe(a);
      if (!a.ejercicio && !suf) { sueltos.push(a); continue; }
      // Sufijo (19/10/2026): C1, C2… separan los documentos de un mismo año en su propio grupo.
      const y0 = porAnyo ? anyoDe(a) : String(a.ejercicio);
      // Mayúsculas y sin espacios (27/10/2026): «c1» y «C1» van al mismo grupo.
      const y = suf ? `${y0}|${suf}` : y0;
      if (!grupos.has(y)) grupos.set(y, []);
      grupos.get(y).push(a);
    }
    if (!grupos.size) return ordenarFacturas(g.archivos).map(filaArchivo);
    const anyos = [...grupos.keys()].sort((a, b) => {
      const [ya, sa = ''] = a.split('|'); const [yb, sb = ''] = b.split('|');
      return (ya === 'sin') - (yb === 'sin') || Number(yb) - Number(ya) || sa.localeCompare(sb, undefined, { numeric: true });
    });
    // Fila de grupo (año, año-sufijo o tipo de suministro) con la suma de Total · IVA · Base de sus facturas.
    // `nivel` 1 = dentro del año (sangrada); `lapiz` = cambiar a la vez ejercicio y sufijo de sus documentos.
    const filaGrupo = ({ clave, titulo, lista, abierto, onPlegar, nivel = 0, lapiz = null }) => (
      <li key={clave} className={`flex items-center border-b border-border text-on-surface1 ${nivel ? 'bg-surface1' : 'bg-surface2'}`}>
        <button type="button" onClick={onPlegar} aria-expanded={abierto}
          className={`flex items-center gap-2 py-1.5 pr-4 text-left text-[11px] font-black uppercase tracking-widest transition-colors hover:bg-surface-hover hover:text-on-surface-hover ${nivel ? 'pl-10' : 'pl-4'}`}>
          <ChevronRight size={16} className={`transition-transform ${abierto ? 'rotate-90' : ''}`} />
          {titulo} ({lista.length})
        </button>
        {lapiz}
        {/* Facturas (09/12/2026, petición del usuario): en la fila del grupo, la SUMA de Total · IVA · Base
            de las facturas del grupo que tienen datos, en las mismas columnas que cada factura. */}
        {tipoHacienda && (() => {
          const conDatos = lista.filter((a) => Number(a.con_datos_factura) === 1);
          const suma = (campo) => conDatos.reduce((n, a) => n + (Number(a[campo]) || 0), 0);
          // Rótulo de columna que ordena (09/12/2026): flecha arriba/abajo en la columna activa.
          const Rotulo = ({ campo, texto }) => (
            <button type="button" onClick={() => cambiarOrden(campo)}
              title={t('ordenar_por', 'Ordenar por {c}').replace('{c}', texto.toLowerCase())} aria-label={t('ordenar_por', 'Ordenar por {c}').replace('{c}', texto.toLowerCase())}
              className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest hover:underline">
              {texto}{ordenFacturas.campo === campo && (ordenFacturas.asc ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
            </button>
          );
          return (
            <>
            {/* «Nombre» a la izquierda, junto al título del año (25/12/2026, petición del usuario). */}
            {!nivel && <span className="ml-6 shrink-0 text-left"><Rotulo campo="nombre" texto={t('nombre_factura', 'Nombre')} /></span>}
            <span className="ml-auto flex items-center gap-3 px-4" title={t('suma_anyo', 'Suma de {n} factura(s) con datos').replace('{n}', conDatos.length)}>
              {columnasFactura(esHipoteca(g.codigo)).map(([k, rot, campo]) => [k, rot, suma(campo)]).map(([k, rot, v]) => (
                <span key={k} className="w-28 shrink-0 text-right">
                  {nivel ? null : (k === 'total' ? <span className="block"><Rotulo campo="total" texto={rot} /></span> : <span className="block text-[10px] font-black uppercase tracking-widest">{rot}</span>)}
                  <span className={`block select-text font-mono text-sm ${k === 'total' ? 'font-black' : 'font-bold'}`}>{conDatos.length ? formatImporte(v, '€') : ''}</span>
                </span>
              ))}
            </span>
            </>
          );
        })()}
      </li>
    );
    const lapizDe = (titulo, lista, anyoG, sufijoG) => {
      // Lápiz (02/11/2026): cambiar a la vez el ejercicio y el sufijo de los documentos del grupo (no los enlaces).
      const propios = lista.filter((a) => !a.es_enlace);
      return !soloLectura && propios.length > 0 ? (
        <BotonFila icono={<Pencil size={13} />} titulo={t('lote_editar', 'Cambiar ejercicio y sufijo de todos')}
          onClick={() => { setError(''); setLote({ titulo: `${rutaTipo(g)} › ${titulo}`, archivos: propios, ejercicio: anyoG === 'sin' ? '' : anyoG, sufijo: sufijoG || '' }); }} />
      ) : null;
    };

    // Suministros (17/12/2026, petición del usuario): año → tipo (LUZ, AGUA, GAS, FIBRA, MOVIL), cada uno con su
    // total. El tipo sale del nombre del archivo («LUZ ENDESA 2025.04», lo pone el lector al guardar los datos);
    // si el nombre no lo dice, el sufijo que tenga el documento; si tampoco, el documento va suelto en el año.
    if (porAnyo && g.codigo === 'BOLETINES') {
      const TIPOS = ['LUZ', 'AGUA', 'GAS', 'FIBRA', 'MOVIL'];
      const tipoDe = (a) => {
        const m = String(a.nombre_original || '').toUpperCase().match(/^(LUZ|AGUA|GAS|FIBRA|MOVIL)\b/);
        return m ? m[1] : sufijoDe(a);
      };
      const porAnyoT = new Map();
      for (const a of g.archivos) {
        const y = anyoDe(a);
        if (!porAnyoT.has(y)) porAnyoT.set(y, []);
        porAnyoT.get(y).push(a);
      }
      const anyosT = [...porAnyoT.keys()].sort((a, b) => (a === 'sin') - (b === 'sin') || Number(b) - Number(a));
      return anyosT.flatMap((y) => {
        const lista = porAnyoT.get(y);
        const abierto = anyoAbierto(pre + g.codigo, y);
        const titulo = y === 'sin' ? t('sin_anyo', 'Sin año') : y;
        const tipos = new Map(); const sueltosY = [];
        for (const a of lista) { const k = tipoDe(a); if (!k) sueltosY.push(a); else { if (!tipos.has(k)) tipos.set(k, []); tipos.get(k).push(a); } }
        const orden = [...tipos.keys()].sort((a, b) => ((TIPOS.indexOf(a) + 1) || 99) - ((TIPOS.indexOf(b) + 1) || 99) || a.localeCompare(b));
        return [
          filaGrupo({ clave: `anyo-${pre}${y}`, titulo, lista, abierto, onPlegar: () => plegarAnyo(pre + g.codigo, y), lapiz: lapizDe(titulo, lista, y, '') }),
          ...(abierto ? [
            ...ordenarFacturas(sueltosY).map((x, i) => filaArchivo(x, i, 1)),
            ...orden.flatMap((k) => {
              const clave = `${y}|T:${k}`;
              const abiertoT = anyoAbierto(pre + g.codigo, clave);
              return [
                filaGrupo({ clave: `tipo-${pre}${clave}`, titulo: k, lista: tipos.get(k), abierto: abiertoT, onPlegar: () => plegarAnyo(pre + g.codigo, clave), nivel: 1 }),
                ...(abiertoT ? ordenarFacturas(tipos.get(k)).map((x, i) => filaArchivo(x, i, 2)) : []),
              ];
            }),
          ] : []),
        ];
      });
    }

    return [...sueltos.map(filaArchivo), ...anyos.flatMap((y) => {
      const abierto = anyoAbierto(pre + g.codigo, y);
      const [anyoG, sufijoG] = y.split('|');
      const titulo = `${anyoG === 'sin' ? t('sin_anyo', 'Sin año') : anyoG}${sufijoG ? `-${sufijoG}` : ''}`;
      return [
        filaGrupo({ clave: `anyo-${pre}${y}`, titulo, lista: grupos.get(y), abierto, onPlegar: () => plegarAnyo(pre + g.codigo, y), lapiz: lapizDe(titulo, grupos.get(y), anyoG, sufijoG) }),
        ...(abierto ? ordenarFacturas(grupos.get(y)).map(filaArchivo) : []),
      ];
    })];
  };

  const pintarArbol = (lista, pre = '', destino = null) => lista.map(({ g, nivel, total, tieneHijos }) => (
        <section key={pre + g.codigo} data-carpeta={pre + g.codigo} className="overflow-hidden rounded-2xl border border-border" style={nivel ? { marginLeft: `${nivel * 2}rem` } : undefined}>
          {/* Títulos de nivel 1 (grupos principales) en un tono más oscuro del
              color de cabecera del tema (15/10/2026); los subgrupos, el normal. */}
          <h3 className={`flex items-center gap-3 bg-table-header px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-on-table-header ${g.archivos.length && !plegados.has(pre + g.codigo) ? 'border-b border-border' : ''}`}
            style={nivel ? undefined : { backgroundColor: 'color-mix(in srgb, var(--color-table-header) 60%, black)' }}>
            {/* Flecha a la izquierda en grupos y subgrupos: oculta o muestra sus documentos (y sus subgrupos) (06/10/2026). */}
            {(tieneHijos || g.archivos.length > 0) && (
              <button type="button" onClick={() => plegar(pre + g.codigo)} aria-expanded={!plegados.has(pre + g.codigo)}
                aria-label={plegados.has(pre + g.codigo) ? t('desplegar_grupo', 'Mostrar documentos') : t('plegar_grupo', 'Ocultar documentos')}
                title={plegados.has(pre + g.codigo) ? t('desplegar_grupo', 'Mostrar documentos') : t('plegar_grupo', 'Ocultar documentos')}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors hover:bg-surface-hover hover:text-on-surface-hover">
                <ChevronRight size={18} className={`transition-transform ${plegados.has(pre + g.codigo) ? '' : 'rotate-90'}`} />
              </button>
            )}
            {/* «+» delante del nombre del grupo: subir otro documento de este tipo (04/10/2026). */}
            {!soloLectura && (
              <button type="button" onClick={() => nuevaSubida(datos.categorias.find((c) => c.codigo === g.codigo) || null, destino)}
                aria-label={t('subir_tipo', 'Subir «{tipo}»').replace('{tipo}', nombreCat(g))} title={t('subir_tipo', 'Subir «{tipo}»').replace('{tipo}', nombreCat(g))}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-on-table-header transition-colors hover:bg-surface-hover hover:text-on-surface-hover">
                <Plus size={16} />
              </button>
            )}
            <span>{nombreCat(g)} ({total})</span>
            {/* Casilla IRPF de la carpeta de facturas (10/12/2026, petición del usuario): a dónde va su importe en la declaración. */}
            {(() => {
              const destino = destinoIrpf(datos.categorias.find((c) => c.codigo === g.codigo), t);
              return destino ? <span className="ml-auto select-text normal-case tracking-normal text-xs font-bold">{t('casilla_irpf', 'Casilla IRPF')}: {destino}</span> : null;
            })()}
          </h3>
          {g.archivos.length > 0 && !plegados.has(pre + g.codigo) && <ul>
            {porAnyos(g, pre)}
          </ul>}
        </section>
      ));

  if (!datos && !error) return <p className="py-6 text-center text-xs font-bold uppercase tracking-widest">{t('cargando', 'Cargando…')}</p>;

  return (
    <div className="space-y-4">
      {visor && <VisorOffice archivo={visor} t={t} onCerrar={() => setVisor(null)} onDescargar={() => descargar(visor)} />}
      {verCasillas && datos && (
        <VentanaModal ancho="max-w-4xl" titulo={t('casillas_titulo', 'Casillas IRPF de las facturas')} onCerrar={() => setVerCasillas(false)}>
          <div className="mt-4 space-y-5 text-sm select-text">
            <p className="text-xs font-bold">{t('casillas_solo_ver', 'Solo consulta: la casilla se cambia en la etiqueta de la carpeta o en «Editar» de cada factura.')}</p>
            <section className="space-y-2">
              <h4 className="text-xs font-black uppercase tracking-widest">{t('casillas_por_carpeta', 'Por carpeta')}</h4>
              <table className="w-full text-left text-sm">
                <thead><tr className="text-[11px] font-black uppercase tracking-widest"><th className="py-1 pr-3">{t('col_carpeta', 'Carpeta')}</th><th className="py-1">{t('casilla_irpf', 'Casilla IRPF')}</th></tr></thead>
                <tbody>
                  {datos.categorias.filter((c) => c.en_facturas).map((c) => (
                    <tr key={c.id} className="border-t border-border">
                      <td className="py-1 pr-3 font-bold" style={{ paddingLeft: `${(c.nivel || 0) * 12}px` }}>{nombreCat(c)}</td>
                      <td className="py-1">{destinoIrpf(c, t) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section className="space-y-2">
              <h4 className="text-xs font-black uppercase tracking-widest">{t('casillas_excepciones', 'Facturas con casilla propia')}</h4>
              {(() => {
                const propias = (datos.archivos || []).filter((a) => a.factura_casilla_irpf && !a.es_enlace);
                if (!propias.length) return <p>{t('casillas_sin_excepciones', 'Ninguna factura tiene casilla propia: todas van a la de su carpeta.')}</p>;
                return (
                  <table className="w-full text-left text-sm">
                    <thead><tr className="text-[11px] font-black uppercase tracking-widest">
                      <th className="py-1 pr-3">{t('col_factura', 'Factura')}</th><th className="py-1 pr-3">{t('col_carpeta', 'Carpeta')}</th>
                      <th className="py-1 pr-3">{t('col_casilla_carpeta', 'Casilla de la carpeta')}</th><th className="py-1">{t('col_casilla_propia', 'Casilla propia')}</th>
                    </tr></thead>
                    <tbody>
                      {propias.map((a) => (
                        <tr key={a.id} className="border-t border-border">
                          <td className="py-1 pr-3">
                            <button type="button" className="text-left font-bold underline" onClick={() => { setVerCasillas(false); setVisorFactura(a); }}>{a.nombre_original}</button>
                          </td>
                          <td className="py-1 pr-3">{a.categoria_nombre}</td>
                          <td className="py-1 pr-3">{destinoIrpf(datos.categorias.find((c) => Number(c.id) === Number(a.categoria_id)), t) || '—'}</td>
                          <td className="py-1 font-black">{nombreCasillaIrpf(a.factura_casilla_irpf, t)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </section>
          </div>
        </VentanaModal>
      )}
      {visorFactura && (
        <VisorFactura archivo={visorFactura} propiedadId={id} nombreHacienda={nombreHacienda} tiposHacienda={TIPOS_HACIENDA} soloLectura={soloLectura}
          casillaCarpeta={destinoIrpf(datos?.categorias?.find((c) => Number(c.id) === Number(visorFactura.categoria_id)), t)}
          onCerrar={() => { setVisorFactura(null); cargar(); }} onGuardado={() => {}} onDescargar={(a) => descargar(a)}
          onDatos={onLeer && !soloLectura ? (a) => { setVisorFactura(null); onLeer(a); } : null} />
      )}
      {!subida && <AvisoError>{error}</AvisoError>}
      <AvisoOk>{aviso}</AvisoOk>

      {datos && (
        <Recuadro as="section" aria-label={t('grupos_documentos', 'Grupos de documentos')} className="text-on-surface2">
          {/* Como Bancos y cuentas (04/10/2026): los 3 botones redondos al
              principio y, al lado, el desplegable que filtra los grupos.
                + subir (con el tipo elegido) · lápiz: tipos de documento
                (el elegido, o la lista) · papelera: borrar el tipo elegido. */}
          <div className="flex w-full flex-col items-end gap-4 md:flex-row">
            {!soloLectura && (
              <div className="flex shrink-0 items-center gap-4">
                <BotonAnadir texto={t('subir', 'Subir documentos')} onClick={() => nuevaSubida(datos.categorias.find((c) => c.codigo === filtroTipo) || null)} />
                <Tooltip texto={t('editar_tipos', 'Añadir, cambiar o borrar tipos de documento')}>
                  <Button variant="secondary" isIconOnly rounded="full" onClick={() => setEditandoTipos(filtroTipo || true)}
                    aria-label={t('editar_tipos', 'Añadir, cambiar o borrar tipos de documento')} className="h-[45px] w-[45px] shrink-0">
                    <Pencil size={18} />
                  </Button>
                </Tooltip>
                <Tooltip texto={filtroTipo ? t('borrar_tipo', 'Borrar el tipo elegido') : t('elige_tipo_borrar', 'Elige un tipo en el desplegable para borrarlo')}>
                  <button type="button" onClick={borrarTipoElegido} disabled={!filtroTipo || TIPOS_FIJOS.includes(filtroTipo)}
                    aria-label={t('borrar_tipo', 'Borrar el tipo elegido')}
                    className="grid h-[45px] w-[45px] shrink-0 place-items-center rounded-full border-2 border-destructive-border bg-destructive text-on-destructive transition-colors hover:border-on-background disabled:cursor-not-allowed disabled:opacity-40">
                    <Trash2 size={19} />
                  </button>
                </Tooltip>
              </div>
            )}
            {/* Botón «C» (11/12/2026, petición del usuario): a qué casilla IRPF va cada carpeta de facturas y qué
                facturas tienen casilla propia. Solo consulta. */}
            {tipoHacienda && tabla === 'im_property' && (
              <Tooltip texto={t('casillas_boton', 'Ver a qué casilla IRPF va cada carpeta y las facturas con casilla propia')}>
                <Button variant="secondary" isIconOnly rounded="full" onClick={() => setVerCasillas(true)}
                  aria-label={t('casillas_boton', 'Ver a qué casilla IRPF va cada carpeta y las facturas con casilla propia')} className="h-[45px] w-[45px] shrink-0 text-lg font-black">
                  C
                </Button>
              </Tooltip>
            )}
            <Tooltip texto={t('recargar', 'Recargar la lista')}>
              <Button variant="secondary" isIconOnly rounded="full" onClick={recargar} disabled={recargando}
                aria-label={t('recargar', 'Recargar la lista')} className="h-[45px] w-[45px] shrink-0">
                <RotateCw size={18} className={recargando ? 'animate-spin' : ''} />
              </Button>
            </Tooltip>
            <div className="w-full flex-1 space-y-1.5">
              <label htmlFor={`filtro-tipo-${tabla}-${id}`} className="ml-1 text-[11px] font-black uppercase tracking-widest">{t('grupos_documentos', 'Grupos de documentos')}</label>
              <div className="relative">
                <SelectLista id={`filtro-tipo-${tabla}-${id}`} value={filtroTipo} onChange={setFiltroTipo}
                  className="input-base h-[45px] w-full rounded-xl border-border bg-background px-4 text-sm font-bold"
                  opciones={[{ value: '', label: t('todos_tipos', 'Todos los tipos') }, ...datos.categorias.map((c) => {
                    const falta = !sinObligatorio && datos.faltan.some((f) => f.id === c.id);
                    const n = (datos.archivos || []).filter((x) => x.categoria_id === c.id).length;
                    return { value: c.codigo, label: `${sangria(c)}${nombreCat(c)}${obl(c)}${falta ? ` · ⚠ ${t('falta', 'falta')}` : ` (${n})`}` };
                  })]} />
              </div>
            </div>
          </div>
        </Recuadro>
      )}


      {/* Subida en ventana emergente estándar: zona para arrastrar o elegir del
          explorador (03/10/2026). */}
      {subida && (
        <VentanaEmergente titulo={t('subir', 'Subir documentos')} etiquetaCerrar={t('cerrar', 'Cerrar')} onCerrar={() => !ocupado && setSubida(null)}>
        <form onSubmit={subir} className="space-y-4">
          <AvisoError>{error}</AvisoError>
          {/* Con `destinos`, el primer campo es a qué va (16/10/2026): obligatorio; sin espacio, a la propiedad. */}
          {destinos && (
            <Campo etiqueta={`${destinos.etiqueta} *`}>
              <select required autoFocus value={subida.destino} onChange={(e) => setSubida((x) => ({ ...x, destino: e.target.value }))} className={CLASE_INPUT}>
                <option value="">{t('elige_destino', '— Elige —')}</option>
                {destinos.opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                <option value="base">{destinos.base}</option>
              </select>
            </Campo>
          )}
          {/* Primer campo: el tipo de documento (04/10/2026). Vale para los
              archivos que se añadan; cada uno se puede cambiar abajo. */}
          <Campo etiqueta={t('categoria', 'Tipo de documento')}>
            {/* Lista propia en lugar del <select> del navegador (05/11/2026, petición del usuario):
                la del navegador no avisa al pasar el ratón; esta lee la fila tras 1 s. */}
            <SelectLista value={subida.categoria_id} ariaLabel={t('categoria', 'Tipo de documento')} onChange={(v) => {
              const valor = String(v);
              const c = datos.categorias.find((x) => String(x.id) === valor);
              setSubida((x) => ({
                ...x, categoria_id: valor, confidencial: Boolean(Number(c?.confidencial)),
                detalles: x.detalles.map((d) => (d.categoriaManual || d.carpeta ? d : { ...d, categoria_id: valor })),
              }));
            }} className={CLASE_INPUT}
              opciones={datos.categorias.map((c) => ({ value: String(c.id), label: `${sangria(c)}${nombreCat(c)}${obl(c)}`, resumen: rutaTipo(c) }))} />
          </Campo>
          {(() => {
            const c = categoria(subida.categoria_id);
            if (!c || c.codigo === 'SIN_CLASIFICAR') return null;
            const marca = (k, txt) => (
              <label className="flex items-center gap-2 text-sm font-bold">
                <input type="checkbox" className="h-5 w-5" disabled={guardandoTipo} checked={Boolean(Number(c[k]))}
                  onChange={(e) => cambiarTipo(c, { [k]: e.target.checked })} />{txt}
              </label>
            );
            return (
              <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-border px-4 py-3">
                <legend className="px-2 text-[11px] font-black uppercase tracking-widest">{t('ajustes_tipo', 'Ajustes del tipo (valen para todos sus documentos)')}</legend>
                {!sinObligatorio && marca('obligatorio', t('obligatorio', 'Obligatorio'))}
                {marca('confidencial', t('confidencial_corto', 'Confidencial'))}
                {marca('caduca', t('caduca_tipo', 'Caduca'))}
                {Number(c.caduca) === 1 && (
                  <label className="flex items-center gap-2 text-sm font-bold">
                    {t('avisar_meses', 'Avisar')}
                    <input key={`${c.id}-${c.meses_aviso}`} type="number" min="1" max="24" disabled={guardandoTipo} defaultValue={c.meses_aviso || 2}
                      onBlur={(e) => { const v = Math.min(24, Math.max(1, Number(e.target.value) || 2)); if (v !== Number(c.meses_aviso)) cambiarTipo(c, { meses_aviso: v }); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
                      className={`${CLASE_INPUT} w-20`} />
                    {t('meses_antes', 'meses antes')}
                  </label>
                )}
              </fieldset>
            );
          })()}
          <Campo etiqueta={t('ficheros_1gb', 'Archivos (cualquier tipo menos programas ejecutables; máx. 1 GB cada uno)')}>
            <ZonaArchivos
              carpetas textoCarpeta={t('elegir_carpeta_corto', 'Elegir carpeta')}
              textoAyudaCarpeta={t('ayuda_carpeta', 'Sus subcarpetas pasan a ser subtipos')}
              ficheros={subida.ficheros} onCambio={(lista) => setSubida((s) => { const ficheros = lista.map(conTipo); return { ...s, ficheros, detalles: detallesPara(ficheros, { ...s, detalles: s.ficheros.length === ficheros.length ? s.detalles : s.detalles.filter((_, i) => s.ficheros[i] && ficheros.some((f) => rutaArchivo(f) === rutaArchivo(s.ficheros[i]) && f.size === s.ficheros[i].size)) }) }; })}
              textoPrincipal={t('arrastra', 'Arrastra aquí los archivos')}
              textoSecundario={t('o_elige', 'o pulsa para elegirlos del ordenador')}
              textoQuitar={t('quitar_fichero', 'Quitar')}
              textoRepetidos={t('descartados_repetidos', 'Documentos descartados por repetidos:')}
              comprobarSubidos
              textoYaSubidos={t('ya_subidos', 'Ya están subidos y no se cargarán:')}
              textoComprobando={t('comprobando_subidos', 'Comprobando si ya están subidos…')}
              textoNoLeidos={t('no_leidos', 'No se han podido leer:')}
              textoNadaLeido={t('nada_leido', 'No se ha podido leer nada de lo soltado. Vuelve a soltarlo dentro del recuadro o pulsa para elegirlo del ordenador.')}
              textoCuenta={(n) => (n === 1 ? t('archivos_a_cargar_1', '1 archivo a cargar') : t('archivos_a_cargar', '{n} archivos a cargar').replace('{n}', n))}
            />
          </Campo>
          {esVideoSubida(subida) && listaAutorizaciones(subida.autorizaciones || [], (lista) => setSubida((s) => ({ ...s, autorizaciones: lista })))}
          {/* Botones encima de los datos (04/11/2026, petición del usuario): se ven sin bajar. */}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSubida(null)} disabled={ocupado}>{t('cancelar', 'Cancelar')}</Button>
            <Button type="submit" loading={ocupado} disabled={!subida.ficheros.length || leyendo(subida) || certPendiente(subida) || (esVideoSubida(subida) && !(subida.autorizaciones || []).length)}>{t('subir_boton', 'Subir')}</Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">

            <Campo etiqueta={t('fecha_documento', 'Fecha del documento')}><CampoFecha max={hoy()} value={subida.fecha_documento} onChange={(e) => setSubida((s) => ({ ...s, fecha_documento: e.target.value }))} className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('ejercicio', 'Ejercicio')}><input type="number" min="1990" max="2100" value={subida.ejercicio} onChange={(e) => setSubida((s) => ({ ...s, ejercicio: e.target.value }))} className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('sufijo', 'Sufijo (C1, Contrato 1…)')}><input maxLength={20} value={subida.sufijo} onChange={(e) => setSubida((s) => ({ ...s, sufijo: e.target.value }))} className={CLASE_INPUT} /></Campo>
            {algunaCaduca(subida) && (
              <Campo etiqueta={t('fecha_caducidad', 'Caduca el')}><CampoFecha value={subida.fecha_caducidad} onChange={(e) => setSubida((s) => ({ ...s, fecha_caducidad: e.target.value }))} className={CLASE_INPUT} /></Campo>
            )}
            <div className="sm:col-span-2"><Campo etiqueta={t('descripcion', 'Descripción')}><input maxLength={500} value={subida.descripcion} onChange={(e) => setSubida((s) => ({ ...s, descripcion: e.target.value }))} className={CLASE_INPUT} /></Campo></div>
          </div>
          {/* Un tipo y un nombre por archivo */}
          {subida.ficheros.length > 0 && (
            <div className="space-y-2">
              {subida.ficheros.map((fich, i) => {
                const det = subida.detalles[i] || { categoria_id: subida.categoria_id, nombre: '', nombreManual: false };
                const cambiar = (c) => setSubida((s) => {
                  const detalles = [...s.detalles]; detalles[i] = { ...det, ...c };
                  const conf = detalles.some((d) => Number(categoria(d.categoria_id)?.confidencial) === 1);
                  return { ...s, detalles, confidencial: s.confidencial || conf };
                });
                return (
                  <div key={`${fich.name}-${i}`} className="grid gap-3 rounded-2xl border border-border p-3 sm:grid-cols-2">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-black sm:col-span-2">
                      <span className="truncate">{rutaArchivo(fich)}</span>
                      {leidos.current.get(fich) && (
                        <span className="rounded-full border border-border px-2 py-0.5 text-xs font-bold">
                          {{
                            leyendo: t('leyendo', 'Leyendo la imagen…'),
                            reverso: t('es_reverso', 'Reconocido: reverso (líneas «<<<»)'),
                            domicilio: t('leyendo_domicilio', 'Reverso: leyendo el domicilio…'),
                            anverso: t('es_anverso', 'Sin líneas «<<<»: anverso'),
                            error: t('no_leido', 'No se ha podido leer: elige el tipo'),
                          }[leidos.current.get(fich).estado]}
                        </span>
                      )}
                    </p>
                    {det.sugerida && !estaDentroDe(det.categoria_id, det.sugerida) && !det.sugerenciaVista && (
                      <div role="group" aria-label={t('cambiar_grupo', 'Cambiar de grupo')}
                        className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning-border bg-warning px-4 py-3 text-sm font-bold text-on-warning sm:col-span-2">
                        <span className="min-w-0 flex-1">{t('cambiar_a_grupo', '¿Cambia a grupo {grupo}?').replace('{grupo}', nombreCat(categoria(det.sugerida) || {}))}</span>
                        <Button type="button" size="sm" variant="secondary" onClick={() => cambiar({ categoria_id: String(det.sugerida), categoriaManual: true, sugerenciaVista: true })}>{t('si', 'Sí')}</Button>
                        <Button type="button" size="sm" onClick={() => cambiar({ sugerenciaVista: true })}>{t('no', 'No')}</Button>
                      </div>
                    )}
                    {det.carpeta ? (
                      <Campo etiqueta={t('categoria', 'Tipo de documento')}>
                        <p className="rounded-xl border border-border px-3 py-2 text-sm font-black">
                          {[baseCarpetas(subida) ? nombreCat(baseCarpetas(subida)) : null, ...det.carpeta.partes].filter(Boolean).join(' ↳ ')}
                          <span className="ml-2 text-xs font-bold">({t('de_la_carpeta', 'de la carpeta; se crea si no existe')})</span>
                        </p>
                      </Campo>
                    ) : (
                      <Campo etiqueta={t('categoria', 'Tipo de documento')}>
                        <SelectLista value={det.categoria_id} ariaLabel={t('categoria', 'Tipo de documento')} onChange={(v) => cambiar({ categoria_id: String(v), categoriaManual: true })} className={CLASE_INPUT}
                          opciones={datos.categorias.map((c) => ({ value: String(c.id), label: `${sangria(c)}${nombreCat(c)}${obl(c)}`, resumen: rutaTipo(c) }))} />
                      </Campo>
                    )}
                    <Campo etiqueta={t('nombre_archivo', 'Nombre del archivo')}>
                      <div className="flex items-center gap-2">
                        <input value={det.nombreManual ? det.nombre : nombreDe(det, subida)} placeholder={fich.name.replace(/\.[^.]+$/, '')} maxLength={190}
                          onChange={(e) => cambiar({ nombre: e.target.value, nombreManual: true })} className={CLASE_INPUT} />
                        <Extension nombre={fich.name} />
                      </div>
                    </Campo>
                    {/* El tipo para Hacienda lo define la carpeta (09/12/2026, petición del usuario): se muestra, no se elige. */}
                    {tipoHacienda && (() => {
                      const v = haciendaDeDetalle(det, subida);
                      return (
                        <Campo etiqueta={t('tipo_hacienda', 'Tipo para Hacienda')}>
                          <p className="select-text font-bold">{v ? nombreHacienda(v) : t('hacienda_por_carpeta', 'Lo define la carpeta: elige una carpeta con tipo.')}</p>
                          {v && <span className="mt-1 block text-xs font-bold">{ayudaHacienda(v)}</span>}
                        </Campo>
                      );
                    })()}
                    {categoria(det.categoria_id)?.codigo === 'CERT_DIGITAL' && (
                      <div className="space-y-2 sm:col-span-2">
                        {esP12(fich) && (
                          <Campo etiqueta={t('contrasena_cert', 'Contraseña del certificado')}>
                            <div className="flex flex-wrap gap-2">
                              <div className="min-w-[220px] flex-1">
                                <CampoContrasena valor={det.contrasena || ''} onCambio={(v) => cambiar({ contrasena: v, cert: null, certError: '' })}
                                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); leerCertificado(i); } }}
                                  etiquetaVer={t('ver_contrasena', 'Ver contraseña')} etiquetaOcultar={t('ocultar_contrasena', 'Ocultar contraseña')} />
                              </div>
                              <Button type="button" variant="secondary" size="sm" leftIcon={<KeyRound size={14} />} loading={det.leyendoCert} disabled={!det.contrasena} onClick={() => leerCertificado(i)}>{t('leer_cert', 'Leer certificado')}</Button>
                            </div>
                          </Campo>
                        )}
                        {det.cert && (
                          <p className="rounded-xl border border-success-border px-3 py-2 text-sm font-bold">
                            {t('cert_leido', 'Certificado leído')}: {[det.cert.titular, det.cert.nif && `NIF ${det.cert.nif}`,
                              det.cert.hasta && `${t('caduca', 'caduca')} ${formatFechaDocumento(det.cert.hasta)}`, det.cert.emisor].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {det.certError && <AvisoError>{det.certError}</AvisoError>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {subida.filas?.length > 0 && (
            <div className="rounded-2xl border border-border p-4 text-sm font-bold">
              <p className="font-black">{t('datos_leidos', 'Datos del documento')}</p>
              <p className="mt-1 text-xs">{t('datos_leidos_ayuda', 'Marca los que quieras pasar a la ficha. Se guardan al pulsar «Guardar» en la pestaña Datos.')}</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-table-header text-[11px] uppercase tracking-widest text-on-table-header">
                      <th className="px-2 py-1">{t('usar', 'Usar')}</th><th className="px-2 py-1">{t('campo', 'Campo')}</th>
                      <th className="px-2 py-1">{t('en_ficha', 'En la ficha')}</th><th className="px-2 py-1">{t('en_dni', 'Leído del DNI')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subida.filas.map((f, i) => (
                      <tr key={f.campo} className={`border-b border-border align-top ${i % 2 ? 'bg-table-row-striped text-on-table-row-striped' : 'bg-table-row text-on-table-row'}`}>
                        <td className="px-2 py-1.5">
                          {f.igual ? <span className="text-xs">{t('igual', 'igual')}</span> : (
                            <input type="checkbox" className="h-5 w-5" aria-label={`${t('usar', 'Usar')} ${ETIQUETAS_DOC[f.campo]}`}
                              checked={Boolean(subida.usar?.[f.campo])}
                              onChange={(e) => setSubida((x) => ({ ...x, usar: { ...x.usar, [f.campo]: e.target.checked } }))} />
                          )}
                        </td>
                        <td className="px-2 py-1.5">{ETIQUETAS_DOC[f.campo]}
                          {f.revisar && <span className="ml-1 rounded-full border border-warning-border px-1.5 text-[10px] uppercase">{t('revisar', 'revisar')}</span>}
                          {f.distinto && <span className="ml-1 rounded-full border border-destructive px-1.5 text-[10px] uppercase">{t('distinto', 'distinto')}</span>}
                        </td>
                        <td className="px-2 py-1.5 font-mono">{verValor(f.campo, f.ficha)}</td>
                        <td className="px-2 py-1.5 font-mono">{verValor(f.campo, f.leido)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {esIdentidad(subida) && !subida.mrz && (
            <fieldset className="grid gap-3 rounded-2xl border border-border p-4 sm:grid-cols-3">
              <legend className="px-2 text-[11px] font-black uppercase tracking-widest">{t('datos_documento', 'Datos del documento de identidad (se guardan también en la ficha)')}</legend>
              <Campo etiqueta={t('tipo_documento', 'Tipo de documento')}>
                <select value={subida.doc.tipo_documento} onChange={(e) => setSubida((s) => ({ ...s, doc: { ...s.doc, tipo_documento: e.target.value } }))} className={CLASE_INPUT}>
                  {TIPOS_DOCUMENTO.map((v) => <option key={v} value={v}>{v === 'PASAPORTE' ? t('pasaporte', 'Pasaporte') : v}</option>)}
                </select>
              </Campo>
              <Campo etiqueta={t('numero_documento', 'Nº de documento')}>
                <input value={subida.doc.nif} maxLength={20} onChange={(e) => setSubida((s) => ({ ...s, doc: { ...s.doc, nif: e.target.value.toUpperCase() } }))} className={`${CLASE_INPUT} font-mono`} />
              </Campo>
              <Campo etiqueta={t('fecha_caducidad', 'Caduca el')}>
                <CampoFecha value={subida.doc.fecha_caducidad_doc} onChange={(e) => setSubida((s) => ({ ...s, doc: { ...s.doc, fecha_caducidad_doc: e.target.value } }))} className={CLASE_INPUT} />
              </Campo>
            </fieldset>
          )}
          <Casilla etiqueta={t('confidencial', 'Confidencial (solo lo ven quienes gestionan)')} checked={subida.confidencial} onChange={(v) => setSubida((s) => ({ ...s, confidencial: v }))} />
        </form>
        </VentanaEmergente>
      )}

      {avisoExcluido && <p className="text-xs font-bold uppercase tracking-widest">{avisoExcluido}</p>}
      {/* «Ir a la carpeta» (23/12/2026): lista de carpetas y subcarpetas con documentos; al elegir una, se cierran las demás. */}
      {!bloques && arbol.length > 1 && (() => {
        const opciones = [{ value: '', label: t('todas_carpetas', 'Todas las carpetas') },
          ...arbol.map((f) => ({ value: f.g.codigo, label: `${f.nivel ? `${'\u00A0\u00A0\u00A0'.repeat(f.nivel)}↳ ` : ''}${tc(f.g.codigo, f.g.nombre)} (${f.total})` }))];
        return (
          <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="secondary" leftIcon={<FolderTree size={15} />} onClick={() => setNavegando(true)}
            title={t('navegar_ayuda', 'Ver las carpetas como en el Explorador de archivos e ir a una')}>{t('navegar', 'Navegar')}</Button>
          <label className="flex flex-wrap items-center gap-2">{/* etiqueta y lista en una sola fila (23/12/2026) */}
            <span className="select-text text-[11px] font-black uppercase tracking-widest">{t('ir_carpeta', 'Ir a la carpeta')}</span>
            {/* Con buscador en la primera fila (23/12/2026, petición del usuario): al teclear solo quedan las carpetas con ese texto. */}
            <span style={anchoLista(opciones.map((o) => o.label))} className="inline-block max-w-full">
              <SelectLista value={carpetaVista} onChange={irACarpeta} opciones={opciones} ariaLabel={t('ir_carpeta', 'Ir a la carpeta')}
                buscador textoBuscar={t('buscar_carpeta', 'Buscar carpeta…')}
                className="input-base h-9 w-full rounded-lg border-border bg-background px-2 text-sm font-bold" />
            </span>
          </label>
          </div>
        );
      })()}
      {navegando && (
        <VentanaModal titulo={t('navegar', 'Navegar')} onCerrar={() => setNavegando(false)}>
          <ExploradorDocumentos t={t} inicio={{ tabla, id: Number(id), carpeta: (datos?.categorias || []).find((k) => k.codigo === carpetaVista)?.id || null }}
            onCarpeta={irDesdeExplorador} textoCarpeta={t('ir_a_carpeta', 'Ver esta carpeta: {c}')} />
        </VentanaModal>
      )}

      {/* Expandir / compactar todos los grupos de golpe (09/10/2026). */}
      {(arbol.length > 0 || (porAnyo && filtroAnyo)) && (
        <div className="flex flex-wrap items-center gap-2">
          {porAnyo && (
            <label className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest">
              {t('ejercicio', 'Ejercicio')}
              <select value={filtroAnyo} onChange={(e) => { setFiltroAnyo(e.target.value); setAnyosCambiados(new Set()); }}
                className="input-base h-8 rounded-lg border-border bg-background px-2 text-sm font-bold normal-case tracking-normal">
                <option value="">{t('todos_ejercicios', 'Todos los años')}</option>
                {[...new Set((datos?.archivos || []).map(anyoDe))].sort((a, b) => (a === 'sin') - (b === 'sin') || Number(b) - Number(a))
                  .map((y) => <option key={y} value={y}>{y === 'sin' ? t('sin_anyo', 'Sin año') : y}</option>)}
              </select>
            </label>
          )}
          <Button type="button" size="sm" variant="secondary" leftIcon={<ChevronsUpDown size={16} />} onClick={() => { setCarpetaVista(''); setPlegados(new Set()); setAnyosCambiados(new Set()); }}>
            {t('expandir_todos', 'Expandir todos')}
          </Button>
          <Button type="button" size="sm" variant="secondary" leftIcon={<ChevronsDownUp size={16} />} onClick={() => setPlegados(new Set(bloques ? [...bloques.map((b) => `destino|${b.id}`), ...bloques.flatMap((b) => b.arbol.map((f) => `${b.id}|${f.g.codigo}`))] : arbol.map((f) => f.g.codigo)))}>
            {t('compactar_todos', 'Compactar todos')}
          </Button>
        </div>
      )}
      {porCategoria.length === 0 && <p className="text-xs font-bold uppercase tracking-widest">{t('sin_documentos', 'Todavía no hay documentos.')}</p>}

      {filtroTipo && !arbol.length && (
        <p className="flex items-center gap-2 text-sm font-bold">
          {t('sin_docs_tipo', 'No hay documentos de este tipo.')}
          {!soloLectura && <Button size="xs" leftIcon={<Upload size={14} />} onClick={() => nuevaSubida(datos.categorias.find((c) => c.codigo === filtroTipo))}>{t('subir', 'Subir documentos')}</Button>}
        </p>
      )}
      {bloques ? bloques.map((b) => {
        const k = `destino|${b.id}`;
        const total = b.porCategoria.reduce((n, g) => n + g.archivos.length, 0);
        return (
          <section key={k} className="space-y-2">
            {/* Primer nivel con destinos (16/10/2026): el espacio o la propiedad; dentro, sus tipos. */}
            <h3 className="flex items-center gap-3 rounded-2xl border-2 border-border px-4 py-2.5 text-sm font-black uppercase tracking-widest text-on-surface2">
              <button type="button" onClick={() => plegar(k)} aria-expanded={!plegados.has(k)}
                aria-label={plegados.has(k) ? t('desplegar_grupo', 'Mostrar documentos') : t('plegar_grupo', 'Ocultar documentos')}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors hover:bg-surface-hover hover:text-on-surface-hover">
                <ChevronRight size={18} className={`transition-transform ${plegados.has(k) ? '' : 'rotate-90'}`} />
              </button>
              {!soloLectura && (
                <button type="button" onClick={() => nuevaSubida(null, b.id)}
                  aria-label={t('subir_a', 'Subir a «{d}»').replace('{d}', b.nombre)} title={t('subir_a', 'Subir a «{d}»').replace('{d}', b.nombre)}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-current transition-colors hover:bg-surface-hover hover:text-on-surface-hover">
                  <Plus size={16} />
                </button>
              )}
              <span>{b.nombre} ({total})</span>
            </h3>
            {!plegados.has(k) && <div className="space-y-2 pl-4">{pintarArbol(visiblesDe(b.arbol, `${b.id}|`), `${b.id}|`, b.id)}</div>}
          </section>
        );
      }) : pintarArbol(visiblesDe(arbol))}

      {lote && (
        <VentanaModal ancho="max-w-lg" titulo={t('lote_titulo', 'Cambiar «{g}» ({n} documentos)').replace('{g}', lote.titulo).replace('{n}', lote.archivos.length)} onCerrar={() => !ocupado && setLote(null)}>
          <AvisoError>{error}</AvisoError>
          <form onSubmit={guardarLote} className="mt-3 space-y-3">
            <p className="text-xs font-bold">{t('lote_ayuda2', 'Se cambian todos los documentos de este grupo. Si dejas un campo en blanco, se quita.')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo etiqueta={t('ejercicio', 'Ejercicio')}>
                <input inputMode="numeric" maxLength={4} value={lote.ejercicio} onChange={(e) => setLote((l) => ({ ...l, ejercicio: e.target.value.replace(/\D/g, '') }))} className={`${CLASE_INPUT} font-mono`} />
              </Campo>
              <Campo etiqueta={t('sufijo', 'Sufijo (C1, contrato 1…)')}>
                <input maxLength={20} value={lote.sufijo} onChange={(e) => setLote((l) => ({ ...l, sufijo: e.target.value.toUpperCase() }))} className={`${CLASE_INPUT} font-mono`} />
              </Campo>
            </div>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={() => setLote(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" loading={ocupado}>{t('guardar', 'Guardar')}</Button>
            </div>
          </form>
        </VentanaModal>
      )}

      {edicion && (
        // Ventana propia (18/10/2026): antes el formulario salía al final de la lista y, con muchos documentos, parecía que no pasaba nada.
        <VentanaModal ancho="max-w-3xl" titulo={t('editar_titulo', 'Editar «{nombre}»').replace('{nombre}', edicion.archivo.nombre_original)} onCerrar={() => !ocupado && setEdicion(null)}>
        <AvisoError>{error}</AvisoError>
        <form onSubmit={guardarEdicion} className="mt-3 space-y-3">
          {destinos && (
            <Campo etiqueta={destinos.etiqueta}>
              <select value={edicion.destino} onChange={(e) => setEdicion((s) => ({ ...s, destino: e.target.value }))} className={CLASE_INPUT}>
                {destinos.opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                <option value="base">{destinos.base}</option>
              </select>
            </Campo>
          )}
          {/* El tipo (etiqueta) es el primer campo (04/10/2026). Al cambiarlo, la casilla IRPF vuelve a la de la carpeta
              nueva (14/12/2026, petición del usuario): antes se quedaba la propia del tipo anterior. */}
          <Campo etiqueta={t('categoria', 'Tipo de documento')}>
            <SelectLista value={edicion.campos.categoria_id} ariaLabel={t('categoria', 'Tipo de documento')} onChange={(v) => setEdicion((s) => ({ ...s, campos: { ...s.campos, categoria_id: Number(v), ...(Number(v) !== Number(s.campos.categoria_id) ? { casilla_irpf: '' } : {}) } }))} className={CLASE_INPUT}
              opciones={[
                ...(!datos.categorias.some((c) => c.id === Number(edicion.campos.categoria_id)) ? [{ value: edicion.campos.categoria_id, label: edicion.archivo.categoria_nombre }] : []),
                ...datos.categorias.map((c) => ({ value: c.id, label: `${sangria(c)}${nombreCat(c)}`, resumen: rutaTipo(c) })),
              ]} />
          </Campo>
          {/* Casilla IRPF (11/12/2026, petición del usuario): debajo del tipo, en las facturas de gasto corriente. Por
              defecto la de su carpeta (más suave); si se elige una, manda sobre la de la carpeta. */}
          {tipoHacienda && (haciendaDe(edicion.campos.categoria_id) || edicion.campos.tipo_hacienda) === 'GASTO_CORRIENTE' && (
            <Campo etiqueta={t('casilla_irpf', 'Casilla IRPF')}>
              <CampoCasillaIrpf valor={edicion.campos.casilla_irpf || ''} t={t}
                carpeta={destinoIrpf(datos.categorias.find((c) => Number(c.id) === Number(edicion.campos.categoria_id)), t)}
                onCambiar={(v) => setEdicion((s) => ({ ...s, campos: { ...s.campos, casilla_irpf: v } }))} />
            </Campo>
          )}
          <Campo etiqueta={t('nombre_archivo', 'Nombre del archivo')}>
            <div className="flex gap-2">
              <input value={edicion.campos.nombre} maxLength={190} onChange={(e) => setEdicion((s) => ({ ...s, campos: { ...s.campos, nombre: e.target.value } }))} className={CLASE_INPUT} />
              <Extension ext={edicion.archivo.extension} nombre={edicion.archivo.nombre_original} />
              {/* 17/11/2026 (petición del usuario): desactivado si el tipo no tiene plantilla de nombre,
                  y en «outline» como los demás botones de acción dentro de un campo. */}
              {(() => {
                const propuesto = nombrePropuesto(categoria(edicion.campos.categoria_id)?.codigo, datos?.objeto, edicion.campos);
                return (
                  <Tooltip texto={propuesto
                    ? t('nombre_propuesto_ayuda', 'Pone el nombre según la plantilla del tipo de documento')
                    : t('nombre_propuesto_sin_plantilla', 'Este tipo de documento no tiene plantilla de nombre')}>
                    <Button type="button" variant="outline" size="sm" disabled={!propuesto}
                      onClick={() => setEdicion((s) => ({ ...s, campos: { ...s.campos, nombre: nombrePropuesto(categoria(s.campos.categoria_id)?.codigo, datos?.objeto, s.campos) || s.campos.nombre } }))}>
                      {t('nombre_propuesto', 'Nombre propuesto')}
                    </Button>
                  </Tooltip>
                );
              })()}
            </div>
          </Campo>
          {/* El tipo para Hacienda lo define la carpeta elegida (09/12/2026): se muestra, no se edita. */}
          {tipoHacienda && (() => {
            const v = haciendaDe(edicion.campos.categoria_id) || edicion.campos.tipo_hacienda || '';
            return (
              <Campo etiqueta={t('tipo_hacienda', 'Tipo para Hacienda')}>
                <p className="select-text font-bold">{v ? nombreHacienda(v) : t('hacienda_por_carpeta', 'Lo define la carpeta: elige una carpeta con tipo.')}</p>
                {v && <span className="mt-1 block text-xs font-bold">{ayudaHacienda(v)}</span>}
              </Campo>
            );
          })()}
          {Number(edicion.archivo.cifrado) === 1 && /\.(p12|pfx)$/i.test(edicion.archivo.nombre_original || '') && (
            <Campo etiqueta={t('nueva_contrasena', 'Nueva contraseña del certificado (vacío = no cambia)')}>
              <CampoContrasena valor={edicion.campos.contrasena || ''} onCambio={(v) => setEdicion((s) => ({ ...s, campos: { ...s.campos, contrasena: v } }))}
                etiquetaVer={t('ver_contrasena', 'Ver contraseña')} etiquetaOcultar={t('ocultar_contrasena', 'Ocultar contraseña')} />
            </Campo>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo etiqueta={t('fecha_documento', 'Fecha del documento')}><CampoFecha value={edicion.campos.fecha_documento} onChange={(e) => setEdicion((s) => ({ ...s, campos: { ...s.campos, fecha_documento: e.target.value } }))} className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('ejercicio', 'Ejercicio')}><input type="number" min="1990" max="2100" value={edicion.campos.ejercicio} onChange={(e) => setEdicion((s) => ({ ...s, campos: { ...s.campos, ejercicio: e.target.value } }))} className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('sufijo', 'Sufijo (C1, Contrato 1…)')}><input maxLength={20} value={edicion.campos.sufijo} onChange={(e) => setEdicion((s) => ({ ...s, campos: { ...s.campos, sufijo: e.target.value } }))} className={CLASE_INPUT} /></Campo>
            <Campo etiqueta={t('fecha_caducidad', 'Caduca el')}><CampoFecha value={edicion.campos.fecha_caducidad} onChange={(e) => setEdicion((s) => ({ ...s, campos: { ...s.campos, fecha_caducidad: e.target.value } }))} className={CLASE_INPUT} /></Campo>
            {/* Nº de póliza (23/12/2026): en los documentos de «Póliza de seguro»; con él, Conciliaciones enlaza las primas del banco. */}
            {categoria(edicion.campos.categoria_id)?.codigo === 'SEGURO_HOGAR' && (
              <Campo etiqueta={t('poliza_numero', 'Nº de póliza')}><input maxLength={40} value={edicion.campos.poliza_numero || ''} onChange={(e) => setEdicion((s) => ({ ...s, campos: { ...s.campos, poliza_numero: e.target.value } }))} className={`${CLASE_INPUT} font-mono`} /></Campo>
            )}
            <div className="sm:col-span-2"><Campo etiqueta={t('descripcion', 'Descripción')}><input maxLength={500} value={edicion.campos.descripcion} onChange={(e) => setEdicion((s) => ({ ...s, campos: { ...s.campos, descripcion: e.target.value } }))} className={CLASE_INPUT} /></Campo></div>
          </div>
          {esVideoCat(edicion.campos.categoria_id) && listaAutorizaciones(edicion.campos.autorizaciones || [], (lista) => setEdicion((s) => ({ ...s, campos: { ...s.campos, autorizaciones: lista } })))}
          <Casilla etiqueta={t('confidencial', 'Confidencial (solo lo ven quienes gestionan)')} checked={edicion.campos.confidencial} onChange={(v) => setEdicion((s) => ({ ...s, campos: { ...s.campos, confidencial: v } }))} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEdicion(null)}>{t('cancelar', 'Cancelar')}</Button>
            <Button type="submit" loading={ocupado}>{t('guardar', 'Guardar')}</Button>
          </div>
        </form>
        </VentanaModal>
      )}

      {editandoTipos && (
        <TiposDocumento tabla={tabla} t={t} nombreCat={nombreCat} onCerrar={() => setEditandoTipos(false)} onCambio={cargar}
          cuentas={(datos?.archivos || []).reduce((n, a) => ({ ...n, [a.categoria_id]: (n[a.categoria_id] || 0) + 1 }), {})}
          editarCodigo={typeof editandoTipos === 'string' ? editandoTipos : null} sinObligatorio={sinObligatorio}
          grupo={grupo} excluirGrupo={excluirGrupo} />
      )}

      {/* Papelera de un documento con enlaces (20/11/2026): lista de los enlaces que se eliminarán. */}
      {retencion?.confirmar && retencion.enlaces?.length > 0 && (
        <VentanaEmergente titulo={t('papelera_enlaces_titulo', 'Mover a la papelera')} etiquetaCerrar={t('cancelar', 'Cancelar')} onCerrar={() => setRetencion(null)}>
          <div className="space-y-4">
            <p className="select-text text-sm font-bold">{retencion.mensaje}</p>
            <p className="select-text text-sm font-black">{t('papelera_enlaces', 'Este documento tiene enlaces en otros tipos. Al enviarlo a la papelera se eliminarán:')}</p>
            <ul className="space-y-1">
              {retencion.enlaces.map((e) => (
                <li key={e.enlace_id} className="select-text rounded-xl border border-border px-3 py-2 text-sm font-bold">
                  {rutaCat(e.categoria_id)}{e.enlace_nombre ? ` · «${e.enlace_nombre}»` : ''}
                </li>
              ))}
            </ul>
            <p className="select-text text-xs font-bold">{t('papelera_enlaces_nota', 'Si después restauras el documento, los enlaces no vuelven: habrá que crearlos otra vez.')}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRetencion(null)}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="button" variant="destructive" autoFocus onClick={papeleraConfirmada}>{t('eliminar', 'Eliminar')}</Button>
            </div>
          </div>
        </VentanaEmergente>
      )}
      {/* Enlace a otro tipo, o su nombre (19/11/2026). */}
      {enlace && (
        <VentanaEmergente
          titulo={(enlace.enlace_id ? t('enlace_renombrar_titulo', 'Nombre del enlace a «{nombre}»') : t('enlazar_titulo', 'Que «{nombre}» se vea también en…')).replace('{nombre}', enlace.archivo.nombre_original)}
          etiquetaCerrar={t('cerrar', 'Cerrar')} onCerrar={() => !ocupado && setEnlace(null)}>
          <form onSubmit={guardarEnlace} className="space-y-4">
            <AvisoError>{error}</AvisoError>
            {!enlace.enlace_id && <p className="text-sm font-bold">{t('enlazar_ayuda', 'El documento no se copia ni se mueve: sigue donde está y aquí aparece un enlace.')}</p>}
            {!enlace.enlace_id && (
              <Campo etiqueta={`${t('enlace_tipo', 'Tipo donde se verá')} *`}>
                <SelectLista value={enlace.categoria_id} ariaLabel={t('enlace_tipo', 'Tipo donde se verá')} onChange={(v) => setEnlace((s) => ({ ...s, categoria_id: String(v) }))} className={CLASE_INPUT}
                  opciones={[{ value: '', label: t('elige_destino', '— Elige —') }, ...tiposParaEnlazar(enlace.archivo).map((c) => ({ value: String(c.id), label: `${sangria(c)}${nombreCat(c)}`, resumen: rutaTipo(c) }))]} />
              </Campo>
            )}
            <Campo etiqueta={t('enlace_nombre', 'Nombre del enlace (opcional; vacío = el del documento)')}>
              <input maxLength={190} autoFocus={Boolean(enlace.enlace_id)} value={enlace.nombre} onChange={(e) => setEnlace((s) => ({ ...s, nombre: e.target.value }))} className={CLASE_INPUT} />
            </Campo>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEnlace(null)} disabled={ocupado}>{t('cancelar', 'Cancelar')}</Button>
              <Button type="submit" loading={ocupado} disabled={!enlace.enlace_id && !enlace.categoria_id}>{enlace.enlace_id ? t('guardar', 'Guardar') : t('enlazar_boton', 'Enlazar')}</Button>
            </div>
          </form>
        </VentanaEmergente>
      )}
      {vinculo && (
        <Recuadro as="form" onSubmit={vincular} className="space-y-3">
          <h3 className="font-black tracking-tight text-on-surface2">{t('vincular_titulo', 'Que «{nombre}» se vea también en…').replace('{nombre}', vinculo.archivo.nombre_original)}</h3>
          <Campo etiqueta={t('entidad', 'Entidad')}>
            <select value={vinculo.entidad_id} onChange={(e) => setVinculo((s) => ({ ...s, entidad_id: e.target.value }))} className={CLASE_INPUT}>
              <option value="">—</option>
              {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </Campo>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setVinculo(null)}>{t('cancelar', 'Cancelar')}</Button>
            <Button type="submit" loading={ocupado} disabled={!vinculo.entidad_id}>{t('vincular_boton', 'Vincular')}</Button>
          </div>
        </Recuadro>
      )}
    </div>
  );
}
