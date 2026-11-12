"""
Contraseñas y sesiones, solo con la biblioteca estándar de Python.

- Contraseñas: PBKDF2-SHA256 con sal aleatoria (nunca se guarda la contraseña).
- Sesión: un token firmado con HMAC-SHA256 que contiene el id del usuario, su
  rol y la fecha de expiración. La clave de firma se lee de CLAVE_SECRETA.
"""
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time

ITERACIONES = 240_000
DURACION_SESION = 8 * 60 * 60          # segundos (8 horas)

logger = logging.getLogger(__name__)
_CLAVE = os.environ.get("CLAVE_SECRETA", "")
if not _CLAVE:
    # Sin clave fija las sesiones se invalidan al reiniciar la API (aceptable en desarrollo).
    logger.warning("CLAVE_SECRETA no está definida: se usa una clave temporal.")
    _CLAVE = secrets.token_hex(32)


def hashear(contrasena: str) -> str:
    sal = secrets.token_hex(16)
    resumen = hashlib.pbkdf2_hmac("sha256", contrasena.encode(), sal.encode(), ITERACIONES)
    return f"pbkdf2_sha256${ITERACIONES}${sal}${resumen.hex()}"


def verificar(contrasena: str, guardado: str) -> bool:
    try:
        _, iteraciones, sal, resumen = guardado.split("$")
    except ValueError:
        return False
    calculado = hashlib.pbkdf2_hmac("sha256", contrasena.encode(), sal.encode(), int(iteraciones))
    return hmac.compare_digest(calculado.hex(), resumen)


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


def _firmar(contenido: str) -> str:
    return _b64(hmac.new(_CLAVE.encode(), contenido.encode(), hashlib.sha256).digest())


def crear_token(usuario_id: int, rol: str) -> str:
    contenido = _b64(json.dumps({"sub": usuario_id, "rol": rol, "exp": int(time.time()) + DURACION_SESION}).encode())
    return f"{contenido}.{_firmar(contenido)}"


def leer_token(token: str) -> dict | None:
    """Devuelve los datos del token, o None si la firma no coincide o ya expiró."""
    try:
        contenido, firma = token.split(".")
        if not hmac.compare_digest(firma, _firmar(contenido)):
            return None
        datos = json.loads(base64.urlsafe_b64decode(contenido + "=" * (-len(contenido) % 4)))
    except (ValueError, TypeError):
        return None
    return datos if datos.get("exp", 0) > time.time() else None
