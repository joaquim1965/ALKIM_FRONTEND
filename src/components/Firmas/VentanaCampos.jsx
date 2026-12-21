/**
 * VentanaCampos — la lista de campos que se usan siempre (m_signature_field, 19/12/2026).
 * Añadir, renombrar (corrige también las plantillas), ordenar, valor inicial, quitar y cargar o
 * descargar el fichero de texto. Los campos fijos los necesita la web: no se quitan.
 */
import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
import Button from '../UI/Button';
import { AvisoError, AvisoOk, BotonFila, TablaTema, TD, claseFila } from '../UI/TemaPagina';
import { VentanaEmergente } from '../UI/ZonaArchivos';
import { useTmTr } from '../../contexts/TmTrContext';
import { VentanaCampo } from './PestanasDatos';

const GRUPOS = [['GENERAL', 'contrato', 'General'], ['ARRENDADOR', 'arrendador', 'Arrendador'], ['FIRMA', 'persona', 'Cada firma']];
const TIPOS = { texto: 'Texto', fecha: 'Fecha', importe: 'Importe', email: 'Email', dia: 'Día', documento: 'Tipo de documento', tratamiento: 'Don / Doña' };
const ORIGENES = { hoy: 'La fecha de hoy', ultimo: 'Lo último usado en esa propiedad', 'propiedad.iban': 'La cuenta asociada a la propiedad', 'calculo.entrada': 'Igual que la fecha de inicio', 'calculo.fin': 'Un año menos un día tras el inicio', 'calculo.duracion': 'Se calcula con las fechas', 'calculo.fianza': 'Igual que la renta', 'calculo.concepto': 'Código de la propiedad y habitación' };
const deDonde = (c, t) => {
  const grupo = (c.origen || '').split('.')[0];
  if (ORIGENES[c.origen]) return t(`origen_${c.origen.replace('.', '_')}`, ORIGENES[c.origen]);
  if (grupo === 'propiedad') return t('origen_propiedad', 'De la propiedad');
  if (grupo === 'espacio') return t('origen_espacio', 'Del espacio');
  if (grupo === 'titular') return t('origen_titular', 'Del titular');
  if (grupo === 'contacto') return t('origen_contacto', 'Del contacto, si existe');
  return c.valor_defecto || t('origen_mano', 'A mano');
};

export default function VentanaCampos({ campos, api, onCambio, onRenombrar, onCerrar }) {
  const { t } = useTmTr('Firmas');
  const [nuevo, setNuevo] = useState(null); const [error, setError] = useState(''); const [ok, setOk] = useState(''); const [ocupado, setOcupado] = useState(false);
  const fichero = useRef(null);
  const hacer = async (fn) => { setOcupado(true); setError(''); setOk(''); try { const m = await fn(); await onCambio(); if (m) setOk(m); } catch (e) { setError(e.message); } finally { setOcupado(false); } };
  const renombrar = (c) => { const n = window.prompt(t('nombre_nuevo', 'Nombre nuevo del campo. Se cambia también en las plantillas.'), c.nombre); if (n?.trim() && n.trim() !== c.nombre) hacer(() => onRenombrar(c, n.trim())); };
  const inicial = (c) => { const n = window.prompt(`${t('valor_inicial_de', 'Valor inicial de')} «${c.nombre}». ${t('vacio_ninguno', 'Vacío = ninguno.')}`, c.valor_defecto || ''); if (n !== null) hacer(() => api(`/firmas/campos/${c.id}`, { method: 'PUT', body: { valor_defecto: n.trim() || null } }).then(() => t('guardado', 'Guardado.'))); };
  const quitar = (c) => { if (window.confirm(`${t('quitar_campo_seguro', '¿Quitar el campo')} «${c.nombre}»? ${t('quitar_campo_2', 'Se borran también sus valores, salvo en los documentos sin terminar.')}`)) hacer(async () => avisoQuitar(await api(`/firmas/campos/${c.id}`, { method: 'DELETE' }), t)); };
  const bajar = () => hacer(async () => { const { texto } = await api('/firmas/campos/fichero'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`\ufeff${texto}`], { type: 'text/plain;charset=utf-8' })); a.download = 'CAMPOS.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
  const cargar = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const texto = (await f.text()).replace(/^\ufeff/, '');
    if (!window.confirm(t('cargar_seguro', 'La lista quedará como el fichero: se añaden los campos nuevos y se quitan los que no estén. Los fijos se conservan. ¿Seguir?'))) return;
    hacer(async () => { const r = await api('/firmas/campos/fichero', { method: 'POST', body: { texto } }); return [`${t('anadidos', 'Añadidos')}: ${r.anadidos.join(', ') || 0}`, `${t('quitados', 'Quitados')}: ${[...r.quitados, ...r.ocultos].join(', ') || 0}`, ...r.avisos].join('. '); });
  };
  return (
    <VentanaEmergente titulo={t('lista_campos', 'Lista de campos')} onCerrar={onCerrar} ancho="max-w-4xl">
      <div className="space-y-5">
        <p className="select-text text-sm font-bold">{t('lista_ayuda', 'Estos campos salen en todos los documentos nuevos. Los fijos no se pueden quitar, porque la web los necesita para enviar el link y crear el contrato.')}</p>
        <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError><AvisoOk>{ok ? <span className="select-text">{ok}</span> : null}</AvisoOk>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" leftIcon={<Download size={16} />} disabled={ocupado} onClick={bajar}>{t('bajar_txt', 'Descargar .txt')}</Button>
          <Button size="sm" variant="secondary" leftIcon={<FileUp size={16} />} disabled={ocupado} onClick={() => fichero.current.click()}>{t('cargar_txt', 'Cargar .txt')}</Button>
          <input ref={fichero} type="file" accept=".txt" className="hidden" onChange={cargar} />
        </div>
        {GRUPOS.map(([g, parte, titulo]) => (
          <section key={g} className="space-y-2">
            <div className="flex items-center justify-between gap-3"><h3 className="select-text font-black">{t(`grupo_${g}`, titulo)}</h3><Button size="sm" leftIcon={<Plus size={16} />} disabled={ocupado} onClick={() => setNuevo(g)}>{t('anadir_campo', 'Añadir campo')}</Button></div>
            <TablaTema columnas={[{ texto: t('acciones', 'Acciones') }, { texto: t('nombre', 'Nombre') }, { texto: t('tipo', 'Tipo') }, { texto: t('de_donde', 'De dónde sale el valor') }]}>
              {campos[parte].map((c, i) => (
                <tr key={c.id} className={claseFila(i)}>
                  <td className={`${TD} whitespace-nowrap`}><span className="flex gap-1">
                    <BotonFila icono={<ArrowUp size={16} />} titulo={`${t('subir', 'Subir')} ${c.nombre}`} disabled={ocupado || i === 0} onClick={() => hacer(() => api(`/firmas/campos/${c.id}/mover`, { method: 'POST', body: { sentido: -1 } }).then(() => ''))} />
                    <BotonFila icono={<ArrowDown size={16} />} titulo={`${t('bajar', 'Bajar')} ${c.nombre}`} disabled={ocupado || i === campos[parte].length - 1} onClick={() => hacer(() => api(`/firmas/campos/${c.id}/mover`, { method: 'POST', body: { sentido: 1 } }).then(() => ''))} />
                    <BotonFila icono={<Pencil size={16} />} titulo={`${t('renombrar', 'Renombrar')} ${c.nombre}`} disabled={ocupado} onClick={() => renombrar(c)} />
                    {!c.fijo && <BotonFila icono={<Trash2 size={16} />} titulo={`${t('quitar', 'Quitar')} ${c.nombre}`} disabled={ocupado} onClick={() => quitar(c)} />}
                  </span></td>
                  <td className={`${TD} select-text font-bold`}>{c.nombre}{c.fijo ? ` · ${t('fijo', 'fijo')}` : ''}</td><td className={`${TD} select-text`}>{t(c.tipo === 'documento' ? 'tipo_documento_id' : `tipo_${c.tipo}`, TIPOS[c.tipo])}</td>
                  <td className={TD}>{!c.origen && ['texto', 'dia'].includes(c.tipo) ? <BotonFila texto={deDonde(c, t)} titulo={`${t('valor_inicial_de', 'Valor inicial de')} ${c.nombre}: ${c.valor_defecto || t('ninguno', 'ninguno')}`} disabled={ocupado} onClick={() => inicial(c)} /> : <span className="select-text">{deDonde(c, t)}</span>}</td>
                </tr>
              ))}
            </TablaTema>
          </section>
        ))}
      </div>
      {nuevo && <VentanaCampo grupo={nuevo} onCerrar={() => setNuevo(null)} onAnadir={async (c) => { const { siempre, ...x } = c; await api('/firmas/campos', { method: 'POST', body: x }); await onCambio(); setOk(`${t('campo_anadido', 'Campo añadido')}: ${c.nombre}.`); }} />}
    </VentanaEmergente>
  );
}
/** Qué ha pasado al quitar un campo, en una frase. */
export const avisoQuitar = (r, t) => `${r.oculto ? `«${r.nombre}»: ${t('campo_conservado', 'se conserva en los documentos sin terminar y no saldrá en los nuevos')} (${r.documentos}).` : `«${r.nombre}»: ${t('campo_quitado', 'quitado')}.`}${r.plantillas.length ? ` ${t('campo_en_plantillas', 'Todavía está en el texto de')}: ${r.plantillas.join(', ')}.` : ''}`;
