"""Pruebas de usuarios, roles y reseñas de huéspedes. Ejecutar con: python -m pytest tests"""
import pytest

from tests.conftest import iniciar_sesion

PORTAL = ("joaquin.chumacero@hotel.bo", "portal123")


def test_usuarios_iniciales(cliente):
    usuarios = {u["correo"]: u for u in cliente.get("/api/admin/usuarios").json()}
    assert usuarios["admin"]["rol"] == "admin"
    for correo in ("joaquin.chumacero@hotel.bo", "fabiola.mendez@hotel.bo", "saturnino.mamani@hotel.bo"):
        assert usuarios[correo]["rol"] == "portal" and usuarios[correo]["resenas"] == 2


def test_resenas_iniciales_clasificadas_por_el_modelo(cliente):
    datos = cliente.get("/api/admin/resenas").json()
    assert len(datos["resenas"]) == 6 and datos["resumen"]["sin_clasificar"] == 0
    sucia = next(r for r in datos["resenas"] if r["texto"].startswith("Habitación sucia"))
    assert sucia["sentimiento"] == "negativo" and sucia["autor"]["nombre"] == "Saturnino Mamani"


def test_contrasenas_guardadas_como_hash(anonimo):
    from api import bd
    from api.bd import Usuario
    with bd._fabrica_sesiones() as sesion:
        admin = sesion.query(Usuario).filter_by(correo="admin").one()
    assert "admin" not in admin.contrasena_hash and admin.contrasena_hash.startswith("pbkdf2_sha256$")


@pytest.mark.parametrize("correo, contrasena", [("admin", "otra"), ("nadie@hotel.bo", "portal123")])
def test_login_incorrecto(anonimo, correo, contrasena):
    r = anonimo.post("/api/auth/login", json={"correo": correo, "contrasena": contrasena})
    assert r.status_code == 401 and r.json()["detail"] == "Correo o contraseña incorrectos."


def test_login_devuelve_rol(anonimo):
    r = anonimo.post("/api/auth/login", json={"correo": " ADMIN ", "contrasena": "admin"})
    assert r.status_code == 200 and r.json()["usuario"]["rol"] == "admin"
    assert anonimo.get("/api/auth/yo", headers={"Authorization": f"Bearer {r.json()['token']}"}).json()["correo"] == "admin"


@pytest.mark.parametrize("metodo, ruta", [
    ("post", "/api/predecir"), ("post", "/api/preprocesar"), ("get", "/api/metricas"),
    ("get", "/api/admin/usuarios"), ("get", "/api/admin/resenas"),
])
def test_sistema_solo_para_admin(anonimo, metodo, ruta):
    cuerpo = {"json": {"texto": "Muy buen hotel"}} if metodo == "post" else {}
    assert getattr(anonimo, metodo)(ruta, **cuerpo).status_code == 401           # sin sesión
    portal = iniciar_sesion(anonimo, *PORTAL)
    r = getattr(anonimo, metodo)(ruta, headers=portal, **cuerpo)
    assert r.status_code == 403 and "administrador" in r.json()["detail"]


def test_token_alterado_rechazado(anonimo):
    token = anonimo.post("/api/auth/login", json={"correo": PORTAL[0], "contrasena": PORTAL[1]}).json()["token"]
    contenido, firma = token.split(".")
    alterada = ("y" if firma[0] == "x" else "x") + firma[1:]
    assert anonimo.get("/api/auth/yo", headers={"Authorization": f"Bearer {contenido}.{alterada}"}).status_code == 401


def test_registro_crea_usuario_portal(anonimo):
    r = anonimo.post("/api/auth/registro", json={"nombre": "  Ana   Rojas ", "correo": "Ana@Correo.com", "contrasena": "secreta1"})
    assert r.status_code == 201
    assert r.json()["usuario"] | {"id": 0, "creado_en": ""} == {
        "id": 0, "nombre": "Ana Rojas", "correo": "ana@correo.com", "rol": "portal", "activo": True, "creado_en": ""}
    assert iniciar_sesion(anonimo, "ana@correo.com", "secreta1")


@pytest.mark.parametrize("cuerpo, codigo, mensaje", [
    ({"nombre": "Ana", "correo": "joaquin.chumacero@hotel.bo", "contrasena": "secreta1"}, 409, "Ya existe una cuenta"),
    ({"nombre": "Ana", "correo": "no-es-correo", "contrasena": "secreta1"}, 422, "correo válido"),
    ({"nombre": "Ana", "correo": "ana@correo.com", "contrasena": "123"}, 422, "al menos 6 caracteres"),
    ({"nombre": "Ana", "correo": "ana@correo.com"}, 422, 'campo "contrasena"'),
])
def test_registro_invalido(anonimo, cuerpo, codigo, mensaje):
    r = anonimo.post("/api/auth/registro", json=cuerpo)
    assert r.status_code == codigo and mensaje in r.json()["detail"]


def test_registro_no_permite_crear_admin(anonimo):
    r = anonimo.post("/api/auth/registro", json={"nombre": "Pirata", "correo": "p@x.com", "contrasena": "secreta1", "rol": "admin"})
    assert r.json()["usuario"]["rol"] == "portal"


def test_portal_publica_resena_clasificada(anonimo):
    portal = iniciar_sesion(anonimo, *PORTAL)
    assert anonimo.post("/api/resenas", json={"texto": "Muy buen hotel"}).status_code == 401
    r = anonimo.post("/api/resenas", headers=portal, json={"texto": "Hotel excelente, desayuno riquísimo y muy buena ubicación"})
    assert r.status_code == 201 and r.json()["sentimiento"] == "positivo"
    mias = anonimo.get("/api/resenas/mias", headers=portal).json()
    assert len(mias) == 3 and mias[0]["id"] == r.json()["id"]
    recientes = anonimo.get("/api/resenas/recientes").json()                 # público, sin sesión
    assert recientes[0]["id"] == r.json()["id"] and recientes[0]["autor"] == "Joaquin C."
    assert len(recientes) == 6


def test_admin_desactiva_y_elimina_usuario(cliente):
    usuarios = {u["correo"]: u["id"] for u in cliente.get("/api/admin/usuarios").json()}
    fabiola = usuarios["fabiola.mendez@hotel.bo"]
    assert cliente.patch(f"/api/admin/usuarios/{fabiola}", json={"activo": False}).json()["activo"] is False
    r = cliente.post("/api/auth/login", json={"correo": "fabiola.mendez@hotel.bo", "contrasena": "portal123"})
    assert r.status_code == 403
    assert all(not r["autor"].startswith("Fabiola") for r in cliente.get("/api/resenas/recientes").json())

    assert cliente.delete(f"/api/admin/usuarios/{fabiola}").status_code == 204
    assert len(cliente.get("/api/admin/resenas").json()["resenas"]) == 4         # sus 2 reseñas se borran
    assert cliente.delete(f"/api/admin/usuarios/{usuarios['admin']}").status_code == 400  # no a sí mismo


def test_admin_elimina_resena(cliente):
    primera = cliente.get("/api/admin/resenas").json()["resenas"][0]["id"]
    assert cliente.delete(f"/api/admin/resenas/{primera}").status_code == 204
    assert cliente.delete(f"/api/admin/resenas/{primera}").status_code == 404
