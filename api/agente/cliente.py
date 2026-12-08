"""Cliente mínimo de Claude para el agente (adaptado de patrones-agenticos/comun/cliente.py).

- `completar`    -> una llamada normal (texto y, si se pasan, herramientas).
- `estructurado` -> una llamada que devuelve un objeto Pydantic validado.

Acumula el uso de tokens de cada ejecución para dejarlo en el registro.
La configuración se lee de variables de entorno:

    ANTHROPIC_API_KEY      llave de la API (obligatoria para usar el agente)
    AGENTE_MODELO          modelo principal  (por defecto claude-sonnet-5-5)
    AGENTE_MODELO_RAPIDO   modelo barato     (por defecto claude-haiku-5-5)
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)

MODELO_POR_DEFECTO = "claude-sonnet-5-5"
MODELO_RAPIDO_POR_DEFECTO = "claude-haiku-5-5"

# Precio en dólares por millón de tokens (entrada, salida). Solo para estimar el costo.
PRECIOS: dict[str, tuple[float, float]] = {
    "claude-haiku-5-5": (0.10, 0.50),
    "claude-sonnet-5-5": (2.00, 10.00),
    "claude-opus-5-5": (4.00, 20.00),
}


@dataclass(frozen=True)
class Config:
    api_key: str
    modelo: str = MODELO_POR_DEFECTO
    modelo_rapido: str = MODELO_RAPIDO_POR_DEFECTO


def leer_config() -> Config | None:
    """Config desde el entorno, o None si falta la llave (el agente queda desactivado)."""
    api_key = (os.environ.get("ANTHROPIC_API_KEY") or "").strip()
    if not api_key:
        return None
    return Config(api_key=api_key,
                  modelo=os.environ.get("AGENTE_MODELO") or MODELO_POR_DEFECTO,
                  modelo_rapido=os.environ.get("AGENTE_MODELO_RAPIDO") or MODELO_RAPIDO_POR_DEFECTO)


@dataclass
class Uso:
    """Llamadas, tokens y costo estimado de una ejecución."""

    llamadas: int = 0
    tokens_entrada: int = 0
    tokens_salida: int = 0
    costo_usd: float = 0.0
    por_modelo: dict[str, int] = field(default_factory=dict)

    def registrar(self, modelo: str, usage: Any) -> None:
        entrada = getattr(usage, "input_tokens", 0) or 0
        salida = getattr(usage, "output_tokens", 0) or 0
        precio_entrada, precio_salida = PRECIOS.get(modelo, (0.0, 0.0))
        self.llamadas += 1
        self.tokens_entrada += entrada
        self.tokens_salida += salida
        self.costo_usd += (entrada * precio_entrada + salida * precio_salida) / 1_000_000
        self.por_modelo[modelo] = self.por_modelo.get(modelo, 0) + 1

    def a_dict(self) -> dict:
        return {"llamadas": self.llamadas, "tokens_entrada": self.tokens_entrada,
                "tokens_salida": self.tokens_salida, "costo_usd": round(self.costo_usd, 6),
                "por_modelo": dict(self.por_modelo)}


class RespuestaRechazada(RuntimeError):
    """El modelo declinó responder (stop_reason == "refusal")."""


class ClienteLLM:
    """Envoltura delgada del SDK oficial de Anthropic."""

    def __init__(self, config: Config) -> None:
        import anthropic  # se importa aquí para que la API arranque aunque falte el paquete

        self.config = config
        self.uso = Uso()
        # Límite de tiempo y reintentos acotados: una petición web no puede quedar colgada.
        self._sdk = anthropic.Anthropic(api_key=config.api_key, timeout=45.0, max_retries=2)

    def nuevo_uso(self) -> Uso:
        """Reinicia el contador al empezar una ejecución y lo devuelve."""
        self.uso = Uso()
        return self.uso

    def _parametros(self, mensajes, sistema, herramientas, modelo, max_tokens, forzar_herramienta) -> dict:
        if isinstance(mensajes, str):
            mensajes = [{"role": "user", "content": mensajes}]
        parametros: dict[str, Any] = {"model": modelo or self.config.modelo, "max_tokens": max_tokens,
                                      "messages": mensajes}
        if sistema:
            parametros["system"] = sistema
        if herramientas:
            parametros["tools"] = herramientas
            if forzar_herramienta:
                # El modelo DEBE elegir una de las herramientas (decidir es parte del patrón).
                parametros["tool_choice"] = {"type": "any"}
        return parametros

    def _revisar(self, modelo: str, respuesta: Any) -> Any:
        self.uso.registrar(getattr(respuesta, "model", None) or modelo, respuesta.usage)
        if respuesta.stop_reason == "refusal":
            raise RespuestaRechazada("El modelo declinó la petición.")
        return respuesta

    def completar(self, mensajes, *, sistema: str | None = None, herramientas: list[dict] | None = None,
                  modelo: str | None = None, max_tokens: int = 2000, forzar_herramienta: bool = False) -> Any:
        """Una llamada a Claude; devuelve el mensaje completo (content, stop_reason, usage)."""
        p = self._parametros(mensajes, sistema, herramientas, modelo, max_tokens, forzar_herramienta)
        return self._revisar(p["model"], self._sdk.beta.messages.create(**p))

    def estructurado(self, esquema: type[T], mensajes, *, sistema: str | None = None,
                     modelo: str | None = None, max_tokens: int = 2000) -> T:
        """Una llamada cuya salida cumple el esquema Pydantic (salidas estructuradas)."""
        p = self._parametros(mensajes, sistema, None, modelo, max_tokens, False)
        respuesta = self._sdk.beta.messages.parse(output_format=esquema, **p)
        return self._revisar(p["model"], respuesta).parsed_output


def crear_cliente() -> ClienteLLM | None:
    """Cliente listo para usar, o None si no hay llave configurada."""
    config = leer_config()
    return ClienteLLM(config) if config else None


# --- Lectura de un mensaje de respuesta ------------------------------------------------

def texto_de(mensaje: Any) -> str:
    return "\n".join(b.text for b in mensaje.content if b.type == "text").strip()


def llamadas_de(mensaje: Any) -> list[Any]:
    return [b for b in mensaje.content if b.type == "tool_use"]
