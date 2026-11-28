"""Strict JSON ingress for every route (ASGI middleware). Owner: Opus.

A JSON body is checked BEFORE normal decoding, which would keep only the last of duplicate members and so lose the
difference between what a device hashed and what the server validates. Refused with 422 VALIDATION:
- an object with the same member twice, at any depth (`{"seq":1,"seq":1}`);
- the non-standard constants NaN, Infinity and -Infinity;
- a body that is not valid UTF-8 JSON.
Only bodies declared as JSON are inspected; multipart and form uploads pass through untouched."""
import json

from starlette.types import ASGIApp, Message, Receive, Scope, Send

_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


class _Duplicate(ValueError):
    pass


def _pairs(pairs: list[tuple[str, object]]) -> dict:
    seen: dict = {}
    for k, v in pairs:
        if k in seen:
            raise _Duplicate(k)
        seen[k] = v
    return seen


def _constant(name: str):
    raise ValueError(f"non-standard JSON constant {name}")


def problem(body: bytes) -> tuple[str, dict] | None:
    """(message, details) if the body is not strict JSON, else None."""
    if not body.strip():
        return None   # empty body: left to the route (a missing body is a schema error there)
    try:
        json.loads(body.decode("utf-8"), object_pairs_hook=_pairs, parse_constant=_constant)
    except _Duplicate as d:
        return f"Duplicate JSON member {str(d)!r}", {"reason": "DUPLICATE_MEMBER", "member": str(d)}
    except UnicodeDecodeError:
        return "Request body is not UTF-8", {"reason": "ENCODING"}
    except ValueError as e:
        return f"Request body is not strict JSON: {e}", {"reason": "MALFORMED"}
    return None


def _is_json(scope: Scope) -> bool:
    for k, v in scope.get("headers", []):
        if k == b"content-type":
            media = v.split(b";", 1)[0].strip().lower()
            return media == b"application/json" or media.endswith(b"+json")
    return False


class StrictJsonMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") not in _METHODS or not _is_json(scope):
            return await self.app(scope, receive, send)
        chunks, more = [], True
        while more:
            msg = await receive()
            if msg["type"] == "http.disconnect":
                return
            chunks.append(msg.get("body", b""))
            more = msg.get("more_body", False)
        body = b"".join(chunks)
        if (bad := problem(body)) is not None:
            message, details = bad
            rid = dict(scope.get("headers", [])).get(b"x-request-id")
            payload = json.dumps({"error": {"code": "VALIDATION", "message": message,
                                            "details": {**details, **({"request_id": rid.decode("latin-1")} if rid else {})}}}).encode()
            await send({"type": "http.response.start", "status": 422,
                        "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(payload)).encode())]})
            await send({"type": "http.response.body", "body": payload})
            return
        sent = False

        async def replay() -> Message:
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)
