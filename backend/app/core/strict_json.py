"""Strict JSON ingress for every route (ASGI middleware). Owner: Opus.

A JSON body is checked BEFORE normal decoding, which would keep only the last of duplicate members and so lose the
difference between what a device hashed and what the server validates. Refused with 422 VALIDATION:
- an object with the same member twice, at any depth (`{"seq":1,"seq":1}`);
- the non-standard constants NaN, Infinity and -Infinity;
- a body that is not valid UTF-8 JSON.
Which bodies are inspected follows the framework's own classification (fastapi/routing.py, request body parsing):
a body is decoded as JSON when Content-Type is absent or empty, or when it is application/json or application/*+json.
Every such non-empty body is checked, on every method. More than one Content-Type header is ambiguous and refused
(400) before anything is decoded. Multipart, forms and other declared media types pass through untouched.
The body is read once and forwarded to the route unchanged."""
import json
from email.message import Message as MimeHeader

from starlette.types import ASGIApp, Message, Receive, Scope, Send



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


def classify(content_types: list[bytes]) -> str:
    """'json' | 'other' | 'ambiguous' — the same decision FastAPI makes when it decodes a request body."""
    if len(content_types) > 1:
        return "ambiguous"
    if not content_types or not content_types[0]:
        return "json"                       # FastAPI treats absent and empty header values alike
    msg = MimeHeader()
    msg["content-type"] = content_types[0].decode("latin-1")
    if msg.get_content_maintype() == "application":
        sub = msg.get_content_subtype()
        if sub == "json" or sub.endswith("+json"):
            return "json"
    return "other"


def _refuse(scope: Scope, status: int, message: str, details: dict) -> tuple[dict, dict]:
    rid = dict(scope.get("headers", [])).get(b"x-request-id")
    payload = json.dumps({"error": {"code": "VALIDATION", "message": message,
                                    "details": {**details, **({"request_id": rid.decode("latin-1")} if rid else {})}}}).encode()
    return ({"type": "http.response.start", "status": status,
             "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(payload)).encode())]},
            {"type": "http.response.body", "body": payload})


class StrictJsonMiddleware:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        kind = classify([v for k, v in scope.get("headers", []) if k == b"content-type"])
        if kind == "other":
            return await self.app(scope, receive, send)
        chunks, more = [], True
        while more:
            msg = await receive()
            if msg["type"] == "http.disconnect":
                return
            chunks.append(msg.get("body", b""))
            more = msg.get("more_body", False)
        body = b"".join(chunks)
        refusal = None
        if kind == "ambiguous" and body:
            refusal = _refuse(scope, 400, "More than one Content-Type header", {"reason": "AMBIGUOUS_CONTENT_TYPE"})
        elif kind == "json" and (bad := problem(body)) is not None:
            refusal = _refuse(scope, 422, *bad)
        if refusal:
            for m in refusal:
                await send(m)
            return
        sent = False

        async def replay() -> Message:
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await receive()

        await self.app(scope, replay, send)
