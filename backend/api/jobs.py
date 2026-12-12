"""Background scan job queue and sliding-window rate limiter."""

import threading
import time
import uuid
from concurrent.futures import Future, ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from dataclasses import dataclass, field
from typing import Any, Callable


class RateLimitExceeded(RuntimeError):
    """Raised when a user exceeds the hourly scan limit."""


class RateLimiter:
    """Thread-safe sliding-window rate limiter (per user/IP key)."""

    def __init__(self, window_seconds: int = 3600) -> None:
        self._window = window_seconds
        self._events: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def check_and_record(self, key: str, max_requests: int) -> None:
        now = time.time()
        cutoff = now - self._window
        with self._lock:
            timestamps = [t for t in self._events.get(key, []) if t > cutoff]
            if len(timestamps) >= max_requests:
                raise RateLimitExceeded(
                    f"Rate limit exceeded: maximum {max_requests} scans per hour."
                )
            timestamps.append(now)
            self._events[key] = timestamps


@dataclass
class JobRecord:
    """State of an asynchronous scan job."""

    job_id: str
    user_id: int | None
    status: str = "queued"  # queued | running | completed | failed
    scan_id: int | None = None
    result: dict[str, Any] | None = None
    error_message: str | None = None
    created_at: float = field(default_factory=time.time)


class ScanJobQueue:
    """In-process background worker pool with per-scan timeout enforcement."""

    def __init__(self, max_workers: int = 4) -> None:
        self._executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="codenadi-scan")
        self._jobs: dict[str, JobRecord] = {}
        self._lock = threading.Lock()

    def enqueue(
        self,
        fn: Callable[[], dict[str, Any]],
        user_id: int | None,
        timeout_seconds: int = 600,
    ) -> JobRecord:
        job_id = uuid.uuid4().hex[:16]
        rec = JobRecord(job_id=job_id, user_id=user_id, status="queued")
        with self._lock:
            self._jobs[job_id] = rec

        def _runner() -> None:
            with self._lock:
                rec.status = "running"
            inner_exec = ThreadPoolExecutor(max_workers=1)
            fut: Future = inner_exec.submit(fn)
            try:
                res = fut.result(timeout=timeout_seconds)
                with self._lock:
                    rec.status = "completed"
                    rec.result = res
                    rec.scan_id = res.get("scan_id")
            except FuturesTimeoutError:
                fut.cancel()
                with self._lock:
                    rec.status = "failed"
                    rec.error_message = f"Scan timed out after {timeout_seconds} seconds."
            except Exception as exc:
                with self._lock:
                    rec.status = "failed"
                    rec.error_message = str(exc)
            finally:
                inner_exec.shutdown(wait=False)

        self._executor.submit(_runner)
        return rec

    def get(self, job_id: str) -> JobRecord | None:
        with self._lock:
            return self._jobs.get(job_id)
