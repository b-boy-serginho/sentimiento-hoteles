"""El agente de atención al huésped: valida, enruta, delega y registra.

    mensaje del huésped
        │ validación (código)
        ▼
    Enrutador (patrón 7) ──► confianza baja  → pide aclarar
        ├── resena            → EspecialistaResenas  (patrones 1 + 4, usa el modelo del 1er parcial)
        ├── reservas          → EspecialistaReservas (patrón 1)
        └── fuera_de_alcance  → respuesta fija, sin llamar a herramientas

Todas las ejecuciones, también las que fallan, quedan en el registro (registro.py).
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from typing import Any, Literal

from api.agente import registro as registros
from api.agente.enrutador import Enrutador
from api.agente.especialistas import EspecialistaResenas, EspecialistaReservas, Resultado
from api.agente.registro import RegistroEjecucion
from api.agente.servicios import ServiciosHotel

logger = logging.getLogger("agente")

MAX_CARACTERES_MENSAJE = 1000
MAX_CARACTERES_TURNO = 2000
MAX_TURNOS = 10

MENSAJE_FUERA_DE_ALCANCE = ("Solo puedo ayudarte con temas del hotel: recibir tu opinión sobre la estadía y "
                            "consultar habitaciones, precios y disponibilidad. ¿Te ayudo con alguno de ellos?")
MENSAJE_ACLARAR = ("¿En qué te puedo ayudar? Puedo recibir tu opinión sobre tu estadía o consultar "
                   "habitaciones y disponibilidad para unas fechas.")
MENSAJE_FALLO_AGENTE = ("El asistente no está disponible en este momento. Inténtalo de nuevo en unos minutos; "
                        "mientras tanto puedes ver las habitaciones y reservar desde la web.")
_HAY_LETRAS = re.compile(r"[^\W\d_]", re.UNICODE)


@dataclass
class Turno:
    rol: Literal["huesped", "asistente"]
    texto: str


class EntradaInvalida(ValueError):
    pass


def validar(mensaje: str, historial: list[Turno]) -> tuple[str, list[Turno]]:
    """Límites de entrada (además de los que ya aplica la API con Pydantic)."""
    mensaje = (mensaje or "").strip()
    if not mensaje:
        raise EntradaInvalida("Escribe un mensaje.")
    if len(mensaje) > MAX_CARACTERES_MENSAJE:
        raise EntradaInvalida(f"El mensaje supera los {MAX_CARACTERES_MENSAJE} caracteres.")
    if len(historial) > MAX_TURNOS:
        historial = historial[-MAX_TURNOS:]  # solo se conserva lo más reciente
    limpio = []
    for turno in historial:
        texto = (turno.texto or "").strip()[:MAX_CARACTERES_TURNO]
        if texto and turno.rol in ("huesped", "asistente"):
            limpio.append(Turno(turno.rol, texto))
    return mensaje, limpio


def conversacion_en_texto(mensaje: str, historial: list[Turno]) -> str:
    """Entrada del enrutador: la conversación reciente y el último mensaje."""
    lineas = [f"{'Huésped' if t.rol == 'huesped' else 'Asistente'}: {t.texto}" for t in historial[-6:]]
    previa = "\n".join(lineas) if lineas else "(sin mensajes previos)"
    return f"Conversación previa:\n{previa}\n\nÚltimo mensaje del huésped:\n{mensaje}"


def conversacion_en_mensajes(mensaje: str, historial: list[Turno]) -> list[dict]:
    """Entrada de los especialistas: mensajes alternados user/assistant que empiezan por el huésped."""
    mensajes: list[dict] = []
    for turno in [*historial, Turno("huesped", mensaje)]:
        rol = "user" if turno.rol == "huesped" else "assistant"
        if not mensajes and rol == "assistant":
            continue
        if mensajes and mensajes[-1]["role"] == rol:
            mensajes[-1]["content"] += "\n\n" + turno.texto
        else:
            mensajes.append({"role": rol, "content": turno.texto})
    return mensajes


class AgenteHotel:
    def __init__(self, cliente: Any, servicios: ServiciosHotel, guardar_registro: bool = True) -> None:
        self.cliente = cliente
        self.enrutador = Enrutador(cliente)
        self.especialistas = {"resena": EspecialistaResenas(cliente, servicios),
                              "reservas": EspecialistaReservas(cliente, servicios)}
        self.guardar_registro = guardar_registro

    def responder(self, mensaje: str, historial: list[Turno] | None = None,
                  usuario_id: int | None = None) -> dict:
        historial = historial or []
        registro = RegistroEjecucion(mensaje=mensaje, usuario_id=usuario_id, turnos_previos=len(historial))
        uso = self.cliente.nuevo_uso()
        try:
            resultado = self._atender(mensaje, historial, registro)
        except Exception as error:  # fallo del modelo de lenguaje, de red, etc.: respuesta clara
            logger.exception("Fallo del agente")
            registro.error(f"agente: {type(error).__name__}: {error}")
            resultado = Resultado("error", MENSAJE_FALLO_AGENTE)
        registro.cerrar(resultado.tipo, resultado.respuesta, uso.a_dict())
        if self.guardar_registro:
            registros.guardar(registro)
        return {"tipo": resultado.tipo, "respuesta": resultado.respuesta, "datos": resultado.datos,
                "registro": registro.a_dict()}

    def _atender(self, mensaje: str, historial: list[Turno], registro: RegistroEjecucion) -> Resultado:
        try:
            mensaje, historial = validar(mensaje, historial)
        except EntradaInvalida as e:
            registro.paso("validacion", valida=False, motivo=str(e))
            return Resultado("pregunta", str(e))
        if not _HAY_LETRAS.search(mensaje):
            registro.paso("validacion", valida=False, motivo="sin palabras")
            return Resultado("pregunta", "No entendí tu mensaje. ¿Puedes escribirlo con palabras?")
        registro.paso("validacion", valida=True)

        # Patrón 7 · Router: elegir el flujo según la intención.
        ruta = self.enrutador.clasificar(conversacion_en_texto(mensaje, historial))
        registro.ruta = ruta.model_dump()
        if not self.enrutador.es_confiable(ruta):
            registro.paso("enrutador", decision="pedir_aclaracion")
            return Resultado("pregunta", MENSAJE_ACLARAR, {"ruta": ruta.ruta})
        registro.paso("enrutador", decision=f"derivar_a_{ruta.ruta}")
        if ruta.ruta == "fuera_de_alcance":
            return Resultado("rechazo", MENSAJE_FUERA_DE_ALCANCE, {"ruta": ruta.ruta})

        resultado = self.especialistas[ruta.ruta].atender(conversacion_en_mensajes(mensaje, historial), registro)
        resultado.datos = {"ruta": ruta.ruta, **resultado.datos}
        return resultado
