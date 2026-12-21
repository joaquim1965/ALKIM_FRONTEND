/**
 * EditorPlantilla — pestaña «Plantilla» de Cartera ▸ Firmas (19/12/2026): el texto con los campos
 * [[Renta]]. Un Word se trae UNA vez (de Contratos ▸ Plantillas o del ordenador) y desde ahí la
 * plantilla vive en la web. Hay plantillas de documento y de anexo (inventario, autodeclaración).
 */
import React, { useRef, useState } from 'react';
import { Save } from 'lucide-react';
import Button from '../UI/Button';
import { AvisoAtencion, AvisoError, Campo, CLASE_INPUT } from '../UI/TemaPagina';
import ZonaArchivos, { VentanaEmergente } from '../UI/ZonaArchivos';
import { useTmTr } from '../../contexts/TmTrContext';
import { ARRASTRE } from './PestanasDatos';
import EditorTexto from './EditorTexto';

const ESPECIALES = ['Arrendador', 'Inquilinos', 'Avalistas', 'Duración', 'FIRMAS', 'SI AVALISTA', 'SI NO AVALISTA', 'FIN'];

/** Las fotos de un Word llegan a tamaño completo: se reducen a 1000 px para que el PDF se pueda enviar. */
async function reducirImagenes(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  for (const img of doc.querySelectorAll('img')) {
    const datos = await fetch(img.src).then((r) => r.blob()).then(createImageBitmap).then((m) => { // eslint-disable-line no-await-in-loop
      const e = Math.min(1, 1000 / Math.max(m.width, m.height)); const c = document.createElement('canvas');
      c.width = Math.round(m.width * e); c.height = Math.round(m.height * e);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(m, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.8);
    }).catch(() => null);
    if (datos) img.src = datos; else img.remove();
  }
  return doc.body.firstChild.innerHTML;
}

/** Elegir el Word: de la web (Propiedad / Espacio / Nombre) o del ordenador. */
export function TraerWord({ api, onTraido, onCerrar }) {
  const { t } = useTmTr('Firmas');
  const [lista, setLista] = useState(null); const [q, setQ] = useState(''); const [elegido, setElegido] = useState(''); const [tipo, setTipo] = useState('DOCUMENTO');
  const [ficheros, setFicheros] = useState([]); const [error, setError] = useState(''); const [ocupado, setOcupado] = useState(false);
  React.useEffect(() => { api('/firmas/words').then(setLista).catch((e) => { setLista([]); setError(e.message); }); }, [api]);
  const palabras = q.toLowerCase().split(/\s+/).filter(Boolean);
  const visibles = (lista || []).filter((w) => palabras.every((p) => w.etiqueta.toLowerCase().includes(p)));
  const traer = async () => {
    setOcupado(true); setError('');
    try {
      let r;
      if (ficheros[0]) { const f = new FormData(); f.append('tipo', tipo); f.append('archivo', ficheros[0]); r = await api('/firmas/plantillas/fichero', { method: 'POST', body: f }); } else r = await api('/firmas/plantillas/importar', { method: 'POST', body: { archivo_id: Number(elegido), tipo } });
      onTraido({ ...r, contenido: await reducirImagenes(r.contenido) });
    } catch (e) { setError(e.message); setOcupado(false); }
  };
  return (
    <VentanaEmergente titulo={t('traer_word', 'Traer un Word')} onCerrar={onCerrar} ancho="max-w-3xl">
      <div className="space-y-4">
        <AvisoError>{error}</AvisoError>
        <Campo etiqueta={t('que_es', '¿Qué es?')}><select className="input-base px-3 py-2 text-sm" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="DOCUMENTO">{t('tipo_documento', 'Documento (contrato): sin las imágenes, que son firmas pegadas')}</option><option value="ANEXO">{t('tipo_anexo', 'Anexo (inventario, autodeclaración): con sus fotos')}</option></select></Campo>
        <Campo etiqueta={t('buscar', 'Buscar')}><input className={CLASE_INPUT} value={q} onChange={(e) => setQ(e.target.value)} /></Campo>
        <Campo etiqueta={t('propiedad_espacio_nombre', 'Propiedad / Espacio / Nombre')}>
          <select size={8} className={CLASE_INPUT} value={elegido} onChange={(e) => { setElegido(e.target.value); setFicheros([]); }}>
            {visibles.map((w) => <option key={w.id} value={w.id}>{w.etiqueta}</option>)}
          </select>
        </Campo>
        <p role="status" className="select-text text-sm font-bold">{lista === null ? t('cargando', 'Cargando…') : `${visibles.length} Word`}</p>
        <ZonaArchivos ficheros={ficheros} onCambio={(f) => { setFicheros(f); setElegido(''); }} multiple={false} accept=".docx" textoPrincipal={t('arrastra_word', 'O arrastra aquí un Word del ordenador (.docx)')} />
        <div className="flex justify-end gap-3"><Button variant="secondary" onClick={onCerrar}>{t('cancelar', 'Cancelar')}</Button><Button disabled={ocupado || (!elegido && !ficheros.length)} onClick={traer}>{ocupado ? t('leyendo', 'Leyendo…') : t('traer', 'Traer')}</Button></div>
      </div>
    </VentanaEmergente>
  );
}

export default function EditorPlantilla({ plantilla, campos: lista, propiedades, personas, api, onGuardada, onTocada, onCampos, refEditor, resaltar = false, traerValores = null }) {
  const { t } = useTmTr('Firmas');
  const propio = useRef(null); const editor = refEditor || propio;
  const [f, setF] = useState({ tipo: plantilla.tipo || 'DOCUMENTO', nombre: plantilla.nombre, propiedad_id: plantilla.propiedad_id || '', espacio_id: plantilla.espacio_id || ''});
  const [error, setError] = useState(''); const [ocupado, setOcupado] = useState(false); const tocar = () => onTocada(true);
  const cambiar = (x) => { setF((v) => ({ ...v, ...x })); tocar(); };
  const n = { contrato: lista.contrato.map((c) => c.nombre), arrendador: lista.arrendador.map((c) => c.nombre), persona: lista.persona.map((c) => c.nombre) };
  const campos = [
    { grupo: t('general', 'General'), nombres: n.contrato }, { grupo: t('arrendador', 'Arrendador'), nombres: n.arrendador.map((x) => `Arrendador ${x}`) },
    { grupo: t('cada_firma', 'De cada firmante (el párrafo se repite)'), nombres: ['Nombre completo', ...n.persona] },
    { grupo: t('inquilino_2', 'Solo del segundo inquilino'), nombres: ['Nombre completo 2', ...n.persona.map((x) => `${x} 2`)] }, { grupo: t('especiales', 'Especiales'), nombres: ESPECIALES.filter((x) => !n.contrato.includes(x)) },
  ];
  const inq = personas.filter((p) => p.rol !== 'AVALISTA'); const av = personas.filter((p) => p.rol === 'AVALISTA');
  const conEmail = (x, p) => `${x}${p?.email ? ` · ${p.email}` : ''}`;
  const firmas = [{ valor: 'Firma arrendador', texto: t('firma_arrendador', 'Arrendador (firma guardada)') }, ...[1, 2, 3, 4].map((i) => ({ valor: `Firma ${i}`, texto: conEmail(`${t('inquilino', 'Inquilino')} ${i}`, inq[i - 1]) })),
    { valor: 'Firma avalista', texto: conEmail(t('avalista', 'Avalista'), av[0]) }, { valor: 'FIRMAS', texto: t('todas_firmas', 'Cuadro con todas las firmas') }];
  const guardar = async (nueva = false) => {
    setOcupado(true); setError('');
    const cuerpo = { ...f, propiedad_id: f.propiedad_id || null, espacio_id: f.espacio_id || null, archivo_id: plantilla.archivo_id || null, contenido: editor.current.html() };
    try {
      const r = plantilla.id && !nueva ? await api(`/firmas/plantillas/${plantilla.id}`, { method: 'PUT', body: cuerpo }) : await api('/firmas/plantillas', { method: 'POST', body: nueva && plantilla.id && f.nombre === plantilla.nombre ? { ...cuerpo, nombre: `${f.nombre} (2)` } : cuerpo });
      setF((v) => ({ ...v, nombre: r.nombre })); onTocada(false); onGuardada(r);
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  };
  const espacios = propiedades.find((p) => p.id === Number(f.propiedad_id))?.espacios || [];
  return (
    <div className="space-y-3">
      {plantilla.falta_texto && <AvisoError><span className="select-text">{t('falta_texto', 'Ojo: parte del texto de este Word no se ha podido traer (cuadros de texto o formas). Compáralo con el original antes de usarlo.')}</span></AvisoError>}
      {plantilla.imagenes > 0 && <AvisoAtencion><span className="select-text">{plantilla.imagenes} {t('imagenes_fuera', 'imágenes del Word no se han traído (en tus contratos son firmas pegadas). Si falta un logotipo, añádelo con la barra.')}</span></AvisoAtencion>}
      <AvisoError>{error}</AvisoError>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta={t('tipo', 'Tipo')}><select className="input-base px-3 py-2 text-sm" value={f.tipo} onChange={(e) => cambiar({ tipo: e.target.value })}><option value="DOCUMENTO">{t('documento', 'Documento')}</option><option value="ANEXO">{t('anexo', 'Anexo')}</option></select></Campo>
        <Campo etiqueta={t('nombre_plantilla', 'Nombre de la plantilla')} ancho="min-w-72 flex-1"><input className={CLASE_INPUT} value={f.nombre} maxLength={150} onChange={(e) => cambiar({ nombre: e.target.value })} /></Campo>
        <Campo etiqueta={t('propiedad', 'Propiedad')}><select className="input-base px-3 py-2 text-sm" value={f.propiedad_id} onChange={(e) => cambiar({ propiedad_id: e.target.value, espacio_id: '' })}><option value="">{t('todas', 'Todas')}</option>{propiedades.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>
        {f.propiedad_id && <Campo etiqueta={t('espacio', 'Espacio')}><select className="input-base px-3 py-2 text-sm" value={f.espacio_id} onChange={(e) => cambiar({ espacio_id: e.target.value })}><option value="">{t('toda_propiedad', 'Toda la propiedad')}</option>{espacios.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></Campo>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" leftIcon={<Save size={16} />} disabled={ocupado || !f.nombre.trim()} onClick={() => guardar()}>{ocupado ? t('guardando', 'Guardando…') : t('guardar_plantilla', 'Guardar plantilla')}</Button>
        {plantilla.id && <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => guardar(true)}>{t('guardar_como_p', 'Guardar como otra')}</Button>}
        <Button size="sm" variant="secondary" onClick={onCampos}>{t('lista_campos', 'Lista de campos')}</Button>
      </div>
      <EditorTexto ref={editor} traerValores={traerValores} resaltar={resaltar} arrastre={ARRASTRE} inicial={plantilla.contenido} onCambio={tocar} campos={campos} firmas={firmas} etiqueta={t('texto_plantilla', 'Texto de la plantilla')} />
    </div>
  );
}
