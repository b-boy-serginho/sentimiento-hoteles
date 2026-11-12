// Ventana para iniciar sesión o crear una cuenta de usuario portal.
import React, { useEffect, useState } from 'react'
import { pedir } from './api'
import { BOTON, CAMPO, Icono } from './comunes'

export default function Acceso({ modo, onCambiarModo, onCerrar, onSesion }) {
  const registro = modo === 'registro'
  const [datos, setDatos] = useState({ nombre: '', correo: '', contrasena: '' })
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [verContrasena, setVerContrasena] = useState(false)

  useEffect(() => {
    const cerrarConEscape = (e) => { if (e.key === 'Escape') onCerrar() }
    window.addEventListener('keydown', cerrarConEscape)
    return () => window.removeEventListener('keydown', cerrarConEscape)
  }, [onCerrar])
  useEffect(() => setError(''), [modo])

  const cambiar = (campo) => (e) => setDatos({ ...datos, [campo]: e.target.value })

  async function enviar(evento) {
    evento.preventDefault()
    setOcupado(true); setError('')
    try {
      const cuerpo = registro ? datos : { correo: datos.correo, contrasena: datos.contrasena }
      onSesion(await pedir(registro ? '/auth/registro' : '/auth/login', { metodo: 'POST', cuerpo }))
    } catch (e) { setError(e.message) }
    finally { setOcupado(false) }
  }

  const pestana = (activa) => `flex-1 border-b-2 pb-3 font-menu transition-colors ${activa ? 'border-acento text-titulo' : 'border-transparent text-slate-500 hover:text-acento'}`
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-lateral/70 p-4 backdrop-blur-sm" onClick={onCerrar}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-acceso" onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md rounded-lg bg-white p-8 shadow-2xl">
        <button onClick={onCerrar} aria-label="Cerrar" className="absolute top-4 right-4 text-slate-400 hover:text-titulo">
          <Icono nombre="cerrar" />
        </button>
        <h2 id="titulo-acceso" className="font-titulo text-2xl font-bold text-titulo">{registro ? 'Crea tu cuenta' : 'Bienvenido de nuevo'}</h2>
        <p className="mt-1 text-sm text-slate-500">
          {registro ? 'Regístrate para dejar tu reseña sobre tu estadía.' : 'Inicia sesión con tu correo y contraseña.'}
        </p>

        <div className="mt-6 flex" role="tablist">
          <button role="tab" aria-selected={!registro} onClick={() => onCambiarModo('login')} className={pestana(!registro)}>Iniciar sesión</button>
          <button role="tab" aria-selected={registro} onClick={() => onCambiarModo('registro')} className={pestana(registro)}>Crear cuenta</button>
        </div>

        <form onSubmit={enviar} className="mt-6 space-y-4">
          {registro && (
            <div>
              <label htmlFor="nombre" className="mb-1 block text-sm font-medium text-titulo">Nombre completo</label>
              <input id="nombre" required autoFocus autoComplete="name" value={datos.nombre} onChange={cambiar('nombre')} className={CAMPO} />
            </div>
          )}
          <div>
            <label htmlFor="correo" className="mb-1 block text-sm font-medium text-titulo">Correo</label>
            <input id="correo" required autoFocus={!registro} autoComplete={registro ? 'email' : 'username'}
              type={registro ? 'email' : 'text'} value={datos.correo} onChange={cambiar('correo')} className={CAMPO} />
          </div>
          <div>
            <label htmlFor="contrasena" className="mb-1 block text-sm font-medium text-titulo">Contraseña</label>
            <div className="relative">
              <input id="contrasena" required type={verContrasena ? 'text' : 'password'} minLength={registro ? 6 : undefined}
                autoComplete={registro ? 'new-password' : 'current-password'} value={datos.contrasena} onChange={cambiar('contrasena')}
                className={`${CAMPO} pr-11`} />
              <button type="button" onClick={() => setVerContrasena(!verContrasena)}
                aria-label={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={verContrasena}
                title={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-400 transition-colors hover:text-acento">
                <Icono nombre={verContrasena ? 'ojoTachado' : 'ojo'} className="size-5" />
              </button>
            </div>
            {registro && <p className="mt-1 text-xs text-slate-500">Al menos 6 caracteres.</p>}
          </div>
          {error && <p role="alert" className="text-sm text-negativo">{error}</p>}
          <button disabled={ocupado} className={`${BOTON} w-full`}>
            {ocupado ? 'Un momento…' : registro ? 'Crear cuenta' : 'Iniciar sesión'}
          </button>
        </form>
      </div>
    </div>
  )
}
