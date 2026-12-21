import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/index.css';
import { activarFilaMarcada } from './utils/filaMarcada';
import { activarListasDesplegables } from './utils/listaDesplegable';

// Fila marcada al clicarla, en todas las tablas (14/12/2026).
activarFilaMarcada();

// Listas de los <select> de toda la web: ancho de la opción más larga y lectura al pasar el ratón (20/12/2026).
activarListasDesplegables();

// Aplicar colores personalizados desde localStorage si existen
// La aplicación de temas ahora se centraliza en useStore a través de App.jsx
// para evitar conflictos con variables obsoletas en localStorage.

// También aplicar cuando cambie el tema
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
