import importlib.util
import json
from pathlib import Path
import pytest

MODULE_PATH = Path(__file__).parents[1] / "willy_dev.py"
spec = importlib.util.spec_from_file_location("willy_dev", MODULE_PATH)
agent = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(agent)


@pytest.mark.parametrize("path", [
    "../outside.py", "/etc/passwd", "mhs/../../outside.py", "mhs/.env",
    "mhs/private.key", "mhs/auth.py", ".github/workflows/ci.yml", "data/students.csv",
    "mhs/logs/server.log",
])
def test_rejects_unsafe_paths(path):
    with pytest.raises(agent.AgentError):
        agent.allowed_path(path)


@pytest.mark.parametrize("path", [
    "mhs/web.py", "tests/test_config.py", "public/dashboard.js",
    "templates/dashboard.html", "docs/guide.md", "data/learning-resources/catalog.json",
])
def test_accepts_allowlisted_paths(path):
    assert agent.allowed_path(path) == path


def test_empty_queue_is_a_noop(tmp_path, monkeypatch):
    queue = tmp_path / "tasks.json"
    queue.write_text(json.dumps({"tasks": []}), encoding="utf-8")
    monkeypatch.setattr(agent, "QUEUE", queue)
    assert agent.load_task() is None
