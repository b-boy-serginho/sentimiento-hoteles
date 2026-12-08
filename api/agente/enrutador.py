"""Patrón 7 · Router: una llamada barata que identifica la intención y elige el flujo.

No responde al huésped ni usa herramientas: solo decide a qué especialista
derivar. Usa salidas estructuradas, así que la ruta siempre es uno de los
valores permitidos. Si la confianza es baja, el agente no adivina: pide aclarar.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

NombreRuta = Literal["resena", "reservas", "fuera_de_alcance"]
UMBRAL_CONFIANZA = 0.5

SISTEMA_ENRUTADOR = """Eres el enrutador del asistente del hotel. Lee la conversación y el ÚLTIMO mensaje del
huésped y elige el flujo que debe atenderlo. No respondas al huésped.

Flujos:
- resena: el huésped opina, se queja, felicita o cuenta cómo fue su estadía (habitación, limpieza,
  personal, comida, ruido, ubicación...), o dice que quiere dejar su opinión.
- reservas: preguntas sobre habitaciones del hotel, precios, capacidad o disponibilidad en unas fechas,
  o la respuesta del huésped a un dato que el asistente le pidió sobre eso (por ejemplo, las fechas).
- fuera_de_alcance: cualquier otra cosa (tareas escolares, programación, política, otros negocios,
  pedir que el asistente haga reservas, pagos o cancelaciones por el huésped...).

Reglas:
- Si el último mensaje responde a una pregunta del asistente, sigue el flujo de esa conversación.
- confianza: número entre 0 y 1. Usa menos de 0,5 si no se entiende qué quiere («hola», «ayuda»).
- motivo: la intención detectada en pocas palabras."""


class Ruta(BaseModel):
    ruta: NombreRuta
    confianza: float = Field(description="Entre 0 y 1: qué tan clara es la intención.")
    motivo: str = Field(description="Intención detectada en pocas palabras.")


class Enrutador:
    def __init__(self, cliente: Any, umbral: float = UMBRAL_CONFIANZA) -> None:
        self.cliente = cliente
        self.umbral = umbral

    def clasificar(self, conversacion: str) -> Ruta:
        return self.cliente.estructurado(Ruta, conversacion, sistema=SISTEMA_ENRUTADOR,
                                         modelo=self.cliente.config.modelo_rapido, max_tokens=300)

    def es_confiable(self, ruta: Ruta) -> bool:
        return ruta.confianza >= self.umbral
