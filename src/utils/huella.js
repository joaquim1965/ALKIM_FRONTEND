/**
 * huella.js — huella SHA-256 de un archivo, en el navegador (30/11/2026, petición del usuario).
 *
 * Es la misma huella que guarda el servidor en s_files.hash_archivo (services/huellas.js), y
 * sirve para saber, al ELEGIR los archivos, si ya están subidos (ZonaArchivos con
 * `comprobarSubidos` → POST /files/huellas), sin esperar a pulsar «Subir».
 *
 * Usa crypto.subtle del navegador (no instala nada). Devuelve null si no se puede calcular
 * (navegador sin crypto.subtle o archivo de más de MAX_HUELLA): entonces lo comprueba el
 * servidor al subirlo, como siempre.
 *
 * Las fotos se suben NORMALIZADAS (utils/imagenes.js): su huella en el servidor es la de la
 * versión reducida, así que una foto repetida suele avisarse al pulsar «Subir», no antes.
 */
export const MAX_HUELLA = 300 * 1024 * 1024; // 300 MB: crypto.subtle necesita el archivo entero en memoria

export async function huellaArchivo(file) {
  if (!globalThis.crypto?.subtle || !file || file.size > MAX_HUELLA) return null;
  const resumen = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(resumen)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
