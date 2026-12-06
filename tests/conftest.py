import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get("API_BASE_URL", "http://nginx")


def _wait_for_api(timeout_s: int = 60) -> None:
    deadline = time.time() + timeout_s
    last_error = None
    while time.time() < deadline:
        try:
            resp = requests.get(f"{BASE_URL}/health", timeout=3)
            if resp.status_code == 200:
                return
        except requests.RequestException as exc:
            last_error = exc
        time.sleep(1)
    raise RuntimeError(f"API nie odpowiedziało w {timeout_s}s: {last_error}")


@pytest.fixture(scope="session", autouse=True)
def ensure_api_ready():
    _wait_for_api()


@pytest.fixture
def client():
    session = requests.Session()
    session.cookies.set("shopping_list_key", f"pytest-{uuid.uuid4()}", path="/")
    return session


@pytest.fixture
def base_url():
    return BASE_URL
