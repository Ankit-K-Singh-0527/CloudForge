
from urllib.parse import quote

import requests


RENDER_API_BASE_URL = "https://api.render.com/v1"
RENDER_REQUEST_TIMEOUT = (5, 30)


class RenderAPIError(Exception):
    """Base exception for Render API failures."""

    def __init__(
        self,
        message: str,
        status_code: int | None = None,
    ):
        super().__init__(message)
        self.status_code = status_code


class RenderAuthenticationError(RenderAPIError):
    """The Render API key is invalid or unauthorized."""


class RenderPermissionError(RenderAPIError):
    """The API key lacks the required permission."""


class RenderResourceNotFound(RenderAPIError):
    """The requested Render resource does not exist or is inaccessible."""


class RenderRateLimitError(RenderAPIError):
    """Render API rate limit has been exceeded."""


class RenderValidationError(RenderAPIError):
    """Render rejected the supplied request."""


class RenderServiceUnavailable(RenderAPIError):
    """Render API could not be reached or is temporarily unavailable."""


class RenderAPIClient:
    """
    HTTP client for the Render REST API.

    The API key is supplied at initialization and is never returned
    through API responses or included in error messages.
    """

    def __init__(self, api_key: str):
        if not isinstance(api_key, str) or not api_key.strip():
            raise RenderAuthenticationError(
                "A Render API key is required."
            )

        self._api_key = api_key.strip()

        self._session = requests.Session()
        self._session.headers.update({
            "Authorization": f"Bearer {self._api_key}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        })

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict | None = None,
        json: dict | None = None,
    ):
        """Execute an authenticated Render API request."""

        url = f"{RENDER_API_BASE_URL}{path}"

        try:
            response = self._session.request(
                method=method,
                url=url,
                params=params,
                json=json,
                timeout=RENDER_REQUEST_TIMEOUT,
            )

        except requests.Timeout as exc:
            raise RenderServiceUnavailable(
                "Render API request timed out."
            ) from exc

        except requests.ConnectionError as exc:
            raise RenderServiceUnavailable(
                "Could not connect to the Render API."
            ) from exc

        except requests.RequestException as exc:
            raise RenderServiceUnavailable(
                "Render API request failed."
            ) from exc

        status = response.status_code

        if status == 401:
            raise RenderAuthenticationError(
                "Render API key is invalid or unauthorized.",
                status,
            )

        if status == 403:
            raise RenderPermissionError(
                "The Render API key lacks the required permission.",
                status,
            )

        if status == 404:
            raise RenderResourceNotFound(
                "The requested Render resource was not found.",
                status,
            )

        if status == 429:
            raise RenderRateLimitError(
                "Render API rate limit exceeded. Try again later.",
                status,
            )

        if status in (400, 402, 409, 422):
            raise RenderValidationError(
                "Render rejected the requested operation.",
                status,
            )

        if status >= 500:
            raise RenderServiceUnavailable(
                "Render is temporarily unavailable.",
                status,
            )

        if not response.ok:
            raise RenderAPIError(
                "Unexpected response from Render.",
                status,
            )

        if not response.content:
            return {}

        try:
            return response.json()

        except ValueError as exc:
            raise RenderAPIError(
                "Render returned an invalid response.",
                status,
            ) from exc

    def list_workspaces(self) -> list[dict]:
        """
        Retrieve all workspaces accessible to this API key.

        Render uses cursor-based pagination. Each response item
        contains an owner object and its pagination cursor.
        """

        workspaces = []
        cursor = None
        seen_cursors = set()

        while True:
            params = {"limit": 100}

            if cursor:
                params["cursor"] = cursor

            page = self._request(
                "GET",
                "/owners",
                params=params,
            )

            if not isinstance(page, list):
                raise RenderAPIError(
                    "Render returned an unexpected workspace response."
                )

            if not page:
                break

            for item in page:
                if not isinstance(item, dict):
                    continue

                owner = item.get("owner")

                if (
                    isinstance(owner, dict)
                    and owner.get("id")
                    and owner.get("name")
                ):
                    workspaces.append(owner)

            next_cursor = page[-1].get("cursor")

            if not next_cursor:
                break

            if next_cursor in seen_cursors:
                raise RenderAPIError(
                    "Render returned an invalid pagination cursor."
                )

            seen_cursors.add(next_cursor)
            cursor = next_cursor

        return workspaces

    def create_service(self, payload: dict) -> dict:
        """Create a Static Site or Web Service."""

        if not isinstance(payload, dict):
            raise RenderValidationError(
                "A valid service configuration is required."
            )

        return self._request(
            "POST",
            "/services",
            json=payload,
        )

    def get_service(self, service_id: str) -> dict:
        """Retrieve a service by its Render ID."""

        service_id = quote(service_id, safe="")

        return self._request(
            "GET",
            f"/services/{service_id}",
        )

    def trigger_deploy(
        self,
        service_id: str,
        clear_cache: bool = False,
    ) -> dict:
        """Trigger a deployment for an existing service."""

        service_id = quote(service_id, safe="")

        payload = {
            "clearCache": (
                "clear" if clear_cache else "do_not_clear"
            ),
            "deployMode": "build_and_deploy",
        }

        return self._request(
            "POST",
            f"/services/{service_id}/deploys",
            json=payload,
        )

    def list_deploys(
        self,
        service_id: str,
        limit: int = 10,
        cursor: str | None = None,
    ) -> list:
        """List deployments belonging to a service."""

        service_id = quote(service_id, safe="")

        if not isinstance(limit, int) or not 1 <= limit <= 100:
            raise RenderValidationError(
                "Deployment limit must be between 1 and 100."
            )

        params = {"limit": limit}

        if cursor:
            params["cursor"] = cursor

        result = self._request(
            "GET",
            f"/services/{service_id}/deploys",
            params=params,
        )

        if not isinstance(result, list):
            raise RenderAPIError(
                "Render returned an unexpected deployment response."
            )

        return result

    def get_deploy(
        self,
        service_id: str,
        deploy_id: str,
    ) -> dict:
        """Retrieve the details of one deployment."""

        service_id = quote(service_id, safe="")
        deploy_id = quote(deploy_id, safe="")

        return self._request(
            "GET",
            f"/services/{service_id}/deploys/{deploy_id}",
        )

    def close(self):
        """Close the underlying HTTP session."""

        self._session.close()
