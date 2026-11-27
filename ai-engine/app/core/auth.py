import hashlib
import hmac
import time

REPLAY_WINDOW_SECONDS = 300


def sign_payload(secret: str, timestamp: str, body: str) -> str:
    canonical = f"{timestamp}.{body}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), canonical, hashlib.sha256).hexdigest()


def verify_signature(secret: str, timestamp: str | None, signature: str | None, body: str) -> bool:
    if not timestamp or not signature:
        return False
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs(int(time.time()) - ts) > REPLAY_WINDOW_SECONDS:
        return False
    expected = sign_payload(secret, timestamp, body)
    return hmac.compare_digest(expected, signature)
