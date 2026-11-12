"""Pruebas de habitaciones y reservas. Ejecutar con: python -m pytest tests"""
from datetime import date, timedelta

import pytest

from tests.conftest import iniciar_sesion

PORTAL = ("joaquin.chumacero@hotel.bo", "portal123")


def dias(n):
    return (date.today() + timedelta(days=n)).isoformat()


def reserva(**cambios):
    datos = {"habitacion": "doble-clasica", "entrada": dias(40), "salida": dias(43), "huespedes": 2,
             "camas": "Dos camas dobles", "desayuno": True}
    return {**datos, **cambios}


def test_habitaciones_publicas(anonimo):
    habitaciones = anonimo.get("/api/habitaciones").json()
    assert [h["slug"] for h in habitaciones] == ["suite-mirador", "doble-clasica"]
    detalle = anonimo.get("/api/habitaciones/suite-mirador").json()
    assert detalle["precio_noche"] == 650 and detalle["especificaciones"] and detalle["tarifas"]["desayuno_por_persona"] == 25
    assert anonimo.get("/api/habitaciones/no-existe").status_code == 404


def test_reservas_iniciales(cliente):
    datos = cliente.get("/api/admin/reservas").json()
    assert datos["resumen"]["confirmadas"] == 3
    assert {r["autor"]["nombre"] for r in datos["reservas"]} == {"Joaquin Chumacero", "Fabiola Mendez", "Saturnino Mamani"}


def test_reservar_calcula_el_total(anonimo):
    portal = iniciar_sesion(anonimo, *PORTAL)
    assert anonimo.post("/api/reservas", json=reserva()).status_code == 401          # sin sesión
    # 3 noches, 3 huéspedes con desayuno: (380 + 60 por la persona extra + 3 x 25) x 3
    r = anonimo.post("/api/reservas", headers=portal, json=reserva(huespedes=3, total=1))
    assert r.status_code == 201
    assert r.json()["total"] == (380 + 60 + 75) * 3 and r.json()["noches"] == 3 and r.json()["codigo"].startswith("R-")
    sin_desayuno = anonimo.post("/api/reservas", headers=portal, json=reserva(desayuno=False, entrada=dias(50), salida=dias(51)))
    assert sin_desayuno.json()["total"] == 380
    assert len(anonimo.get("/api/reservas/mias", headers=portal).json()) == 3   # 1 inicial + 2 nuevas


@pytest.mark.parametrize("cambios, mensaje", [
    ({"entrada": dias(-1)}, "anterior a hoy"),
    ({"salida": dias(40)}, "posterior a la de entrada"),
    ({"salida": dias(80)}, "como máximo 30 noches"),
    ({"huespedes": 5}, "como máximo 4 huéspedes"),
    ({"camas": "Litera"}, "opciones de camas"),
    ({"entrada": "20-12-2026"}, "AAAA-MM-DD"),
])
def test_reserva_invalida(anonimo, cambios, mensaje):
    r = anonimo.post("/api/reservas", headers=iniciar_sesion(anonimo, *PORTAL), json=reserva(**cambios))
    assert r.status_code == 422 and mensaje in r.json()["detail"]


def test_sin_disponibilidad(anonimo):
    """La suite tiene 2 unidades: la tercera reserva que se cruza en fechas se rechaza."""
    portal = iniciar_sesion(anonimo, *PORTAL)
    suite = reserva(habitacion="suite-mirador", camas="Cama king", entrada=dias(60), salida=dias(63))
    assert anonimo.post("/api/reservas", headers=portal, json=suite).status_code == 201
    assert anonimo.post("/api/reservas", headers=portal, json={**suite, "entrada": dias(62), "salida": dias(64)}).status_code == 201
    consulta = anonimo.get(f"/api/habitaciones/suite-mirador/disponibilidad?entrada={dias(62)}&salida={dias(63)}").json()
    assert consulta == {"disponible": False, "libres": 0, "noches": 1}
    r = anonimo.post("/api/reservas", headers=portal, json=suite)
    assert r.status_code == 409 and "No quedan" in r.json()["detail"]
    # Fechas que solo se tocan (salida = entrada) no se cruzan
    assert anonimo.post("/api/reservas", headers=portal, json={**suite, "entrada": dias(64), "salida": dias(65)}).status_code == 201


def test_cancelar_libera_la_habitacion(anonimo):
    joaquin = iniciar_sesion(anonimo, *PORTAL)
    fabiola = iniciar_sesion(anonimo, "fabiola.mendez@hotel.bo", "portal123")
    suite = reserva(habitacion="suite-mirador", camas="Cama king", entrada=dias(70), salida=dias(72))
    ids = [anonimo.post("/api/reservas", headers=joaquin, json=suite).json()["id"] for _ in range(2)]
    assert anonimo.post("/api/reservas", headers=fabiola, json=suite).status_code == 409
    assert anonimo.post(f"/api/reservas/{ids[0]}/cancelar", headers=fabiola).status_code == 404   # no es suya
    r = anonimo.post(f"/api/reservas/{ids[0]}/cancelar", headers=joaquin)
    assert r.status_code == 200 and r.json()["estado"] == "cancelada"
    assert anonimo.post(f"/api/reservas/{ids[0]}/cancelar", headers=joaquin).status_code == 409
    assert anonimo.post("/api/reservas", headers=fabiola, json=suite).status_code == 201


def test_admin_cancela_cualquier_reserva(cliente):
    primera = cliente.get("/api/admin/reservas").json()["reservas"][0]
    assert cliente.post(f"/api/reservas/{primera['id']}/cancelar").json()["estado"] == "cancelada"
    resumen = cliente.get("/api/admin/reservas").json()["resumen"]
    assert resumen["confirmadas"] == 2 and resumen["canceladas"] == 1
