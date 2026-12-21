/**
 * VentanaEmail — elegir, editar y enviar el email con el enlace para firmar (19/12/2026).
 * El texto es HTML y se edita con la misma barra que las plantillas.
 */
import React, { useRef, useState } from 'react';
import { Eye, Save, Send } from 'lucide-react';
import Button from '../UI/Button';
import { AvisoError, AvisoOk, Campo, CLASE_INPUT } from '../UI/TemaPagina';
import { VentanaEmergente } from '../UI/ZonaArchivos';
import { useTmTr } from '../../contexts/TmTrContext';
import EditorTexto from './EditorTexto';

const CAMPOS = ['Nombre', 'Título', 'Arrendador', 'Fecha límite', 'Botón firmar'];

export default function VentanaEmail({ documento, emails, api, onEmails, onEnviado, onCerrar }) {
  const { t } = useTmTr('Firmas');
  const editor = useRef(null);
  const [elegido, setElegido] = useState(emails[0].id);
  const [nombre, setNombre] = useState(emails[0].nombre); const [asunto, setAsunto] = useState(emails[0].asunto);
  const [previa, setPrevia] = useState(null); const [error, setError] = useState(''); const [ok, setOk] = useState(''); const [ocupado, setOcupado] = useState(false);
  const hacer = async (fn) => { setOcupado(true); setError(''); setOk(''); try { await fn(); } catch (e) { setError(e.message); } finally { setOcupado(false); } };
  const elegir = (id) => { const e = emails.find((x) => x.id === Number(id)); setElegido(e.id); setNombre(e.nombre); setAsunto(e.asunto); editor.current.poner(e.contenido); setPrevia(null); };
  const texto = () => ({ asunto, contenido: editor.current.html() });
  const guardar = (nuevo) => hacer(async () => {
    const otro = nuevo && emails.some((x) => x.nombre === nombre) ? `${nombre} (2)` : nombre;
    const r = nuevo ? await api('/firmas/emails', { method: 'POST', body: { nombre: otro, ...texto() } }) : await api(`/firmas/emails/${elegido}`, { method: 'PUT', body: { nombre, ...texto() } });
    onEmails(nuevo ? [...emails, r] : emails.map((x) => (x.id === r.id ? r : x))); setElegido(r.id); setNombre(r.nombre); setOk(t('email_guardado', 'Texto guardado.'));
  });
  const ver = () => hacer(async () => setPrevia(await api(`/firmas/${documento.id}/email-previa`, { method: 'POST', body: texto() })));
  const enviar = () => hacer(async () => { onEnviado(await api(`/firmas/${documento.id}/enviar`, { method: 'POST', body: texto() })); });
  return (
    <VentanaEmergente titulo={t('enviar_link', 'Enviar link')} onCerrar={ocupado ? () => {} : onCerrar} ancho="max-w-6xl">
      <div className="space-y-4">
        <p className="select-text text-sm font-bold">{t('se_envia_a', 'Se envía a')}: {documento.firmantes.map((f) => `${f.nombre} (${f.email})`).join(', ')}. {t('plazo', 'Plazo')}: {Math.round((documento.horas_plazo / 24) * 10) / 10} {t('dias', 'días')}.</p>
        <AvisoError>{error ? <span className="select-text">{error}</span> : null}</AvisoError>{error ? null : <AvisoOk>{ok}</AvisoOk>}
        <div className="flex flex-wrap items-end gap-3">
          <Campo etiqueta={t('texto_email', 'Texto del email')}><select className="input-base px-3 py-2 text-sm" value={elegido} onChange={(e) => elegir(e.target.value)}>{emails.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></Campo>
          <Campo etiqueta={t('nombre', 'Nombre')} ancho="min-w-56"><input className={CLASE_INPUT} value={nombre} maxLength={150} onChange={(e) => setNombre(e.target.value)} /></Campo>
          <Button size="sm" variant="secondary" leftIcon={<Save size={16} />} disabled={ocupado || !nombre.trim()} onClick={() => guardar(false)}>{t('guardar_texto', 'Guardar texto')}</Button>
          <Button size="sm" variant="secondary" disabled={ocupado || !nombre.trim()} onClick={() => guardar(true)}>{t('guardar_como', 'Guardar como otro')}</Button>
        </div>
        <Campo etiqueta={t('asunto', 'Asunto')}><input className={CLASE_INPUT} value={asunto.replace(/\[\[/g, '«').replace(/\]\]/g, '»')} maxLength={200} onChange={(e) => setAsunto(e.target.value.replace(/«|<</g, '[[').replace(/»|>>/g, ']]'))} /></Campo>
        <EditorTexto ref={editor} inicial={emails[0].contenido} campos={[{ grupo: t('campos_email', 'Campos del email'), nombres: CAMPOS }]} alto="45vh" etiqueta={t('texto_email', 'Texto del email')} />
        {previa && (
          <div className="space-y-2">
            <p className="select-text text-sm font-bold">{t('asunto', 'Asunto')}: {previa.asunto}</p>
            <iframe title={t('vista_previa', 'Vista previa')} sandbox="" srcDoc={previa.html} className="h-[28rem] w-full rounded-xl border border-border" style={{ background: 'var(--color-input)' }} />
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onCerrar} disabled={ocupado}>{t('cancelar', 'Cancelar')}</Button>
          <Button variant="secondary" leftIcon={<Eye size={18} />} onClick={ver} disabled={ocupado}>{t('vista_previa', 'Vista previa')}</Button>
          <Button leftIcon={<Send size={18} />} onClick={enviar} disabled={ocupado || !asunto.trim()}>{ocupado ? t('enviando', 'Enviando…') : t('enviar_link', 'Enviar link')}</Button>
        </div>
      </div>
    </VentanaEmergente>
  );
}
