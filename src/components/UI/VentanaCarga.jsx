/**
 * VentanaCarga — popup estándar para CARGAR un archivo de datos (15/12/2026, petición del usuario).
 *
 * Norma: toda carga de datos (extractos, PDF, Excel, CSV…) se hace en un popup con la zona de
 * ZonaArchivos, donde el archivo se puede ARRASTRAR y soltar o elegir con el explorador.
 * Nada de abrir el explorador directamente desde un botón.
 *
 *   <VentanaCarga titulo="Cargar extracto · ING Severo Ochoa" accept=".pdf,.xlsx"
 *     explicacion="PDF, Excel o Norma 43" onCargar={async (f) => { ... }} onCerrar={() => setAbierta(false)} />
 *
 * `onCargar(fichero)` puede ser asíncrona: mientras dura, los botones se desactivan. Si lanza un
 * error, se enseña dentro de la ventana y no se cierra; si va bien, la ventana se cierra sola.
 */
import React, { useState } from 'react';
import Button from './Button';
import ZonaArchivos, { VentanaEmergente } from './ZonaArchivos';

export default function VentanaCarga({
  titulo, accept, explicacion = '', onCargar, onCerrar,
  textoPrincipal = 'Arrastra aquí el archivo', textoSecundario = 'o pulsa para elegirlo del ordenador',
  textoCargar = 'Cargar', textoCancelar = 'Cancelar', textoCargando = 'Cargando…',
  cerrarAlCargar = true,
}) {
  const [ficheros, setFicheros] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  const cargar = async () => {
    if (!ficheros.length) return;
    setCargando(true); setError('');
    try {
      await onCargar(ficheros[0]);
      if (cerrarAlCargar) onCerrar();
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setCargando(false);
    }
  };

  return (
    <VentanaEmergente titulo={titulo} onCerrar={cargando ? () => {} : onCerrar}>
      <div className="space-y-4">
        {explicacion && <p className="text-sm font-bold select-text">{explicacion}</p>}
        <ZonaArchivos ficheros={ficheros} onCambio={setFicheros} multiple={false} accept={accept}
          textoPrincipal={textoPrincipal} textoSecundario={textoSecundario} />
        {error && (
          <div role="alert" className="rounded-2xl border border-destructive-border bg-destructive px-4 py-3 text-sm font-bold text-on-destructive select-text">{error}</div>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onCerrar} disabled={cargando}>{textoCancelar}</Button>
          <Button onClick={cargar} disabled={!ficheros.length || cargando}>{cargando ? textoCargando : textoCargar}</Button>
        </div>
      </div>
    </VentanaEmergente>
  );
}
