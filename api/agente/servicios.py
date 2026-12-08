"""Servicios del hotel que el agente puede usar como herramientas.

El agente no conoce FastAPI ni la base de datos: recibe tres funciones ya
preparadas por api/main.py. Así usa EXACTAMENTE el mismo servicio de predicción
que /api/predecir (la función `clasificar`, con el pipeline del primer parcial),
y en las pruebas se pueden reemplazar por funciones falsas.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable


class ServicioNoDisponible(RuntimeError):
    """El servicio de predicción (u otro servicio del hotel) no responde."""


class DatoInvalido(ValueError):
    """Un argumento no pasó la validación (fecha, habitación, texto...)."""


@dataclass
class ServiciosHotel:
    # texto -> {"sentimiento", "confianza", "probabilidades", "aviso"}; lanza ServicioNoDisponible
    clasificar: Callable[[str], dict]
    # () -> [{"slug", "nombre", "precio_noche", "capacidad", ...}]
    listar_habitaciones: Callable[[], list[dict]]
    # (slug, entrada "AAAA-MM-DD", salida "AAAA-MM-DD") -> {"disponible", "libres", "noches"}; lanza DatoInvalido
    disponibilidad: Callable[[str, str, str], dict]
