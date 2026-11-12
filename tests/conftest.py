"""Fixtures compartidos: la API con una base SQLite vacía en una carpeta temporal."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))

from api import main  # noqa: E402


@pytest.fixture()
def anonimo(tmp_path, monkeypatch):
    """Cliente sin sesión. Al arrancar, la API crea las tablas y los usuarios iniciales."""
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{tmp_path / 'prueba.db'}")
    with TestClient(main.app) as c:
        yield c


def iniciar_sesion(cliente, correo, contrasena):
    respuesta = cliente.post("/api/auth/login", json={"correo": correo, "contrasena": contrasena})
    assert respuesta.status_code == 200, respuesta.text
    return {"Authorization": f"Bearer {respuesta.json()['token']}"}


@pytest.fixture()
def cliente(anonimo):
    """Cliente con la sesión del administrador en todas sus peticiones."""
    anonimo.headers.update(iniciar_sesion(anonimo, "admin", "admin"))
    return anonimo
