/**
 * Asistente de IA (24/12/2026, petición del usuario): botón flotante en todas las pantallas que abre un chat para
 * preguntar a la IA (OpenAI; si no hay, Claude) sobre los datos de la app («¿Hay gastos de gas en MR?», «¿Qué puede ser este gasto?»).
 *   · Solo lectura: la IA consulta (movimientos, facturas, documentos, beneficio, contratos), no cambia nada.
 *   · Sysadmin (rol 3 y 4; 25/12/2026, petición del usuario): lectura y escritura. La IA PREPARA cambios y salen aquí
 *     como tarjetas con «Aplicar» y «Descartar»; nada se cambia hasta pulsar «Aplicar» (queda en la auditoría).
 *   · Solo con el registro completo (email y teléfono verificados; 25/12/2026): si no, no se enseña el botón.
 *   · Si hay una fila elegida en la pantalla (p. ej. un movimiento en Conciliaciones), la pregunta se refiere a ella.
 *   · La conversación se recuerda por usuario en este navegador; «Nueva» la borra.
 *   · Las respuestas son texto seleccionable (lector de pantalla); los enlaces abren la pantalla de la app.
 *   · «Soy Clip» (26/12/2026, petición del usuario): sin desplegable de IA; al pulsar el título se abre la lista de las IAs
 *     con prioridad (la elegida, en azul). Al abrir saluda «Hola <nombre>. ¿En qué puedo ayudarte?» (y lo dice en voz alta),
 *     y el micrófono deja preguntar hablando. Las respuestas NO se leen solas (26/12/2026, 2.ª petición): delante de cada
 *     una hay un altavoz en un círculo; al pulsarlo se lee (y al pulsarlo otra vez, se para).
 * API: POST /asistente/chat { mensajes, contexto } → { respuesta, consultas, uso }.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bot, X, Send, RotateCcw, Minus, Maximize2, Move, Mic, MicOff, Volume2, Square } from 'lucide-react';
import { speakMenuLabel } from '../../hooks/useMenuSpeech';
import { apiFetch, authHeaders } from '../../services/api';
import { useStore } from '../../hooks/useStore';
import { useTmTr } from '../../contexts/TmTrContext';

/** Imagen pegada → JPEG de 1600 px como mucho (para que el envío sea ligero). */
function reducir(fichero) {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onerror = () => rechazar(new Error('No se ha podido leer la imagen.'));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => rechazar(new Error('No se ha podido leer la imagen.'));
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        resolver(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(fichero);
  });
}

/** Texto sin marcas, para leerlo en voz alta. */
const sinMarcas = (t) => String(t || '').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*/g, '').replace(/^\s*[-*•#]+\s*/gm, '').trim();

/** Texto con **negrita**, [enlaces](/ruta) y listas «- », sin HTML. */
function Texto({ texto }) {
  const linea = (l, i) => {
    const partes = [];
    const re = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
    let pos = 0; let m;
    while ((m = re.exec(l))) {
      if (m.index > pos) partes.push(l.slice(pos, m.index));
      if (m[1]) {
        const url = m[2];
        partes.push(url.startsWith('/')
          ? <Link key={`${i}-${m.index}`} to={url} className="font-bold underline">{m[1]}</Link>
          : <a key={`${i}-${m.index}`} href={url} target="_blank" rel="noopener noreferrer" className="font-bold underline">{m[1]}</a>);
      } else partes.push(<strong key={`${i}-${m.index}`}>{m[3]}</strong>);
      pos = re.lastIndex;
    }
    if (pos < l.length) partes.push(l.slice(pos));
    return partes;
  };
  return String(texto || '').split('\n').map((l, i) => {
    const lista = /^\s*[-*•]\s+/.test(l);
    const limpia = l.replace(/^\s*[-*•]\s+/, '').replace(/^#+\s*/, '');
    if (!limpia.trim()) return <div key={i} className="h-2" />;
    return <p key={i} className={`select-text ${lista ? 'pl-4 -indent-3' : ''}`}>{lista ? '• ' : ''}{linea(limpia, i)}</p>;
  });
}

export default function AsistenteFlotante() {
  const { t } = useTmTr('Asistente');
  const user = useStore((s) => s.user);
  // 28/12/2026: Clip solo con la sesión iniciada. El usuario se guarda en el navegador y seguía
  // ahí en la pantalla de login (sesión caducada o cerrada), así que no basta con mirar `user`.
  const autenticado = useStore((s) => s.isAuthenticated);
  const fila = useStore((s) => s.filaAsistente);
  const setFila = useStore((s) => s.setFilaAsistente);
  const idioma = useStore((s) => s.language);
  const { pathname, search } = useLocation();
  const clave = `asistente.${user?.id ?? user?.uid ?? 'anonimo'}`;
  const registrado = Boolean(user) && Number(user.verif_eml) === 1 && Number(user.verif_tel) === 1;
  const escritura = [3, 4].includes(Number(user?.rol));
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState(() => { try { return JSON.parse(localStorage.getItem(clave) || '[]'); } catch { return []; } });
  const [texto, setTexto] = useState('');
  const [imagenes, setImagenes] = useState([]);
  // Minimizar y mover la ventana (24/12/2026, petición del usuario): la posición se recuerda por usuario.
  const [minimizada, setMinimizada] = useState(false);
  const [pos, setPos] = useState(() => { try { return JSON.parse(localStorage.getItem(`${clave}.pos`) || 'null'); } catch { return null; } });
  const ventana = useRef(null);
  const arrastrar = (e) => {
    e.preventDefault();
    const caja = ventana.current?.getBoundingClientRect();
    if (!caja) return;
    const dx = e.clientX - caja.left; const dy = e.clientY - caja.top;
    let ultima = null;
    const mover = (ev) => {
      const x = Math.min(Math.max(0, ev.clientX - dx), window.innerWidth - 120);
      const y = Math.min(Math.max(0, ev.clientY - dy), window.innerHeight - 48);
      ultima = { x, y }; setPos(ultima);
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar); document.body.style.cursor = '';
      if (ultima) { try { localStorage.setItem(`${clave}.pos`, JSON.stringify(ultima)); } catch { /* sin almacenamiento */ } }
    };
    document.body.style.cursor = 'move';
    window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar);
  };
  const recolocar = () => { setPos(null); try { localStorage.removeItem(`${clave}.pos`); } catch { /* nada */ } };
  // Botón 💬 en cualquier esquina (24/12/2026, petición del usuario): se arrastra y, al soltarlo, se va a la esquina
  // más cercana. Se recuerda por usuario. Un clic sin arrastrar abre el chat.
  const ESQUINAS = { br: 'bottom-5 right-5', bl: 'bottom-5 left-5', tr: 'top-20 right-5', tl: 'top-20 left-5' };
  const [esquina, setEsquina] = useState(() => { try { const v = localStorage.getItem(`${clave}.esquina`); return ESQUINAS[v] ? v : 'br'; } catch { return 'br'; } });
  const [arrastreBoton, setArrastreBoton] = useState(null);   // {x, y} mientras se arrastra
  const pulsarBoton = (e) => {
    if (e.button !== 0) return;
    const x0 = e.clientX; const y0 = e.clientY; let movido = false;
    const mover = (ev) => {
      if (!movido && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      movido = true; setArrastreBoton({ x: ev.clientX - 28, y: ev.clientY - 28 });
    };
    const soltar = (ev) => {
      window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', soltar);
      if (!movido) { setAbierto(true); return; }
      const v = `${ev.clientY < window.innerHeight / 2 ? 't' : 'b'}${ev.clientX < window.innerWidth / 2 ? 'l' : 'r'}`;
      setArrastreBoton(null); setEsquina(v);
      try { localStorage.setItem(`${clave}.esquina`, v); } catch { /* sin almacenamiento */ }
    };
    window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar);
  };
  // La ventana, si no se ha movido a mano, se abre en la misma esquina que el botón.
  const sitioVentana = { br: 'bottom-4 right-4', bl: 'bottom-4 left-4', tr: 'top-16 right-4', tl: 'top-16 left-4' }[esquina];
  // IA elegida (24/12/2026: «sin créditos, tengo que poder pasar a otra»): la lista de Claves de IA; se recuerda por usuario.
  const [ias, setIas] = useState([]);
  // Solo las 3 IAs con prioridad, en su orden; al abrir el chat y al empezar una conversación nueva, siempre la
  // Prioridad 1 (25/12/2026, petición del usuario). El cambio en el desplegable vale para esa conversación.
  const [iaId, setIaId] = useState('');
  useEffect(() => {
    if (!abierto) return;
    apiFetch('/ia/disponibles', { headers: authHeaders() }).then((r) => r.json()).then((b) => {
      const conPrioridad = (b.data || []).filter((x) => x.prioridad != null).sort((a, c) => Number(a.prioridad) - Number(c.prioridad));
      setIas(conPrioridad);
      setIaId(conPrioridad[0] ? String(conPrioridad[0].id) : '');
    }).catch(() => {});
  }, [abierto]);
  const [menuIa, setMenuIa] = useState(false);
  const cajaIa = useRef(null);
  useEffect(() => {
    if (!menuIa) return undefined;
    const fuera = (e) => { if (!cajaIa.current?.contains(e.target)) setMenuIa(false); };
    const esc = (e) => { if (e.key === 'Escape') setMenuIa(false); };
    document.addEventListener('pointerdown', fuera); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', esc); };
  }, [menuIa]);
  const elegirIa = (v) => { setIaId(v); setMenuIa(false); };
  const iaActual = ias.find((x) => String(x.id) === String(iaId));
  // Saludo con el nombre (sin apellidos) y, al abrir con la conversación vacía, se dice en voz alta.
  const nombre = String(user?.nombre || '').trim().split(/\s+/)[0];
  const saludo = `${t('hola', 'Hola')}${nombre ? ` ${nombre}` : ''}. ${t('en_que_ayudo', '¿En qué puedo ayudarte?')}`;
  useEffect(() => { if (abierto && !mensajes.length) speakMenuLabel(saludo); }, [abierto]); // eslint-disable-line react-hooks/exhaustive-deps
  const primera = () => setIaId(ias[0] ? String(ias[0].id) : '');   // pegadas del portapapeles (24/12/2026), solo para la próxima pregunta
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState('');
  const fin = useRef(null);
  const campo = useRef(null);

  // Se guarda el texto; las imágenes no (pesan): solo cuántas había.
  useEffect(() => { try { localStorage.setItem(clave, JSON.stringify(mensajes.slice(-40).map(({ fotos, ...m }) => ({ ...m, nfotos: m.nfotos ?? fotos?.length ?? 0 })))); } catch { /* sin almacenamiento */ } }, [mensajes, clave]);
  const pegar = async (e) => {
    const fich = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
    if (!fich.length) return;
    e.preventDefault();
    try {
      const urls = await Promise.all(fich.map(reducir));
      setImagenes((v) => [...v, ...urls].slice(0, 4));
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }); }, [mensajes, pensando, abierto]);
  useEffect(() => { if (abierto) campo.current?.focus(); }, [abierto]);

  const porVoz = useRef(false);
  const enviar = async (dictada) => {
    const q = (typeof dictada === 'string' ? dictada.trim() : '') || texto.trim() || (imagenes.length ? '¿Qué ves en la imagen? Relaciónalo con mis datos si puedes.' : '');
    if (!q || pensando) return;
    const fotos = imagenes;
    const nuevos = [...mensajes, { role: 'user', content: q, fila: fila?.texto || null, fotos }];
    setMensajes(nuevos); setTexto(''); setImagenes([]); setError(''); setPensando(true);
    try {
      const r = await apiFetch('/asistente/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ mensajes: nuevos.map(({ role, content }) => ({ role, content })), imagenes: fotos, proveedor_id: iaId ? Number(iaId) : null, contexto: { ruta: `${pathname}${search}`, fila } }),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || b.success === false) throw new Error(b.message || `Error ${r.status}`);
      setMensajes((m) => [...m, { role: 'assistant', content: b.respuesta, uso: b.uso, ia: b.proveedor || b.modelo, cambios: b.cambios || [] }]);
    } catch (e) { setError(e.message); } finally { setPensando(false); porVoz.current = false; }
  };

  // Preguntar hablando (26/12/2026): el dictado del navegador (Chrome/Edge), sin instalar nada. Lo que se oye va al
  // cuadro de texto y, al callar, se envía solo.
  const Reconocer = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  const [escuchando, setEscuchando] = useState(false);
  const oido = useRef(null);
  const hablar = () => {
    if (!Reconocer) return;
    if (escuchando) { oido.current?.stop(); return; }
    try { window.speechSynthesis?.cancel(); } catch { /* sin voz */ }
    const r = new Reconocer();
    r.lang = { es: 'es-ES', ca: 'ca-ES', en: 'en-GB', fr: 'fr-FR' }[idioma] || 'es-ES';
    r.interimResults = true; r.continuous = false;
    let dicho = '';
    r.onresult = (e) => { dicho = [...e.results].map((x) => x[0].transcript).join(' '); setTexto(dicho); };
    r.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') setError(t('voz_error', 'No se ha podido oír el micrófono.')); };
    r.onend = () => { setEscuchando(false); oido.current = null; if (dicho.trim()) { porVoz.current = true; enviar(dicho); } };
    oido.current = r; setEscuchando(true); setError('');
    try { r.start(); } catch { setEscuchando(false); }
  };
  useEffect(() => () => { oido.current?.abort?.(); }, []);

  // Altavoz de cada respuesta: lee esa respuesta (aunque los sonidos de la barra estén apagados: se ha pedido).
  const [leyendo, setLeyendo] = useState(null);
  useEffect(() => {
    if (leyendo == null) return undefined;
    const reloj = setInterval(() => { if (!window.speechSynthesis?.speaking && !window.speechSynthesis?.pending) setLeyendo(null); }, 500);
    return () => clearInterval(reloj);
  }, [leyendo]);
  const leer = (i, textoLeer) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    if (leyendo === i) { setLeyendo(null); return; }
    const u = new SpeechSynthesisUtterance(sinMarcas(textoLeer));
    u.lang = { es: 'es-ES', ca: 'ca-ES', en: 'en-GB', fr: 'fr-FR' }[idioma] || 'es-ES';
    u.rate = 1.5;   // un 50 % más rápida (26/12/2026, petición del usuario)
    setTimeout(() => { try { window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); } catch { /* sin voz */ } }, 80);
    setLeyendo(i);
  };

  // «Aplicar» / «Descartar» un cambio preparado por la IA (solo sysadmin). El resultado se guarda en la tarjeta.
  const resolverCambio = async (iMsg, token, que) => {
    const marcar = (datos) => setMensajes((ms) => ms.map((m, i) => (i !== iMsg ? m : { ...m, cambios: (m.cambios || []).map((c) => (c.token === token ? { ...c, ...datos } : c)) })));
    marcar({ ocupado: true, error: '' });
    try {
      const r = await apiFetch(`/asistente/cambios/${token}/${que}`, { method: 'POST', headers: authHeaders() });
      const b = await r.json().catch(() => ({}));
      if (!r.ok || b.success === false) throw new Error(b.message || `Error ${r.status}`);
      marcar({ ocupado: false, estado: que === 'aplicar' ? 'aplicado' : 'descartado', id: b.data?.id ?? undefined });
    } catch (e) { marcar({ ocupado: false, error: e.message }); }
  };
  const valor = (v) => (v === null || v === undefined || v === '' ? '∅' : String(v).length > 80 ? `${String(v).slice(0, 80)}…` : String(v));

  const pantallaPublica = /^\/(login|register|forgot-password|reset-password|verify-email|verify-phone)(\/|$)/.test(pathname);
  if (!registrado || !autenticado || pantallaPublica) return null;
  return (
    <>
      {!abierto && (
        <button type="button" onPointerDown={pulsarBoton} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAbierto(true); } }}
          aria-label={t('abrir3', 'Clip, tu asistente: pulsa para preguntar (arrastra para llevarlo a otra esquina)')} title={t('abrir3', 'Clip, tu asistente: pulsa para preguntar (arrastra para llevarlo a otra esquina)')}
          style={arrastreBoton ? { left: arrastreBoton.x, top: arrastreBoton.y, touchAction: 'none' } : { touchAction: 'none' }}
          className={`fixed ${arrastreBoton ? 'cursor-grabbing' : ESQUINAS[esquina]} z-[60] grid h-14 w-14 place-items-center rounded-full border-2 border-white bg-primary text-on-primary shadow-lg hover:bg-primary-hover`}>
          <Bot size={28} aria-hidden="true" />
        </button>
      )}
      {abierto && (
        <section ref={ventana} aria-label={t('titulo', 'Asistente')}
          style={pos ? { left: pos.x, top: pos.y, maxHeight: `calc(100vh - ${pos.y}px - 0.5rem)` } : undefined}
          className={`fixed z-[60] flex ${minimizada ? '' : 'h-[75vh]'} w-[min(30rem,calc(100vw-2rem))] flex-col rounded-2xl border-2 border-white bg-surface1 text-on-surface1 shadow-xl ${pos ? '' : sitioVentana}`}>
          <header className={`flex items-center gap-2 px-3 py-1 ${minimizada ? '' : 'border-b border-border'}`}>
            <button type="button" onPointerDown={arrastrar} onDoubleClick={recolocar} aria-label={t('mover', 'Mover la ventana (arrastra; doble clic: a su sitio)')} title={t('mover', 'Mover la ventana (arrastra; doble clic: a su sitio)')}
              className="cursor-move touch-none rounded p-1 hover:bg-surface-hover"><Move size={16} aria-hidden="true" /></button>
            {/* «Soy Clip»: al pulsarlo se abre la lista de IAs (la elegida, en azul). Debajo, la IA que responde y el modo. */}
            <div ref={cajaIa} className="relative min-w-0 flex-1">
              <button type="button" onClick={() => setMenuIa((v) => !v)} aria-haspopup="listbox" aria-expanded={menuIa}
                title={t('cambiar_ia', 'Pulsa para elegir la IA que responde')} className="max-w-full rounded px-1 text-left leading-tight hover:bg-surface-hover">
                <h2 className="select-text text-base font-black leading-tight">{t('soy_clip', 'Soy Clip. Tu asistente')}</h2>
                <span className="block select-text truncate text-xs font-bold leading-tight">{iaActual ? `${iaActual.prioridad}. ${iaActual.nombre}` : t('ia_automatica', 'IA automática')} · {escritura ? t('lectura_escritura', 'consulta y cambios') : t('solo_lectura', 'solo consulta')}</span>
              </button>
              {menuIa && ias.length > 0 && (
                <ul role="listbox" aria-label={t('elegir_ia', 'IA que responde')} className="absolute left-0 top-full z-10 mt-1 w-max space-y-0.5 rounded-lg border-2 border-white bg-surface1 p-1 shadow-xl">
                  {ias.map((x) => {
                    const sel = String(x.id) === String(iaId);
                    return (
                      <li key={x.id} role="option" aria-selected={sel}>
                        <button type="button" onClick={() => elegirIa(String(x.id))} onMouseEnter={() => speakMenuLabel(x.nombre, { rapido: true })}
                          className={`block w-full whitespace-nowrap rounded px-2 py-1 text-left text-sm font-bold ${sel ? 'bg-primary text-on-primary' : 'hover:bg-surface-hover'}`}>
                          {x.prioridad}. {x.nombre}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <button type="button" onClick={() => { setMensajes([]); setError(''); primera(); }} title={t('nueva', 'Nueva conversación')} aria-label={t('nueva', 'Nueva conversación')}
              className="rounded p-1 hover:bg-surface-hover"><RotateCcw size={16} aria-hidden="true" /></button>
            <button type="button" onClick={() => setMinimizada((v) => !v)} title={minimizada ? t('restaurar', 'Abrir otra vez') : t('minimizar', 'Minimizar')}
              aria-label={minimizada ? t('restaurar', 'Abrir otra vez') : t('minimizar', 'Minimizar')} aria-expanded={!minimizada}
              className="rounded p-1 hover:bg-surface-hover">{minimizada ? <Maximize2 size={16} aria-hidden="true" /> : <Minus size={16} aria-hidden="true" />}</button>
            <button type="button" onClick={() => setAbierto(false)} title={t('cerrar', 'Cerrar')} aria-label={t('cerrar', 'Cerrar')}
              className="rounded p-1 hover:bg-surface-hover"><X size={18} aria-hidden="true" /></button>
          </header>
          {!minimizada && (<>
          <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto p-3 text-sm" aria-live="polite">
            {!mensajes.length && (
              <p className="select-text text-base font-bold">{saludo}</p>
            )}
            {mensajes.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'ml-8 rounded-xl border border-border bg-surface2 p-2 text-on-surface2' : 'mr-4 space-y-1'}>
                {m.role === 'user' && m.fila && <p className="select-text text-xs font-bold">↳ {m.fila}</p>}
                {m.fotos?.length > 0 && <div className="mb-1 flex flex-wrap gap-1">{m.fotos.map((u, j) => <img key={j} src={u} alt={t('imagen_pegada', 'Imagen pegada')} className="h-16 rounded border border-border object-cover" />)}</div>}
                {!m.fotos?.length && m.nfotos > 0 && <p className="select-text text-xs">🖼 {t('n_imagenes', '{n} imagen(es)').replace('{n}', m.nfotos)}</p>}
                {m.role === 'user' ? <p className="select-text whitespace-pre-wrap">{m.content}</p> : (
                  <div className="flex items-start gap-2">
                    {/* Sin globo ni voz al pasar por encima (data-sin-voz, 26/12/2026): solo lee al pulsarlo. */}
                    <button type="button" data-sin-voz onClick={() => leer(i, m.content)} aria-pressed={leyendo === i}
                      aria-label={leyendo === i ? t('parar_lectura', 'Parar la lectura') : t('leer_respuesta', 'Leer la respuesta en voz alta')}
                      className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-white ${leyendo === i ? 'bg-primary text-on-primary' : 'hover:bg-surface-hover'}`}>
                      {leyendo === i ? <Square size={12} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                    </button>
                    <div className="min-w-0 flex-1"><Texto texto={m.content} /></div>
                  </div>
                )}
                {(m.cambios || []).map((c) => (
                  <div key={c.token} className="space-y-1 rounded-xl border-2 border-white p-2">
                    <p className="select-text text-xs font-black">
                      {{ UPDATE: t('cambio_modificar', 'Modificar'), INSERT: t('cambio_crear', 'Crear'), DELETE: t('cambio_borrar', 'Borrar') }[c.accion]} · {c.tabla}{c.id != null ? ` #${c.id}` : ''}
                    </p>
                    {c.motivo && <p className="select-text text-xs">{c.motivo}</p>}
                    <ul className="select-text space-y-0.5 text-xs">
                      {(c.cambios || []).map((x) => (
                        <li key={x.campo}><span className="font-bold">{x.campo}</span>: {c.accion === 'DELETE' ? valor(x.antes) : `${valor(x.antes)} → ${valor(x.despues)}`}</li>
                      ))}
                    </ul>
                    {c.estado === 'aplicado' && <p className="select-text text-xs font-black">✓ {t('cambio_hecho', 'Aplicado')}{c.accion === 'INSERT' && c.id != null ? ` (#${c.id})` : ''}</p>}
                    {c.estado === 'descartado' && <p className="select-text text-xs font-bold">✕ {t('cambio_descartado', 'Descartado')}</p>}
                    {c.error && <p role="alert" className="select-text text-xs font-bold text-destructive-text">⚠ {c.error}</p>}
                    {!c.estado && (
                      <div className="flex gap-2">
                        <button type="button" disabled={c.ocupado} onClick={() => resolverCambio(i, c.token, 'aplicar')}
                          className="rounded-lg bg-primary px-3 py-1 text-xs font-black text-on-primary hover:bg-primary-hover disabled:opacity-50">{t('aplicar', 'Aplicar')}</button>
                        <button type="button" disabled={c.ocupado} onClick={() => resolverCambio(i, c.token, 'descartar')}
                          className="rounded-lg border border-border px-3 py-1 text-xs font-bold hover:bg-surface-hover disabled:opacity-50">{t('descartar', 'Descartar')}</button>
                      </div>
                    )}
                  </div>
                ))}
                {m.uso && <p className="select-text text-[11px]">{m.uso.coste_usd != null ? `≈ ${String(m.uso.coste_usd).replace('.', ',')} $` : `${m.uso.entrada + m.uso.salida} tokens`}</p>}
              </div>
            ))}
            {pensando && <p className="select-text font-bold">{t('pensando', 'Consultando tus datos…')}</p>}
            {error && <p role="alert" className="select-text font-bold text-destructive-text">⚠ {error}</p>}
            {error && ias.length > 1 && <p className="select-text text-xs font-bold">{t('cambia_ia2', 'Pulsa «Soy Clip» arriba para elegir otra IA y vuelve a preguntar.')}</p>}
            <div ref={fin} />
          </div>
          {fila && (
            <div className="flex items-center gap-2 border-t border-border px-3 py-1 text-xs">
              {/* La fila elegida en la pantalla: la pregunta se refiere a ella. Entera, en varias líneas (24/12/2026). */}
              <span className="min-w-0 flex-1 select-text break-words font-bold">{t('sobre', 'Pregunto sobre')}: {fila.texto}</span>
              <button type="button" onClick={() => setFila(null)} aria-label={t('quitar_fila', 'No preguntar sobre esta fila')} title={t('quitar_fila', 'No preguntar sobre esta fila')}
                className="rounded p-0.5 hover:bg-surface-hover"><X size={14} aria-hidden="true" /></button>
            </div>
          )}
          {imagenes.length > 0 && (
            <div className="flex flex-wrap gap-2 border-t border-border px-3 py-2">
              {imagenes.map((u, i) => (
                <span key={i} className="relative">
                  <img src={u} alt={t('imagen_pegada', 'Imagen pegada')} className="h-14 rounded border border-white object-cover" />
                  <button type="button" onClick={() => setImagenes((v) => v.filter((_, j) => j !== i))} aria-label={t('quitar_imagen', 'Quitar la imagen')} title={t('quitar_imagen', 'Quitar la imagen')}
                    className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full border border-white bg-surface1"><X size={12} aria-hidden="true" /></button>
                </span>
              ))}
            </div>
          )}
          <form className="flex items-end gap-2 border-t border-border p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <textarea ref={campo} rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={t('escribe2', 'Escribe tu pregunta o pega una imagen (Ctrl+V). Intro para enviar')}
              onPaste={pegar} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(); } }}
              // Más alto (24/12/2026, petición del usuario): crece solo con el texto (hasta 12rem) y se puede estirar con la esquina.
              onInput={(e) => { const c = e.currentTarget; c.style.height = 'auto'; c.style.height = `${Math.min(c.scrollHeight + 2, 192)}px`; }}
              className="input-base max-h-[24rem] min-h-[2.5rem] flex-1 resize-y" aria-label={t('pregunta', 'Pregunta')} />
            {Reconocer && (
              <button type="button" onClick={hablar} aria-pressed={escuchando}
                aria-label={escuchando ? t('escuchando', 'Te escucho… (pulsa para parar)') : t('hablar', 'Preguntar hablando')} title={escuchando ? t('escuchando', 'Te escucho… (pulsa para parar)') : t('hablar', 'Preguntar hablando')}
                className={`grid h-10 w-10 place-items-center rounded-full border-2 border-white ${escuchando ? 'bg-primary text-on-primary' : 'hover:bg-surface-hover'}`}>
                {escuchando ? <MicOff size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
              </button>
            )}
            <button type="submit" disabled={pensando || (!texto.trim() && !imagenes.length)} aria-label={t('enviar', 'Enviar')} title={t('enviar', 'Enviar')}
              className="grid h-10 w-10 place-items-center rounded-full bg-primary text-on-primary hover:bg-primary-hover disabled:opacity-50"><Send size={18} aria-hidden="true" /></button>
          </form>
          </>)}
        </section>
      )}
    </>
  );
}
