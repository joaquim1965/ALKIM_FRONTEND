/**
 * ZonaArchivos — zona estándar para elegir archivos (03/10/2026).
 *
 * Un recuadro grande donde se pueden SOLTAR archivos arrastrados o PULSAR para
 * abrir el explorador del ordenador. Debajo, la lista de lo elegido con un
 * botón para quitar cada uno. Se usa dentro de VentanaEmergente para subir
 * documentos (components/Documentos/DocumentosObjeto.jsx).
 *
 *   <ZonaArchivos ficheros={lista} onCambio={setLista} multiple
 *     textoPrincipal="Arrastra aquí los archivos" textoSecundario="o pulsa para elegirlos" />
 *
 * Repetidos (05/10/2026): un archivo con el MISMO nombre, tamaño y MD5 que otro
 * ya elegido (en esta tanda o en una anterior) se descarta y se avisa:
 * «Documentos descartados por repetidos: …».
 *
 * Carpetas (09/10/2026): con `carpetas`, se puede SOLTAR una carpeta (o varias)
 * o elegirla con el botón «Elegir carpeta»; entran todos los archivos de dentro,
 * también los de sus subcarpetas. Cada archivo lleva su ruta relativa
 * («FOTOS ACTUALES/COCINA/foto.jpg»): `rutaArchivo(f)`. Se saltan los archivos
 * de sistema (desktop.ini, Thumbs.db, .DS_Store, ~$…).
 *
 * No leídos (19/11/2026, petición del usuario): si algo de lo soltado o elegido no se
 * puede leer, ya no se calla: sale un aviso como el de repetidos, «No se han podido
 * leer: …»; y si no se ha podido leer nada, se dice también.
 *
 * Ya subidos (30/11/2026, petición del usuario): con `comprobarSubidos`, al soltar o elegir
 * archivos se calcula su huella SHA-256 (utils/huella.js) y se pregunta al servidor
 * (POST /files/huellas) si ya hay un documento igual. Los que ya están subidos se apartan de
 * la lista y se avisa con la RUTA COMPLETA de dónde está cada uno (el mismo texto que al
 * pulsar «Subir»: services/avisoRepetido.js), p. ej. «a.pdf» ya está subido como «a.pdf»
 * (Propiedad «3.LOS NARANJOS» › espacio LN-H2, en CONTRATOS ▸ Finalización, 12/11/2026).
 * Si no se puede comprobar (sin conexión, archivo enorme), no se aparta nada: lo para el
 * servidor al subir.
 *
 * Reutilizar (08/12/2026, petición del usuario): con `reutilizarEn` ({ tabla, id }), un archivo que ya
 * está en los documentos de ese objeto y no se usa en ningún dato NO se aparta: se queda en la lista
 * con `archivoExistente = { id, nombre }` y la ventana que lo recibe usa ese documento en vez de subirlo.
 */
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { UploadCloud, X, FileText, FolderOpen } from 'lucide-react';
import { formatTamano } from '../../utils/format';
import { md5Archivo } from '../../utils/md5';
import { huellaArchivo } from '../../utils/huella';
import { apiFetch, authHeaders } from '../../services/api';
import { useTituloConRastro } from '../../contexts/RastroFicha';

/** Ruta del archivo dentro de la carpeta soltada o elegida («CARPETA/SUB/foto.jpg»); si no viene de carpeta, su nombre. */
export const rutaArchivo = (f) => f?._ruta || f?.webkitRelativePath || f?.name || '';
/** Carpetas de la ruta, sin el nombre del archivo: «A/B/x.jpg» → ['A', 'B']. */
export const carpetasDe = (f) => rutaArchivo(f).split('/').slice(0, -1).filter(Boolean);
/** Copia la ruta de un archivo a otro (al rehacer un File con otro tipo). */
export const conRuta = (nuevo, viejo) => { if (nuevo !== viejo && viejo?._ruta) nuevo._ruta = viejo._ruta; return nuevo; };
const ES_DE_SISTEMA = /^(desktop\.ini|thumbs\.db|\.ds_store)$|^~\$|^\./i;

/** Todos los archivos de una entrada soltada (archivo o carpeta, recorriendo subcarpetas). */
// `fallos` recoge las rutas de lo que no se ha podido leer (19/11/2026).
async function leerEntrada(entrada, ruta = '', fallos = []) {
  if (entrada.isFile) {
    return new Promise((ok) => entrada.file((f) => { f._ruta = `${ruta}${f.name}`; ok(ES_DE_SISTEMA.test(f.name) ? [] : [f]); }, () => { fallos.push(`${ruta}${entrada.name}`); ok([]); }));
  }
  if (!entrada.isDirectory) return [];
  const lector = entrada.createReader();
  const hijas = [];
  // readEntries devuelve las entradas a tandas (100 en Chrome): se pide hasta que no quede ninguna.
  for (;;) {
    const tanda = await new Promise((ok) => lector.readEntries(ok, () => { fallos.push(`${ruta}${entrada.name}/`); ok([]); })); // eslint-disable-line no-await-in-loop
    if (!tanda.length) break;
    hijas.push(...tanda);
  }
  const salida = [];
  for (const h of hijas) salida.push(...await leerEntrada(h, `${ruta}${entrada.name}/`, fallos)); // eslint-disable-line no-await-in-loop
  return salida;
}

export default function ZonaArchivos({
  ficheros = [], onCambio, multiple = true, accept, carpetas = false,
  textoCarpeta = 'Elegir carpeta', textoAyudaCarpeta = '',
  textoPrincipal = 'Arrastra aquí los archivos', textoSecundario = 'o pulsa para elegirlos del ordenador',
  textoQuitar = 'Quitar', textoRepetidos = 'Documentos descartados por repetidos:',
  textoNoLeidos = 'No se han podido leer:',
  textoNadaLeido = 'No se ha podido leer nada de lo soltado. Vuelve a soltarlo dentro del recuadro o pulsa para elegirlo del ordenador.',
  textoCuenta = (n) => `${n} ${n === 1 ? 'archivo' : 'archivos'} a cargar`,
  comprobarSubidos = false,
  textoYaSubidos = 'Ya están subidos y no se cargarán:',
  textoComprobando = 'Comprobando si ya están subidos…',
  reutilizarEn = null,
  textoReutilizados = 'Ya estaban subidos sin usar; se usarán los que hay:',
}) {
  const entrada = useRef(null);
  const entradaCarpeta = useRef(null);
  const [encima, setEncima] = useState(false);

  const [repetidos, setRepetidos] = useState([]);
  // Lo que no se ha podido leer (19/11/2026): nombres, o `true` si no se ha leído nada.
  const [noLeidos, setNoLeidos] = useState([]);
  // Ya subidos (30/11/2026): avisos del servidor con la ruta completa de cada uno.
  const [yaSubidos, setYaSubidos] = useState([]);
  const [comprobando, setComprobando] = useState(false);
  const [reutilizados, setReutilizados] = useState([]);

  /** De `lista`, los que ya están subidos: Map(archivo → aviso con la ruta completa). */
  const yaEnServidor = async (lista) => {
    if (!comprobarSubidos || !lista.length) return new Map();
    setComprobando(true); setReutilizados([]);
    try {
      const conHuella = [];
      for (const f of lista) {
        try { const h = await huellaArchivo(f); if (h) conHuella.push({ f, h, nombre: rutaArchivo(f).slice(0, 500) }); } // eslint-disable-line no-await-in-loop
        catch { /* no se ha podido leer: lo comprobará el servidor al subirlo */ }
      }
      if (!conHuella.length) return new Map();
      const r = await apiFetch('/files/huellas', {
        method: 'POST', headers: authHeaders(),
        body: JSON.stringify({ archivos: conHuella.map(({ nombre, h }) => ({ nombre, huella: h })), ...(reutilizarEn ? { reutilizar: reutilizarEn } : {}) }),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) return new Map();
      const datos = b.data || [];
      // Reutilizables: se quedan en la lista, marcados con el documento que ya hay.
      const reut = new Map(datos.filter((d) => d.reutilizable).map((d) => [`${d.nombre}|${d.huella}`, d]));
      const mensajesReut = [];
      for (const x of conHuella) {
        const d = reut.get(`${x.nombre}|${x.h}`);
        if (d) { x.f.archivoExistente = d.data; mensajesReut.push(d.message); }
      }
      setReutilizados(mensajesReut);
      const avisos = new Map(datos.filter((d) => !d.reutilizable).map((d) => [`${d.nombre}|${d.huella}`, d.message]));
      return new Map(conHuella.filter((x) => avisos.has(`${x.nombre}|${x.h}`)).map((x) => [x.f, avisos.get(`${x.nombre}|${x.h}`)]));
    } catch { return new Map(); } finally { setComprobando(false); }
  };

  /** ¿Es igual que otro? Nombre y tamaño primero (rápido); si coinciden, el MD5. */
  // Con carpetas, solo son repetidos si además están en la misma carpeta.
  const igual = async (a, b) => a.name === b.name && a.size === b.size && carpetasDe(a).join('/') === carpetasDe(b).join('/')
    && (await md5Archivo(a)) === (await md5Archivo(b));
  /** Lo soltado: con `carpetas`, se recorren las carpetas; si no, solo los archivos. */
  const soltar = async (dt) => {
    const sueltos = [...(dt.files || [])];   // se copian ya: tras un `await` el navegador vacía `dt`
    const fallos = [];
    try {
      const entradas = carpetas ? [...(dt.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean) : [];
      if (!entradas.length) return await anadir(sueltos, fallos, true);
      const todos = [];
      for (const e of entradas) todos.push(...await leerEntrada(e, '', fallos)); // eslint-disable-line no-await-in-loop
      return await anadir(todos, fallos, true);
    } catch { setRepetidos([]); setYaSubidos([]); setNoLeidos(fallos.length ? fallos : true); return undefined; }
  };

  // `fallos`: lo que ya no se pudo leer antes de llegar aquí; `avisarVacio`: si no llega nada, se dice.
  const anadir = async (lista, fallos = [], avisarVacio = false) => {
    const nuevos = [...lista];
    if (!nuevos.length) { setRepetidos([]); setYaSubidos([]); setNoLeidos(fallos.length ? fallos : avisarVacio); return; }
    if (!multiple) {
      const unico = nuevos.slice(0, 1);
      setRepetidos([]); setNoLeidos(fallos);
      const ya = await yaEnServidor(unico);
      setYaSubidos([...ya.values()]);
      if (!ya.size) onCambio(unico);
      return;
    }
    const aceptados = [...ficheros];
    const fuera = [];
    for (const f of nuevos) {
      let repetido = false;
      try {
        for (const g of aceptados) { if (await igual(f, g)) { repetido = true; break; } } // eslint-disable-line no-await-in-loop
      } catch { fallos.push(rutaArchivo(f)); continue; } // eslint-disable-line no-continue
      if (repetido) fuera.push(f.name); else aceptados.push(f);
    }
    setRepetidos(fuera);
    setNoLeidos(fallos);
    // Los nuevos que ya están subidos se apartan y se avisa dónde están (30/11/2026).
    const ya = await yaEnServidor(aceptados.slice(ficheros.length));
    setYaSubidos([...ya.values()]);
    const finales = ya.size ? aceptados.filter((f) => !ya.has(f)) : aceptados;
    if (finales.length !== ficheros.length) onCambio(finales);
  };

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => entrada.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => { e.preventDefault(); setEncima(false); soltar(e.dataTransfer); }}
        className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors
          ${encima ? 'border-primary bg-surface-hover' : 'border-border bg-surface2 hover:border-on-background'}`}
      >
        <UploadCloud size={40} className="text-on-surface1" />
        <span className="text-base font-black tracking-tight text-on-surface1">{textoPrincipal}</span>
        <span className="text-sm font-bold text-on-surface1">{textoSecundario}</span>
        {ficheros.length > 0 && <span className="text-sm font-black text-on-surface1" aria-live="polite">{textoCuenta(ficheros.length)}</span>}
      </button>
      <input
        ref={entrada} type="file" multiple={multiple} accept={accept} className="hidden"
        onChange={(e) => { anadir(e.target.files); e.target.value = ''; }}
      />
      {carpetas && (
        <>
          {/* Explicación a la derecha del botón, en la misma fila (27/10/2026). */}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => entradaCarpeta.current?.click()}
              className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-bold text-on-surface1 hover:bg-surface-hover hover:text-on-surface-hover">
              <FolderOpen size={16} />{textoCarpeta}
            </button>
            {textoAyudaCarpeta && <span className="text-sm font-bold text-on-surface1">{textoAyudaCarpeta}</span>}
          </div>
          <input ref={entradaCarpeta} type="file" webkitdirectory="" directory="" multiple className="hidden"
            onChange={(e) => { anadir([...e.target.files].filter((f) => !ES_DE_SISTEMA.test(f.name))); e.target.value = ''; }} />
        </>
      )}
      {repetidos.length > 0 && (
        <div role="alert" className="rounded-2xl border border-warning-border bg-warning px-4 py-3 text-sm font-bold text-on-warning">
          {textoRepetidos} {repetidos.join(', ')}
        </div>
      )}
      {comprobando && <div aria-live="polite" className="text-sm font-bold text-on-surface1">{textoComprobando}</div>}
      {yaSubidos.length > 0 && (
        <div role="alert" className="rounded-2xl border border-warning-border bg-warning px-4 py-3 text-sm font-bold text-on-warning">
          <p>{textoYaSubidos}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {yaSubidos.map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        </div>
      )}
      {reutilizados.length > 0 && (
        <div role="status" className="rounded-2xl border border-info-border bg-info px-4 py-3 text-sm font-bold text-on-info select-text">
          <p>{textoReutilizados}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {reutilizados.map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        </div>
      )}
      {(noLeidos === true || noLeidos.length > 0) && (
        <div role="alert" className="rounded-2xl border border-warning-border bg-warning px-4 py-3 text-sm font-bold text-on-warning">
          {noLeidos === true ? textoNadaLeido : `${textoNoLeidos} ${noLeidos.join(', ')}`}
        </div>
      )}
      {ficheros.length > 0 && (
        <ul className="space-y-1">
          {ficheros.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-border bg-surface2 px-3 py-2 text-sm font-bold text-on-surface1">
              <FileText size={16} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{rutaArchivo(f)}</span>
              <span className="shrink-0 font-mono text-xs">{formatTamano(f.size)}</span>
              <button type="button" aria-label={`${textoQuitar} ${f.name}`} title={textoQuitar}
                onClick={() => onCambio(ficheros.filter((_, j) => j !== i))}
                className="rounded-full p-1 hover:bg-surface-hover hover:text-on-surface-hover">
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * VentanaEmergente — popup estándar que se pinta en <body> (portal), para que
 * funcione también abierto desde DENTRO de otra ventana (la ficha con pestañas
 * usa una animación con `transform`, que encierra a los `position: fixed`).
 */
// `cerrarIzquierda` (28/10/2026, petición del usuario): en los visores la X va arriba a la izquierda.
export function VentanaEmergente({ titulo: tituloPropio, onCerrar, etiquetaCerrar = 'Cerrar', ancho = 'max-w-2xl', cerrarIzquierda = false, children }) {
  // Delante del título, la propiedad y la pestaña desde la que se abrió (01/12/2026).
  const titulo = useTituloConRastro(tituloPropio);
  const cerrar = (
    <button type="button" onClick={onCerrar} aria-label={etiquetaCerrar} title={etiquetaCerrar} className="shrink-0 rounded-full p-2 text-on-surface2 transition-colors hover:bg-surface-hover hover:text-on-surface-hover">
      <X size={cerrarIzquierda ? 24 : 20} />
    </button>
  );
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-modal-backdrop/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className={`flex max-h-[92vh] w-full ${ancho} flex-col overflow-hidden rounded-3xl border border-border bg-surface1 shadow-2xl`}>
        <div className={`flex items-center gap-4 border-b border-border bg-surface2 p-5 ${cerrarIzquierda ? '' : 'justify-between'}`}>
          {cerrarIzquierda && cerrar}
          <h2 className="truncate text-xl font-black leading-none tracking-tight text-on-background">{titulo}</h2>
          {!cerrarIzquierda && cerrar}
        </div>
        <div className="custom-scrollbar flex-1 overflow-y-auto p-6 text-on-surface1">{children}</div>
      </div>
    </div>,
    document.body
  );
}
