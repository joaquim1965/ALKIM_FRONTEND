/**
 * avisoVentana.js — qué hacer con la pestaña que se abre para VER un documento cuando falla
 * (02/12/2026, petición del usuario).
 *
 * La pestaña se abre en el mismo clic, antes de pedir el enlace (si no, el navegador la bloquea).
 * Si el servidor de archivos (R2) no responde, el backend contesta 503 R2_SIN_CONEXION y, en
 * vez de cerrarla o dejarla en blanco, se escribe en ella «Conexión temporalmente interrumpida».
 * Con cualquier otro error, la pestaña se cierra (el aviso sale en la pantalla).
 *
 * Estilo: fondo oscuro, título amarillo y texto blanco brillante (normas del usuario), texto
 * seleccionable para el lector de pantalla.
 */
export const TITULO_SIN_CONEXION = 'Conexión temporalmente interrumpida';

/** ¿El error es la falta de conexión con el servidor de archivos? */
export const esSinConexion = (error) => error?.code === 'R2_SIN_CONEXION'
  || String(error?.message || '').startsWith(TITULO_SIN_CONEXION);

/** Escribe el aviso en la pestaña ya abierta. */
export function avisoEnVentana(ventana, mensaje) {
  try {
    const d = ventana.document;
    d.title = TITULO_SIN_CONEXION;
    d.documentElement.lang = 'es';
    d.body.innerHTML = '';
    d.body.style.cssText = 'margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1220;color:#ffffff;font-family:system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box';
    const caja = d.createElement('main');
    caja.setAttribute('role', 'alert');
    caja.style.cssText = 'max-width:640px;border:2px solid #ffffff;border-radius:16px;padding:32px';
    const h = d.createElement('h1');
    h.textContent = TITULO_SIN_CONEXION;
    h.style.cssText = 'margin:0 0 16px;color:#ffe14d;font-size:28px';
    const p = d.createElement('p');
    p.textContent = mensaje || 'No hay conexión con el servidor de archivos. Vuelve a intentarlo en unos minutos.';
    p.style.cssText = 'margin:0;font-size:20px;font-weight:600;line-height:1.5';
    caja.append(h, p);
    d.body.append(caja);
  } catch { ventana.close(); }
}

/** Tras un error al abrir: aviso en la pestaña si es falta de conexión; si no, se cierra. */
export function ventanaTrasError(ventana, error) {
  if (!ventana) return;
  if (esSinConexion(error)) avisoEnVentana(ventana, error.message);
  else ventana.close();
}
