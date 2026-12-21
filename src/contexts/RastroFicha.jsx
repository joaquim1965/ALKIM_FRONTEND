/**
 * RastroFicha (01/12/2026, petición del usuario): las ventanas que se abren
 * desde dentro de una ficha (subir documentos, visores…) tapan la cabecera y
 * se pierde en qué propiedad se está. FichaConPestanas publica aquí el nombre
 * de la ficha y la pestaña activa; VentanaEmergente y los visores anteponen
 * ese rastro a su título: «5.Pasaje Oliveras › Documentos › Subir documentos».
 */
import { createContext, useContext } from 'react';

export const RastroFicha = createContext(null);

/** Devuelve el título con el rastro delante (si hay ficha abierta). */
export function useTituloConRastro(titulo) {
  const rastro = useContext(RastroFicha);
  if (!rastro?.ficha) return titulo;
  return [rastro.ficha, rastro.pestana, titulo].filter(Boolean).join(' › ');
}
