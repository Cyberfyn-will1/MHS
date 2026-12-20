"""
Cache and rate-limit counter storage.

Author : Newton Paul
Project: Mengo Hub School (MHS)
Created: 2026-12-05
Purpose: Provide one small interface used for caching and rate limiting.

Two backends are supported:
  * Redis   - used when REDIS_URL is reachable. Shared by all worker
              processes, which is what a multi-worker production server needs.
  * Memory  - an automatic fallback so a single laptop still works with no
              external service. It is per-process, so it is only suitable for
              development or a single-worker deployment.

The rest of the code never needs to know which one is active.
"""

from __future__ import annotations

import threading
import time
from typing import Any

from .config import get_config
from .logging_setup import get_logger

log = get_logger("mhs.cache")


class MemoryBackend:
    """Thread-safe in-process store with expiry. Development fallback only."""

    def __init__(self) -> None:
        self._data: dict[str, tuple[Any, float | None]] = {}
        self._lock = threading.Lock()

    def _purge(self, key: str) -> None:
        item = self._data.get(key)
        if item and item[1] is not None and item[1] <= time.time():
            self._data.pop(key, None)

    def get(self, key: str) -> Any:
        with self._lock:
            self._purge(key)
            item = self._data.get(key)
            return item[0] if item else None

    def set(self, key: str, value: Any, ttl: int | None = None) -> None:
        expires = time.time() + ttl if ttl else None
        with self._lock:
            self._data[key] = (value, expires)

    def delete(self, key: str) -> None:
        with self._lock:
            self._data.pop(key, None)

    def incr(self, key: str, window: int) -> int:
        """Increment a counter and return its value, resetting after `window`."""
        now = time.time()
        with self._lock:
            value, expires = self._data.get(key, (0, None))
            if expires is None or expires <= now:
                value, expires = 0, now + window
            value = int(value) + 1
            self._data[key] = (value, expires)
            return value

    def ttl(self, key: str) -> int:
        with self._lock:
            item = self._data.get(key)
            if not item or item[1] is None:
                return 0
            return max(0, int(item[1] - time.time()))

    def ping(self) -> bool:
        return True

    def clear(self) -> None:
        with self._lock:
            self._data.clear()


class RedisBackend:
    """Thin wrapper over redis-py with the same method names as MemoryBackend."""

    def __init__(self, url: str) -> None:
        import redis  # imported lazily so the package is optional

        self._client = redis.Redis.from_url(
            url, decode_responses=True, protocol=2,
            socket_connect_timeout=2, socket_timeout=2
        )
        self._client.ping()

    def get(self, key: str) -> Any:
        return self._client.get(key)

    def set(self, key: str, value: Any, ttl: int | None = None) -> None:
        self._client.set(key, value, ex=ttl)

    def delete(self, key: str) -> None:
        self._client.delete(key)

    def incr(self, key: str, window: int) -> int:
        pipe = self._client.pipeline()
        pipe.incr(key)
        pipe.ttl(key)
        value, remaining = pipe.execute()
        if remaining is None or remaining < 0:
            self._client.expire(key, window)
        return int(value)

    def ttl(self, key: str) -> int:
        return max(0, int(self._client.ttl(key) or 0))

    def ping(self) -> bool:
        return bool(self._client.ping())

    def clear(self) -> None:
        self._client.flushdb()


class Cache:
    """Facade that picks Redis when available and degrades to memory."""

    def __init__(self) -> None:
        cfg = get_config()
        self.backend_name = "memory"
        self._backend: MemoryBackend | RedisBackend = MemoryBackend()
        if cfg.REDIS_ENABLED:
            try:
                self._backend = RedisBackend(cfg.REDIS_URL)
                self.backend_name = "redis"
                log.info("Cache backend: Redis at %s", cfg.REDIS_URL)
            except Exception as exc:  # pragma: no cover - depends on env
                if cfg.REDIS_REQUIRED:
                    raise RuntimeError(f"Redis is required but unavailable: {exc}")
                log.warning("Redis unavailable (%s); using in-process cache", exc)

    # -- simple key/value ------------------------------------------------
    def get(self, key: str) -> Any:
        try:
            return self._backend.get(key)
        except Exception:  # keep serving if Redis blips
            return None

    def set(self, key: str, value: Any, ttl: int | None = None) -> None:
        try:
            self._backend.set(key, value, ttl)
        except Exception:
            pass

    def delete(self, key: str) -> None:
        try:
            self._backend.delete(key)
        except Exception:
            pass

    # -- rate limiting ---------------------------------------------------
    def hit(self, key: str, limit: int, window: int) -> tuple[bool, int]:
        """
        Record one hit against `key`.

        Returns (allowed, retry_after_seconds). When the limit is exceeded,
        retry_after tells the caller how long to wait.
        """
        try:
            count = self._backend.incr(key, window)
        except Exception:
            return True, 0
        if count > limit:
            return False, max(1, self._backend.ttl(key))
        return True, 0

    def ping(self) -> bool:
        try:
            return self._backend.ping()
        except Exception:
            return False

    def stats(self) -> dict:
        return {"backend": self.backend_name, "healthy": self.ping()}


_cache: Cache | None = None


def get_cache() -> Cache:
    """Return the process-wide cache instance."""
    global _cache
    if _cache is None:
        _cache = Cache()
    return _cache
