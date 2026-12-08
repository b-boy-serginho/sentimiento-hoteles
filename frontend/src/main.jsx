// Punto de entrada: decide qué ve cada usuario.
//   - Público y usuario portal: la landing (/), cada habitación (/habitaciones/<slug>)
//     y sus reservas (/mis-reservas).
//   - Administrador: además, el sistema de análisis (/sistema).
import React, { useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Acceso from './Acceso'
import Asistente from './Asistente'
import Habitacion from './Habitacion'
import Landing, { Navegacion, Pie } from './Landing'
import MisReservas from './MisReservas'
import Sistema from './Sistema'
import { alCerrarSesion, guardarSesion, leerSesion, pedirConReintentos } from './api'
import './styles.css'

function Raiz() {
  const [sesion, setSesion] = useState(leerSesion)
  const [ruta, setRuta] = useState(window.location.pathname)
  const [acceso, setAcceso] = useState(null)        // 'login' | 'registro' | null

  const cambiarSesion = useCallback((nueva) => { guardarSesion(nueva); setSesion(nueva) }, [])
  /** Navega sin recargar; acepta un ancla de la landing, p. ej. "/#habitaciones". */
  const ir = useCallback((destino) => {
    if (window.location.pathname + window.location.hash !== destino) window.history.pushState(null, '', destino)
    setRuta(window.location.pathname)
    const ancla = destino.split('#')[1]
    // Espera a que se dibuje la página nueva antes de desplazarse.
    setTimeout(() => {
      const elemento = ancla && document.getElementById(ancla)
      if (elemento) elemento.scrollIntoView()
      else window.scrollTo(0, 0)
    }, 50)
  }, [])

  useEffect(() => {
    const alNavegar = () => setRuta(window.location.pathname)
    window.addEventListener('popstate', alNavegar)
    alCerrarSesion(() => cambiarSesion(null))
    // Comprueba que la sesión guardada siga siendo válida (y actualiza nombre o rol).
    if (leerSesion()) {
      pedirConReintentos('/auth/yo')
        .then((usuario) => cambiarSesion({ ...leerSesion(), usuario }))
        .catch((e) => { if (!e.reintentable) cambiarSesion(null) })
    }
    return () => window.removeEventListener('popstate', alNavegar)
  }, [cambiarSesion])

  const esAdmin = sesion?.usuario.rol === 'admin'
  // /sistema sin ser administrador: vuelve a la landing y, sin sesión, pide iniciarla.
  useEffect(() => {
    if (ruta.startsWith('/sistema') && !esAdmin) {
      window.history.replaceState(null, '', '/')
      setRuta('/')
      if (!sesion) setAcceso('login')
    }
  }, [ruta, esAdmin, sesion])

  function alIniciarSesion(nueva) {
    cambiarSesion(nueva)
    setAcceso(null)
    // Desde la landing, el admin va a su sistema; en otras páginas (p. ej. reservando) se queda.
    if (nueva.usuario.rol === 'admin' && ruta === '/') ir('/sistema')
  }
  function salir() {
    cambiarSesion(null)
    ir('/')
  }

  if (ruta.startsWith('/sistema') && esAdmin) {
    return <Sistema usuario={sesion.usuario} onSalir={salir} onVerLanding={() => ir('/')} />
  }
  const navegacion = { sesion, onAcceso: setAcceso, onSalir: salir, onIrSistema: () => ir('/sistema'), onIr: ir }
  const slug = ruta.match(/^\/habitaciones\/([\w-]+)/)?.[1]
  let pagina
  if (slug) pagina = <Habitacion key={slug} slug={slug} sesion={sesion} onAcceso={setAcceso} onIr={ir} />
  else if (ruta.startsWith('/mis-reservas')) pagina = <MisReservas sesion={sesion} onAcceso={setAcceso} onIr={ir} />

  return (
    <>
      {pagina ? (
        <div className="flex min-h-screen flex-col bg-white font-sans text-slate-700 antialiased">
          <Navegacion {...navegacion} fija />
          <main className="flex-1">{pagina}</main>
          <Pie onIr={ir} />
        </div>
      ) : <Landing {...navegacion} />}
      <Asistente sesion={sesion} onAcceso={setAcceso} onIr={ir} />
      {acceso && <Acceso modo={acceso} onCambiarModo={setAcceso} onCerrar={() => setAcceso(null)} onSesion={alIniciarSesion} />}
    </>
  )
}

createRoot(document.getElementById('root')).render(<Raiz />)
