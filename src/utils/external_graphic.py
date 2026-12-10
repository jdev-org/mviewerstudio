"""Check external symbols using the backend's outgoing network configuration."""

from urllib.parse import urljoin, urlparse

import requests


IMAGE_FORMATS = {"image/png", "image/jpeg", "image/gif", "image/svg+xml", "image/webp"}
IMAGE_REQUEST_TIMEOUT = 10
IMAGE_MAX_REDIRECTS = 5


def check_external_graphic(url, allowed_hosts):
    """Return image metadata or a stable error code and an API HTTP status.

    Only configured proxy hosts may be contacted, including after redirects.
    Requests inherits the backend's proxy and CA environment configuration.
    The streamed GET reads one byte to check access without retaining the image;
    image decoding and rendering remain the responsibility of GeoServer.
    """
    try:
        for redirect_count in range(IMAGE_MAX_REDIRECTS + 1):
            parsed = urlparse(url)
            if (
                parsed.scheme not in ("http", "https")
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
                or parsed.netloc not in allowed_hosts
            ):
                return {"error": "access"}, 403

            with requests.get(
                url, stream=True, timeout=IMAGE_REQUEST_TIMEOUT, allow_redirects=False
            ) as response:
                if response.status_code in (301, 302, 303, 307, 308):
                    location = response.headers.get("Location")
                    if not location or redirect_count == IMAGE_MAX_REDIRECTS:
                        return {"error": "access"}, 502
                    url = urljoin(url, location)
                    continue
                if not 200 <= response.status_code < 300:
                    return {"error": "unavailable", "status": response.status_code}, 502
                content_type = response.headers.get("Content-Type", "")
                image_format = content_type.split(";")[0].strip().lower()
                if image_format not in IMAGE_FORMATS:
                    return {"error": "format"}, 422
                if not next(response.iter_content(chunk_size=1), b""):
                    return {"error": "unavailable"}, 502
                return {"format": image_format}, 200
    except (requests.RequestException, ValueError):
        return {"error": "access"}, 502
