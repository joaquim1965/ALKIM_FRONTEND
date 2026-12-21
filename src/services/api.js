/**
 * api.js
 *
 * Punto único por el que salen todas las llamadas al backend.
 *
 * Además de poner la URL base y las cabeceras, **renueva el token cuando
 * caduca**. El token de acceso dura 30 minutos (`JWT_ACCESS_EXPIRATION` en el
 * backend) y hasta el 22/08/2026 nadie lo renovaba durante la sesión: existía
 * `refreshToken()`, pero solo se llamaba al arrancar la aplicación. El
 * resultado era que media hora después de entrar, con la pestaña abierta,
 * cualquier acción respondía «Token expirado» y no quedaba más remedio que
 * recargar. Con dos pestañas abiertas, las dos.
 *
 * Ahora, ante un 401 por caducidad: se pide un token nuevo con la cookie de
 * refresco y **se reintenta la petición original una sola vez**. El usuario no
 * se entera. Si el refresco también falla —la cookie dura un día—, entonces sí
 * es una sesión terminada: se limpia y se manda al login.
 */

import { esLecturaIa, empezarLecturaIa, terminarLecturaIa } from '../utils/lecturaIa';

// URL base de la API segun el entorno
const API_BASE_URL = import.meta.env.VITE_API_URL || '';

/**
 * Configuracion base para fetch
 * Incluye headers comunes y manejo de credenciales
 */
const defaultOptions = {
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  credentials: 'include', // Incluir cookies (para refresh token)
};

// Las rutas de la propia sesión no pueden intentar renovarse a sí mismas: sería
// una recursión infinita en cuanto el refresco devolviera 401.
const SIN_RENOVACION = ['/auth/refresh', '/auth/login', '/auth/register', '/auth/logout'];

/**
 * Un solo refresco a la vez.
 *
 * Una pantalla lanza varias peticiones en paralelo (bancos, cuentas, tarjetas).
 * Si caducan todas a la vez y cada una pide su propio token, el backend recibe
 * N refrescos simultáneos con la misma cookie y rota el refresh token N veces:
 * el último gana y los demás quedan inválidos. Compartiendo la promesa, se pide
 * una vez y todas esperan el mismo resultado.
 */
let renovacionEnCurso = null;

const renovarToken = () => {
  if (!renovacionEnCurso) {
    renovacionEnCurso = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then(async (respuesta) => {
        const cuerpo = await respuesta.json().catch(() => ({}));
        const nuevo = cuerpo?.data?.accessToken;
        if (!respuesta.ok || !nuevo) throw new Error(cuerpo?.message || 'No se pudo renovar la sesión.');
        localStorage.setItem('accessToken', nuevo);
        return nuevo;
      })
      .finally(() => { renovacionEnCurso = null; });
  }
  return renovacionEnCurso;
};

/** ¿Este 401 es por token caducado, o por falta de permisos? */
const esTokenCaducado = async (respuesta) => {
  if (respuesta.status !== 401) return false;
  // El cuerpo solo se puede leer una vez: se clona para no consumir el original.
  const cuerpo = await respuesta.clone().json().catch(() => ({}));
  const mensaje = String(cuerpo?.message || '');
  return /expirad|expired|caducad/i.test(mensaje) || cuerpo?.code === 'TOKEN_EXPIRED';
};

/**
 * Wrapper de fetch con configuracion por defecto
 * @param {string} endpoint - Endpoint de la API (ej: '/auth/login')
 * @param {Object} options - Opciones de fetch
 * @returns {Promise<Response>} Respuesta de fetch
 */
/**
 * IA saturada (18/10/2026): si el backend responde 503 con code IA_SATURADA (ya ha
 * reintentado 2 veces), se abre la ventana components/IA/ElegirIa.jsx, que registra
 * `window.__elegirIa`. Devuelve el id de la IA elegida (la misma u otra) o null si se
 * cancela; con un id se repite la petición con la cabecera X-IA-Proveedor.
 */
const IA_SATURADA = 'IA_SATURADA';
async function iaElegidaTrasSaturacion(respuesta) {
  if (respuesta.status !== 503 || typeof window === 'undefined' || !window.__elegirIa) return null;
  const cuerpo = await respuesta.clone().json().catch(() => ({}));
  if (cuerpo?.code !== IA_SATURADA) return null;
  return window.__elegirIa({ mensaje: cuerpo.message, proveedor: cuerpo.proveedor || null });
}

// Lectura con IA (20/11/2026): mientras dura, el ratón es el icono del botón «Leer» y al acabar bien suena un ding.
// Va por cada petición real (no por apiFetch entero): si la IA está saturada y se abre la ventana de elegir otra,
// el ratón vuelve a la normalidad mientras se decide.
const baseConAvisoIa = async (endpoint, options) => {
  if (!esLecturaIa(endpoint)) return apiFetchBase(endpoint, options);
  empezarLecturaIa();
  let ok = false;
  try { const r = await apiFetchBase(endpoint, options); ok = r.ok; return r; }
  catch (e) { avisarErrorLecturaIa(e?.message || 'Sin conexión con el servidor'); throw e; }
  finally { terminarLecturaIa(ok); }
};

// Error en una lectura con IA (20/11/2026): ventana components/IA/ErrorLecturaIa.jsx con el error,
// «Cerrar» y «Cambiar modelo». No sale si la IA estaba saturada y se canceló ElegirIa, ni si la
// sesión ha caducado (401: ya se manda al login).
const avisarErrorLecturaIa = (mensaje) => {
  if (typeof window !== 'undefined' && window.__errorLecturaIa) window.__errorLecturaIa({ mensaje });
};
async function revisarErrorLecturaIa(endpoint, respuesta) {
  if (!esLecturaIa(endpoint) || respuesta.ok || respuesta.status === 401) return;
  const b = await respuesta.clone().json().catch(() => ({}));
  if (b?.code === IA_SATURADA) return;
  const e = b?.errors?.[0];
  avisarErrorLecturaIa(e ? `${e.field ? `${e.field}: ` : ''}${e.message}` : (b?.message || `Error ${respuesta.status}`));
}

export const apiFetch = async (endpoint, options = {}) => {
  let respuesta = await baseConAvisoIa(endpoint, options);
  // Mientras la IA esté saturada y el usuario elija una, se repite con esa.
  for (let elegida = await iaElegidaTrasSaturacion(respuesta); elegida; elegida = await iaElegidaTrasSaturacion(respuesta)) {
    respuesta = await baseConAvisoIa(endpoint, { ...options, headers: { ...options.headers, 'X-IA-Proveedor': String(elegida) } });
  }
  await revisarErrorLecturaIa(endpoint, respuesta);
  // Sin conexión con el servidor de archivos (02/12/2026): ventana común «Conexión temporalmente
  // interrumpida» (components/UI/AvisoSinConexion.jsx). «Ver» no: el aviso sale en la pestaña nueva.
  if (respuesta.status === 503 && !/\/descarga\?modo=ver/.test(String(endpoint))) {
    respuesta.clone().json().then((b) => {
      if (b?.code === 'R2_SIN_CONEXION') window.dispatchEvent(new CustomEvent('r2-sin-conexion', { detail: { mensaje: b.message } }));
    }).catch(() => {});
  }
  // Semáforo de subidas (01/11/2026): al borrar, mandar a la papelera o restaurar un archivo desde
  // cualquier pantalla, el círculo rojo y su lista se actualizan al momento.
  if (respuesta.ok && /^\/files\/\d+(\/(restaurar|definitivo))?(\?|$)/.test(String(endpoint))
    && ['DELETE', 'POST'].includes(String(options.method || 'GET').toUpperCase())) {
    window.dispatchEvent(new CustomEvent('subidas-pendientes-cambiadas'));
  }
  // Contadores de las pestañas de la ficha (04/11/2026): cualquier alta, cambio o baja de documentos.
  if (respuesta.ok && /^\/files(\/|\?|$)/.test(String(endpoint)) && !/^\/files\/(urls|certificado|huellas)/.test(String(endpoint))
    && ['DELETE', 'POST', 'PATCH', 'PUT'].includes(String(options.method || 'GET').toUpperCase())) {
    window.dispatchEvent(new CustomEvent('documentos-cambiados', { detail: { metodo: String(options.method).toUpperCase() } }));
  }
  return respuesta;
};

const apiFetchBase = async (endpoint, options = {}) => {
  const url = `${API_BASE_URL}${endpoint}`;

  // Un fichero (FormData) **no puede llevar** `Content-Type: application/json`:
  // el navegador tiene que poner él `multipart/form-data` con su `boundary`, y
  // si la cabecera ya viene puesta no lo hace y el servidor no encuentra el
  // fichero (25/09/2026, carga manual de extractos).
  const esFormulario = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const construir = () => {
    const headers = {
      ...(esFormulario ? {} : defaultOptions.headers),
      ...(localStorage.getItem('empresaActiva') && localStorage.getItem('empresaActiva') !== 'todas'
        ? { 'X-Company-Id': localStorage.getItem('empresaActiva') }
        : {}),
      // Grupo activo (12/10/2026): el servidor nunca enseña nada de otro grupo.
      ...(localStorage.getItem('grupoActivo') ? { 'X-Group-Id': localStorage.getItem('grupoActivo') } : {}),
      ...options.headers,
    };
    if (esFormulario) delete headers['Content-Type'];
    return { ...defaultOptions, ...options, headers };
  };

  const respuesta = await fetch(url, construir());

  if (SIN_RENOVACION.some((ruta) => endpoint.startsWith(ruta))) return respuesta;
  if (!(await esTokenCaducado(respuesta))) return respuesta;

  try {
    const nuevo = await renovarToken();
    const config = construir();
    // Quien llamó calculó su cabecera con el token viejo, antes de salir de
    // aquí. Se reescribe con el recién obtenido.
    if (config.headers.Authorization) config.headers.Authorization = `Bearer ${nuevo}`;
    return await fetch(url, config);
  } catch (error) {
    // La sesión ha terminado de verdad. Se limpia y se vuelve al login, salvo
    // que ya estemos en él (recargar el login en bucle no ayuda a nadie).
    localStorage.removeItem('accessToken');
    if (!window.location.pathname.startsWith('/login')) {
      window.location.assign('/login?expirada=1');
    }
    return respuesta;
  }
};

/**
 * Helper para añadir token de autorizacion a las headers
 * @param {string} token - Access token JWT (opcional, si no se pasa usa localStorage)
 * @returns {Object} Headers con autorizacion
 */
export const authHeaders = (token = null) => {
  const actualToken = token || localStorage.getItem('accessToken');
  return {
    'Authorization': `Bearer ${actualToken}`,
  };
};

export default apiFetch;
