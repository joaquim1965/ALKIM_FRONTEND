/**
 * cursorEspera.js — cursor de «ocupado» (la rueda que gira) mientras dura una tarea (12/12/2026, petición del usuario:
 * al preparar una descarga, p. ej. un ZIP, hasta que se abre la ventana para guardarlo).
 *
 * conEspera(async () => { ... }) → pone la clase `cursor-espera` en <html> (estilo en styles/utilities.css) y la quita
 * al acabar, también si falla. Admite tareas a la vez: el cursor vuelve a la normalidad cuando acaba la última.
 */
let enCurso = 0;

export async function conEspera(tarea) {
  enCurso += 1;
  document.documentElement.classList.add('cursor-espera');
  try {
    return await tarea();
  } finally {
    enCurso = Math.max(0, enCurso - 1);
    if (!enCurso) document.documentElement.classList.remove('cursor-espera');
  }
}

export default conEspera;
