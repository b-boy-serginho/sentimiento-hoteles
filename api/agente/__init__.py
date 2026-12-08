"""Agente de atención al huésped (proyecto final).

Recibe el mensaje de un huésped desde la web del hotel y decide qué hacer con él:

    mensaje -> Enrutador (patrón 7) -> especialista en reseñas  (patrones 1 y 4)
                                    -> especialista en reservas (patrón 1)
                                    -> fuera de alcance (respuesta fija)

El especialista en reseñas usa el clasificador de sentimiento del primer parcial
(artefactos/modelo_final.joblib) como herramienta, y su resultado real decide el
tono de la respuesta. Cada ejecución deja un registro reproducible (registro.py).
"""
from api.agente.agente import AgenteHotel, Turno
from api.agente.cliente import ClienteLLM, crear_cliente
from api.agente.servicios import ServicioNoDisponible, ServiciosHotel

__all__ = ["AgenteHotel", "Turno", "ClienteLLM", "crear_cliente", "ServicioNoDisponible", "ServiciosHotel"]
