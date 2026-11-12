// Comunicación con la API y sesión del usuario (token guardado en el navegador).

const CLAVE_SESION = 'sesion-hotel'
let token = leerSesion()?.token
let alExpirarSesion = null

export function leerSesion() {
  try { return JSON.parse(localStorage.getItem(CLAVE_SESION)) } catch { return null }
}

export function guardarSesion(sesion) {
  token = sesion?.token
  try {
    if (sesion) localStorage.setItem(CLAVE_SESION, JSON.stringify(sesion))
    else localStorage.removeItem(CLAVE_SESION)
  } catch { /* sin almacenamiento (modo privado): la sesión dura hasta recargar */ }
}

/** Función a llamar cuando la API rechaza el token (sesión expirada o cuenta desactivada). */
export function alCerrarSesion(funcion) { alExpirarSesion = funcion }

function errorReintentable(mensaje) {
  return Object.assign(new Error(mensaje), { reintentable: true })
}

export async function pedir(ruta, { metodo = 'GET', cuerpo } = {}) {
  const cabeceras = {}
  if (token) cabeceras.Authorization = `Bearer ${token}`
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json'
  let respuesta
  try {
    respuesta = await fetch(`/api${ruta}`, {
      method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    })
  } catch { throw errorReintentable('No se pudo conectar con la API.') }
  const datos = await respuesta.json().catch(() => ({}))
  const detalle = typeof datos.detail === 'string' ? datos.detail : null
  if (respuesta.status === 401 && token && !ruta.startsWith('/auth/login')) alExpirarSesion?.()
  if (respuesta.status === 422) throw new Error(detalle || 'Revisa los datos e inténtalo de nuevo.')
  if (respuesta.status >= 502) throw errorReintentable('La API no está disponible.')
  if (!respuesta.ok) throw new Error(detalle || 'La API no está disponible.')
  return datos
}

// En el plan gratuito de Render la API se duerme tras 15 minutos sin uso y tarda
// cerca de un minuto en despertar (mientras tanto responde 502): se reintenta
// cada 5 segundos durante 2 minutos antes de mostrar el error.
export async function pedirConReintentos(ruta, alReintentar, intentos = 24) {
  for (let intento = 1; ; intento++) {
    try { return await pedir(ruta) }
    catch (e) {
      if (!e.reintentable || intento >= intentos) throw e
      alReintentar?.()
      await new Promise((listo) => setTimeout(listo, 5000))
    }
  }
}
