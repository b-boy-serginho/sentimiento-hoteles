// Landing del hotel: pública. Con sesión iniciada, el huésped puede publicar su reseña,
// que el modelo de análisis de sentimiento clasifica al guardarla, y reservar habitaciones.
import React, { useCallback, useEffect, useState } from 'react'
import { pedir, pedirConReintentos } from './api'
import {
  BOTON, BOTON_SECUNDARIO, CAMPO, Icono, InsigniaSentimiento, Modal, NOTA, Seccion, TARJETA, TituloSeccion, bolivianos, fecha,
} from './comunes'

export const HOTEL = 'Hotel Mirador'
const ENLACES = [
  { id: 'inicio', titulo: 'Inicio' },
  { id: 'hotel', titulo: 'El hotel' },
  { id: 'habitaciones', titulo: 'Habitaciones' },
  { id: 'servicios', titulo: 'Servicios' },
  { id: 'resenas', titulo: 'Reseñas' },
]
const DESTACADOS = [
  ['piscina', 'Piscina al aire libre', 'Abierta todo el día, con tumbonas y bar.'],
  ['taza', 'Desayuno incluido', 'Buffet con productos locales cada mañana.'],
  ['wifi', 'Wi-Fi gratis', 'Conexión rápida en todo el hotel.'],
]
const SERVICIOS = [
  ['piscina', 'Piscina y solárium', 'Piscina al aire libre rodeada de jardines, con servicio de bar.'],
  ['taza', 'Restaurante', 'Desayuno buffet incluido y carta de platos regionales e internacionales.'],
  ['reloj', 'Recepción 24 horas', 'Personal disponible a cualquier hora para ayudarte.'],
  ['auto', 'Estacionamiento', 'Parqueo privado y vigilado sin costo para huéspedes.'],
  ['wifi', 'Wi-Fi de alta velocidad', 'En habitaciones y áreas comunes, sin costo adicional.'],
  ['ubicacion', 'Traslados', 'Servicio de traslado al aeropuerto con reserva previa.'],
]

/** Barra superior. "fija": siempre con fondo (en páginas sin portada de foto). */
export function Navegacion({ sesion, onAcceso: abrirAcceso, onSalir, onIrSistema, onIr, fija }) {
  const [solida, setSolida] = useState(false)
  const [abierta, setAbierta] = useState(false)
  const onAcceso = (modo) => { setAbierta(false); abrirAcceso(modo) }
  useEffect(() => {
    const alDesplazar = () => setSolida(window.scrollY > 40)
    alDesplazar()
    window.addEventListener('scroll', alDesplazar, { passive: true })
    return () => window.removeEventListener('scroll', alDesplazar)
  }, [])

  // Los enlaces llevan a las secciones de la landing también desde otras páginas.
  const irA = (destino) => (e) => { e.preventDefault(); setAbierta(false); onIr(destino) }
  const usuario = sesion?.usuario
  const acciones = usuario ? (
    <>
      <a href="/mis-reservas" onClick={irA('/mis-reservas')} className="flex items-center gap-1.5 font-menu text-sm whitespace-nowrap text-white/85 transition-colors hover:text-white">
        <Icono nombre="calendario" className="size-4" />Mis reservas
      </a>
      {usuario.rol === 'admin' && (
        <button onClick={onIrSistema} className="rounded-full bg-acento px-5 py-2 font-menu text-sm whitespace-nowrap text-white transition-colors hover:bg-acento-oscuro">Panel de administración</button>
      )}
      <span className="flex items-center gap-2 font-menu text-sm whitespace-nowrap text-white">
        <span className="grid size-8 place-items-center rounded-full bg-white/15 font-titulo font-bold">{usuario.nombre[0]}</span>
        {usuario.nombre.split(' ')[0]}
      </span>
      <button onClick={onSalir} className="flex items-center gap-1.5 font-menu text-sm whitespace-nowrap text-white/75 transition-colors hover:text-white">
        <Icono nombre="salir" className="size-4" />Salir
      </button>
    </>
  ) : (
    <>
      <button onClick={() => onAcceso('login')} className="font-menu text-sm text-white/85 transition-colors hover:text-white">Iniciar sesión</button>
      <button onClick={() => onAcceso('registro')} className="rounded-full bg-acento px-5 py-2 font-menu text-sm text-white transition-colors hover:bg-acento-oscuro">Crear cuenta</button>
    </>
  )

  return (
    <>
    <header className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${fija || solida ? 'bg-lateral/95 shadow-lg backdrop-blur' : 'bg-transparent'}`}>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
        <a href="/" onClick={irA('/#inicio')} className="flex items-center gap-3">
          <img src="/icono-5estrellas.jpg" alt="" width="40" height="40" className="size-10 rounded-full border-2 border-white/30 object-cover" />
          <span className="font-titulo text-lg font-bold whitespace-nowrap text-white">{HOTEL}</span>
        </a>
        <nav className="hidden items-center gap-6 xl:flex" aria-label="Secciones">
          {ENLACES.map((e) => <a key={e.id} href={`/#${e.id}`} onClick={irA(`/#${e.id}`)} className="font-menu text-sm whitespace-nowrap text-white/80 transition-colors hover:text-acento">{e.titulo}</a>)}
        </nav>
        <div className="hidden items-center gap-5 xl:flex">{acciones}</div>
        <button onClick={() => setAbierta(true)} aria-label="Abrir menú" aria-expanded={abierta}
          className="grid size-10 place-items-center rounded-full text-white hover:bg-white/10 xl:hidden">
          <Icono nombre="menu" className="size-6" />
        </button>
      </div>
    </header>
    {/* Fuera del header: su backdrop-blur haría que "fixed" se mida respecto a él y no a la pantalla. */}
    {abierta && (
      <MenuLateral usuario={usuario} irA={irA} onAcceso={onAcceso} onIrSistema={() => { setAbierta(false); onIrSistema() }}
        onSalir={() => { setAbierta(false); onSalir() }} onCerrar={() => setAbierta(false)} />
    )}
    </>
  )
}

const OPCION_MENU = 'flex w-full items-center gap-3 border-b border-slate-200 px-5 py-3.5 text-left font-menu text-titulo transition-colors hover:bg-slate-50 hover:text-acento'

/** Menú del celular: panel que entra desde la derecha, con la cuenta del usuario al pie. */
function MenuLateral({ usuario, irA, onAcceso, onIrSistema, onSalir, onCerrar }) {
  const [cuenta, setCuenta] = useState(false)
  useEffect(() => {
    const cerrarConEscape = (e) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', cerrarConEscape)
    const desborde = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', cerrarConEscape); document.body.style.overflow = desborde }
  }, [onCerrar])

  return (
    <div className="fixed inset-0 z-[60] xl:hidden" role="dialog" aria-modal="true" aria-label="Menú">
      <div className="absolute inset-0 bg-black/50" onClick={onCerrar} />
      <aside className="animate-entrar-derecha absolute inset-y-0 right-0 flex w-[85%] max-w-sm flex-col bg-white shadow-2xl">
        <div className="flex h-16 shrink-0 items-center justify-end border-b border-slate-200 px-3">
          <button onClick={onCerrar} aria-label="Cerrar menú" autoFocus
            className="grid size-10 place-items-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-titulo">
            <Icono nombre="cerrar" className="size-6" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto" aria-label="Secciones">
          {ENLACES.map((e) => <a key={e.id} href={`/#${e.id}`} onClick={irA(`/#${e.id}`)} className={OPCION_MENU}>{e.titulo}</a>)}
        </nav>
        <div className="shrink-0 border-t border-slate-200 bg-slate-50">
          {usuario ? (
            <>
              {cuenta && (
                <div className="border-b border-slate-200 bg-white">
                  <a href="/mis-reservas" onClick={irA('/mis-reservas')} className={OPCION_MENU}>
                    <Icono nombre="calendario" className="size-5 text-slate-400" />Mis reservas
                  </a>
                  {usuario.rol === 'admin' && (
                    <button onClick={onIrSistema} className={OPCION_MENU}>
                      <Icono nombre="grafico" className="size-5 text-slate-400" />Panel de administración
                    </button>
                  )}
                  <button onClick={onSalir} className={`${OPCION_MENU} border-b-0`}>
                    <Icono nombre="salir" className="size-5 text-slate-400" />Cerrar sesión
                  </button>
                </div>
              )}
              <button onClick={() => setCuenta(!cuenta)} aria-expanded={cuenta}
                className="flex w-full items-center gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-100">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-acento/10 font-titulo font-bold text-acento">{usuario.nombre[0]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-menu text-sm text-titulo">{usuario.nombre}</span>
                  <span className="block truncate text-xs text-slate-500">{usuario.correo}</span>
                </span>
                <Icono nombre="derecha" className={`size-4 text-slate-500 transition-transform ${cuenta ? 'rotate-90' : '-rotate-90'}`} />
              </button>
            </>
          ) : (
            <div className="flex flex-col gap-3 p-5">
              <button onClick={() => onAcceso('login')} className={`${BOTON_SECUNDARIO} w-full`}>Iniciar sesión</button>
              <button onClick={() => onAcceso('registro')} className={`${BOTON} w-full`}>Crear cuenta</button>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

function Portada({ sesion, onAcceso }) {
  return (
    <section id="inicio" className="relative flex flex-col bg-lateral bg-cover bg-center px-6 pt-16 md:min-h-[92vh] md:flex-row md:items-center"
      style={{ backgroundImage: "linear-gradient(90deg, rgba(4,11,20,.82), rgba(4,11,20,.35)), url('/portada.webp')" }}>
      <div className="mx-auto w-full max-w-6xl pt-12 pb-10 text-white md:pt-0 md:pb-24">
        <p className="font-menu text-sm tracking-[0.3em] text-acento uppercase">Bienvenido a</p>
        <h1 className="mt-3 font-titulo text-5xl font-bold leading-tight sm:text-7xl">{HOTEL}</h1>
        <p className="mt-6 max-w-xl text-lg text-white/85">
          Descanso junto a la piscina, habitaciones amplias y una atención que nuestros huéspedes recuerdan. Cuéntanos cómo fue tu estadía.
        </p>
        <div className="mt-10 flex flex-wrap gap-4">
          <a href="#habitaciones" className="inline-flex items-center gap-2 rounded-full bg-acento px-7 py-3 font-menu font-medium text-white transition-colors hover:bg-acento-oscuro">
            <Icono nombre="cama" className="size-5" />Ver habitaciones
          </a>
          <a href="#resenas" onClick={() => { if (!sesion) onAcceso('login') }}
            className="inline-flex items-center gap-2 rounded-full border border-white/60 px-7 py-3 font-menu font-medium text-white transition-colors hover:border-acento hover:text-acento">
            <Icono nombre="estrella" className="size-5" />Deja tu reseña
          </a>
        </div>
      </div>
      {/* Panel de destacados: en celular va debajo de los botones; desde md se superpone al borde inferior de la portada */}
      <div className="relative -mb-24 md:absolute md:inset-x-0 md:bottom-0 md:mb-0 md:translate-y-1/2 md:px-6">
        <div className="mx-auto grid max-w-5xl gap-6 rounded-lg bg-white p-6 shadow-[0_8px_32px_rgba(4,11,20,0.15)] sm:grid-cols-3">
          {DESTACADOS.map(([icono, titulo, detalle]) => (
            <div key={titulo} className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-acento/10 text-acento"><Icono nombre={icono} className="size-6" /></span>
              <div>
                <p className="font-titulo font-bold text-titulo">{titulo}</p>
                <p className="text-sm text-slate-500">{detalle}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function ElHotel() {
  return (
    <section id="hotel" className="scroll-mt-16 bg-white px-6 pt-36 pb-16 sm:px-10 lg:px-16">
      <div className="mx-auto grid max-w-5xl items-center gap-12 md:grid-cols-2">
        <div className="relative">
          <div className="absolute -top-4 -left-4 size-full rounded-lg border-2 border-acento" aria-hidden="true" />
          <img src="/hotel-fachada.jpg" alt="Fachada del hotel con jardín, palmeras y piscina" width="400" height="267"
            className="relative w-full rounded-lg object-cover shadow-lg" />
        </div>
        <div>
          <TituloSeccion>Un lugar para desconectarte</TituloSeccion>
          <p className="text-slate-600">
            {HOTEL} combina la tranquilidad de sus jardines con la comodidad de un hotel urbano. Cada habitación está pensada
            para que descanses, y nuestro equipo cuida los detalles para que solo te preocupes de disfrutar.
          </p>
          <ul className="mt-6 space-y-3">
            {['Jardines y piscina en el centro del hotel', 'Habitaciones renovadas con baño privado', 'Atención personalizada las 24 horas'].map((t) => (
              <li key={t} className="flex items-center gap-3 text-slate-700">
                <span className="grid size-6 place-items-center rounded-full bg-acento text-white"><Icono nombre="estrella" className="size-3.5" /></span>{t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function Habitaciones({ onIr }) {
  const [habitaciones, setHabitaciones] = useState(null)
  useEffect(() => { pedirConReintentos('/habitaciones').then(setHabitaciones).catch(() => setHabitaciones([])) }, [])

  return (
    <section id="habitaciones" className="scroll-mt-16 bg-lateral px-6 py-20 sm:px-10 lg:px-16">
      <div className="mx-auto max-w-5xl">
        <h2 className="text-center font-titulo text-3xl font-bold text-white sm:text-4xl">Nuestras habitaciones</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-lateral-texto">Espacios cómodos y luminosos, con todo lo necesario para tu estadía.</p>
        {habitaciones === null && <p className="mt-10 text-center text-sm text-lateral-texto">Cargando habitaciones…</p>}
        <div className="mt-14 space-y-20">
          {(habitaciones || []).map((h, i) => (
            <article key={h.slug} className="grid items-center gap-10 md:grid-cols-2">
              {/* Foto con marco blanco, inclinada como una postal */}
              <a href={`/habitaciones/${h.slug}`} onClick={(e) => { e.preventDefault(); onIr(`/habitaciones/${h.slug}`) }}
                className={`block rounded-sm bg-white p-3 shadow-2xl transition-transform duration-500 hover:rotate-0 ${i % 2 ? 'rotate-2 md:order-2' : '-rotate-2'}`}>
                <img src={h.imagenes[0]} alt={`Habitación ${h.nombre}`} width="1200" height="800" className="aspect-[3/2] w-full object-cover" />
              </a>
              <div className="text-white">
                <h3 className="font-titulo text-2xl font-bold uppercase tracking-wide">{h.nombre}</h3>
                <p className="mt-1 flex gap-0.5 text-acento" aria-label={`${h.estrellas} estrellas`}>
                  {Array.from({ length: h.estrellas }, (_, k) => <Icono key={k} nombre="estrella" className="size-4 fill-current" />)}
                </p>
                <hr className="my-5 border-lateral-borde" />
                <p className="leading-relaxed text-lateral-texto">{h.descripcion}</p>
                <ul className="mt-5 flex flex-wrap gap-4 text-lateral-texto">
                  {h.comodidades.map(([icono, etiqueta]) => (
                    <li key={etiqueta} title={etiqueta} className="flex items-center gap-1.5 text-sm"><Icono nombre={icono} className="size-5 text-white" />{etiqueta}</li>
                  ))}
                </ul>
                <div className="mt-6 flex flex-wrap items-center gap-6">
                  <p className="font-menu text-sm text-lateral-texto">
                    desde <span className="font-titulo text-2xl font-bold text-white">{bolivianos(h.precio_noche)}</span> por noche
                  </p>
                  <button onClick={() => onIr(`/habitaciones/${h.slug}`)}
                    className="inline-flex items-center gap-2 rounded-full bg-acento px-6 py-2.5 font-menu text-sm font-medium text-white transition-colors hover:bg-acento-oscuro">
                    <Icono nombre="calendario" className="size-4" />Ver y reservar
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}

function Servicios() {
  return (
    <Seccion id="servicios" alterna>
      <TituloSeccion centrado descripcion="Todo lo que necesitas durante tu estadía, sin salir del hotel.">Servicios</TituloSeccion>
      <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3">
        {SERVICIOS.map(([icono, titulo, detalle]) => (
          <div key={titulo} className="group flex gap-4">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-acento text-white ring-4 ring-acento/20 transition-colors group-hover:bg-white group-hover:text-acento group-hover:ring-acento">
              <Icono nombre={icono} className="size-6" />
            </span>
            <div>
              <h3 className="font-titulo text-lg font-bold text-titulo">{titulo}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{detalle}</p>
            </div>
          </div>
        ))}
      </div>
    </Seccion>
  )
}

export function TarjetaResena({ resena }) {
  return (
    <figure className={`${TARJETA} flex flex-col`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-titulo text-5xl leading-none text-acento/30" aria-hidden="true">“</span>
        <InsigniaSentimiento sentimiento={resena.sentimiento} />
      </div>
      <blockquote className="mt-1 flex-1 text-slate-700">{resena.texto}</blockquote>
      <figcaption className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-4">
        <span className="grid size-9 place-items-center rounded-full bg-acento/10 font-titulo font-bold text-acento">{resena.autor?.[0] || '·'}</span>
        <span>
          <span className="block font-menu text-sm font-medium text-titulo">{resena.autor}</span>
          <span className="block text-xs text-slate-400">{fecha(resena.creado_en)}</span>
        </span>
      </figcaption>
    </figure>
  )
}

function FormularioResena({ sesion, onAcceso, onPublicada }) {
  const [texto, setTexto] = useState('')
  const [resultado, setResultado] = useState(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [mias, setMias] = useState([])
  const cerrarResultado = useCallback(() => setResultado(null), [])

  const cargarMias = () => pedir('/resenas/mias').then(setMias).catch(() => setMias([]))
  useEffect(() => { if (sesion) cargarMias(); else setMias([]) }, [sesion?.usuario.id])

  if (!sesion) {
    return (
      <div className={`${TARJETA} mb-10 flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left`}>
        <span className="grid size-14 shrink-0 place-items-center rounded-full bg-acento/10 text-acento"><Icono nombre="mensaje" className="size-7" /></span>
        <div className="flex-1">
          <p className="font-titulo text-lg font-bold text-titulo">¿Te hospedaste con nosotros?</p>
          <p className="text-sm text-slate-600">Inicia sesión o crea tu cuenta para contarnos cómo fue tu estadía.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onAcceso('login')} className={BOTON_SECUNDARIO}>Iniciar sesión</button>
          <button onClick={() => onAcceso('registro')} className={BOTON}>Crear cuenta</button>
        </div>
      </div>
    )
  }

  async function publicar(evento) {
    evento.preventDefault()
    if (!texto.trim()) { setError('Escribe tu reseña antes de publicarla.'); return }
    setOcupado(true); setError(''); setResultado(null)
    try {
      setResultado(await pedir('/resenas', { metodo: 'POST', cuerpo: { texto } }))
      setTexto('')
      cargarMias()
      onPublicada()
    } catch (e) { setError(e.message) }
    finally { setOcupado(false) }
  }

  return (
    <div className="mb-10 grid gap-6 lg:grid-cols-5">
      <form onSubmit={publicar} className={`${TARJETA} lg:col-span-3`}>
        <label htmlFor="mi-resena" className="font-titulo text-lg font-bold text-titulo">
          Hola, {sesion.usuario.nombre.split(' ')[0]}. ¿Cómo fue tu estadía?
        </label>
        <textarea id="mi-resena" rows={5} maxLength={5000} value={texto} onChange={(e) => setTexto(e.target.value)}
          placeholder="Cuéntanos sobre la habitación, la atención, el desayuno…" className={`${CAMPO} mt-3 resize-y`} />
        <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="text-center text-xs text-slate-500 sm:text-left">Nuestro modelo de análisis de sentimiento clasificará tu reseña al publicarla.</p>
          <button disabled={ocupado} className={`${BOTON} w-full shrink-0 sm:w-auto`}>{ocupado ? 'Publicando…' : 'Publicar reseña'}</button>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-negativo">{error}</p>}
      </form>
      {resultado && (
        <Modal titulo="¡Gracias por tu reseña!" onCerrar={cerrarResultado}>
          <div className="flex flex-col items-center gap-3 py-2 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-positivo/10 text-positivo"><Icono nombre="check" className="size-7" /></span>
            <p className="text-slate-600">Tu opinión ya se publicó y nos ayuda a mejorar la estadía de todos nuestros huéspedes.</p>
          </div>
        </Modal>
      )}
      <div className={`${TARJETA} lg:col-span-2`}>
        <h3 className="font-titulo text-lg font-bold text-titulo">Tus reseñas</h3>
        {mias.length === 0 ? <p className={`${NOTA} mt-3`}>Todavía no publicaste ninguna.</p> : (
          <ul className="mt-3 max-h-72 divide-y divide-slate-100 overflow-y-auto">
            {mias.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">{fecha(r.creado_en)}</span>
                  <InsigniaSentimiento sentimiento={r.sentimiento} />
                </div>
                <p className="mt-1 text-sm text-slate-700">{r.texto}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Resenas({ sesion, onAcceso }) {
  const [recientes, setRecientes] = useState(null)
  const [estado, setEstado] = useState('')
  const cargar = () => pedirConReintentos('/resenas/recientes', () => setEstado('Conectando con el servidor…'))
    .then((r) => { setRecientes(r); setEstado('') })
    .catch(() => setEstado('No pudimos cargar las reseñas en este momento.'))
  useEffect(() => { cargar() }, [])

  return (
    <Seccion id="resenas" ancho="max-w-6xl">
      <TituloSeccion centrado descripcion="Opiniones reales de nuestros huéspedes. Cada una se clasifica automáticamente como negativa, neutra o positiva con un modelo de procesamiento de lenguaje natural.">
        Lo que dicen nuestros huéspedes
      </TituloSeccion>
      <FormularioResena sesion={sesion} onAcceso={onAcceso} onPublicada={cargar} />
      {recientes === null ? <p className={`${NOTA} text-center`}>{estado || 'Cargando reseñas…'}</p>
        : recientes.length === 0 ? <p className={`${NOTA} text-center`}>Aún no hay reseñas. ¡Sé el primero en dejar una!</p> : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {recientes.map((r) => <TarjetaResena key={r.id} resena={r} />)}
          </div>
        )}
    </Seccion>
  )
}

export default function Landing({ sesion, onAcceso, onSalir, onIrSistema, onIr }) {
  useEffect(() => { document.title = `${HOTEL} · Reseñas de huéspedes` }, [])
  return (
    <div className="min-h-screen bg-white font-sans text-slate-700 antialiased">
      <Navegacion sesion={sesion} onAcceso={onAcceso} onSalir={onSalir} onIrSistema={onIrSistema} onIr={onIr} />
      <main>
        <Portada sesion={sesion} onAcceso={onAcceso} />
        <ElHotel />
        <Habitaciones onIr={onIr} />
        <Servicios />
        <Resenas sesion={sesion} onAcceso={onAcceso} />
      </main>
      <Pie onIr={onIr} />
    </div>
  )
}

export function Pie({ onIr }) {
  return (
    <footer className="bg-lateral px-6 py-10 text-center">
      <img src="/icono-5estrellas.jpg" alt="" width="56" height="56" className="mx-auto size-14 rounded-full border-4 border-lateral-borde object-cover" />
      <p className="mt-3 font-titulo text-xl font-bold text-white">{HOTEL}</p>
      <nav className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2" aria-label="Pie de página">
        {ENLACES.map((e) => <a key={e.id} href={`/#${e.id}`} onClick={(ev) => { ev.preventDefault(); onIr(`/#${e.id}`) }} className="font-menu text-sm text-lateral-texto hover:text-white">{e.titulo}</a>)}
      </nav>
      <p className="mt-6 font-menu text-xs text-lateral-texto/70">Proyecto académico · Tópicos Avanzados de Programación · UAGRM</p>
    </footer>
  )
}
