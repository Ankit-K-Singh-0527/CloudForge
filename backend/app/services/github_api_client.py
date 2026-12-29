
from urllib.parse import urlsplit

import requests

from app.services.github_token_manager import (
    GitHubReauthorizationRequired,
    get_github_access_token,
)


GITHUB_API_BASE_URL = "https://api.github.com"
GITHUB_API_VERSION = "2022-11-28"

REQUEST_TIMEOUT = (5, 20)
MAX_PAGINATION_PAGES = 100


class GitHubAPIError(Exception):
    """Base exception for GitHub API communication failures."""

    def __init__(
        self,
        message: str,
        status_code: int | None = None,
        retry_after: int | None = None,
    ):
        super().__init__(message)
        self.status_code = status_code
        self.retry_after = retry_after


class GitHubAuthenticationError(GitHubAPIError):
    """Raised when GitHub rejects the access token."""


class GitHubPermissionError(GitHubAPIError):
    """Raised when the connected account lacks required permissions."""


class GitHubResourceNotFound(GitHubAPIError):
    """Raised when a GitHub resource cannot be found."""


class GitHubRateLimitError(GitHubAPIError):
    """Raised when GitHub API rate limits are reached."""


class GitHubValidationError(GitHubAPIError):
    """Raised when GitHub rejects request data."""


class GitHubAPIClient:
    """
    Authenticated GitHub REST API client for a CloudForge user.

    Tokens are retrieved through the token manager and are never
    returned by this client or included in error messages.
    """

    def __init__(self, user):
        if user is None or not getattr(user, "id", None):
            raise GitHubAPIError(
                "A valid CloudForge user is required."
            )

        self.access_token = get_github_access_token(user)

        if not isinstance(self.access_token, str) or not self.access_token:
            raise GitHubAuthenticationError(
                "A valid GitHub access token is unavailable."
            )

        self.session = requests.Session()

        self.session.headers.update({
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {self.access_token}",
            "X-GitHub-Api-Version": GITHUB_API_VERSION,
            "Content-Type": "application/json",
        })

    @staticmethod
    def _build_url(path: str) -> str:
        """Build an API URL from a relative GitHub API path."""

        if not isinstance(path, str) or not path:
            raise GitHubAPIError("A valid GitHub API path is required.")

        parsed = urlsplit(path)

        if (
            parsed.scheme
            or parsed.netloc
            or not parsed.path.startswith("/")
            or parsed.path.startswith("//")
            or "\\" in path
            or any(
                segment in {".", ".."}
                for segment in parsed.path.split("/")
            )
        ):
            raise GitHubAPIError(
                "Only relative GitHub API paths are allowed."
            )

        return f"{GITHUB_API_BASE_URL}{path}"

    @staticmethod
    def _validate_pagination_url(url: str) -> str:
        """Allow pagination links only from the official GitHub API host."""

        if not isinstance(url, str):
            raise GitHubAPIError("Invalid GitHub pagination URL.")

        parsed = urlsplit(url)

        if (
            parsed.scheme != "https"
            or parsed.hostname != "api.github.com"
            or parsed.port not in (None, 443)
            or parsed.username is not None
            or parsed.password is not None
        ):
            raise GitHubAPIError(
                "GitHub returned an invalid pagination destination."
            )

        return url

    @staticmethod
    def _retry_after(response) -> int | None:
        """Extract a valid Retry-After duration when available."""

        value = response.headers.get("Retry-After")

        if value is not None:
            try:
                return max(0, int(value))
            except (TypeError, ValueError):
                return None

        return None

    def _handle_response_error(self, response):
        """Translate GitHub HTTP errors into safe application exceptions."""

        status = response.status_code
        retry_after = self._retry_after(response)

        if status == 401:
            raise GitHubAuthenticationError(
                "GitHub rejected the access token. Reconnect your account.",
                status_code=status,
            )

        if status == 403:
            remaining = response.headers.get("X-RateLimit-Remaining")
            retry_after = retry_after

            if remaining == "0" or retry_after is not None:
                raise GitHubRateLimitError(
                    "GitHub API rate limit reached. Try again later.",
                    status_code=status,
                    retry_after=retry_after,
                )

            raise GitHubPermissionError(
                "The connected GitHub account does not have permission "
                "to perform this operation.",
                status_code=status,
            )

        if status == 429:
            raise GitHubRateLimitError(
                "GitHub API rate limit reached. Try again later.",
                status_code=status,
                retry_after=retry_after,
            )

        if status == 404:
            raise GitHubResourceNotFound(
                "The requested GitHub resource was not found "
                "or is not accessible.",
                status_code=status,
            )

        if status == 422:
            raise GitHubValidationError(
                "GitHub rejected the supplied request data.",
                status_code=status,
            )

        if status >= 500:
            raise GitHubAPIError(
                "GitHub is temporarily unavailable.",
                status_code=status,
            )

        if not response.ok:
            raise GitHubAPIError(
                "GitHub API request failed.",
                status_code=status,
            )

    def _send_request(
        self,
        method: str,
        url: str,
        *,
        params: dict | None = None,
        json: dict | list | None = None,
    ):
        """Send an authenticated request to an approved GitHub API URL."""

        try:
            response = self.session.request(
                method=method,
                url=url,
                params=params,
                json=json,
                timeout=REQUEST_TIMEOUT,
            )

        except requests.Timeout as exc:
            raise GitHubAPIError(
                "GitHub API request timed out."
            ) from exc

        except requests.RequestException as exc:
            raise GitHubAPIError(
                "Could not communicate with GitHub."
            ) from exc

        self._handle_response_error(response)

        if response.status_code == 204 or not response.content:
            return None

        try:
            return response.json()

        except ValueError as exc:
            raise GitHubAPIError(
                "GitHub returned an invalid JSON response.",
                status_code=response.status_code,
            ) from exc

    def request(
        self,
        method: str,
        path: str,
        *,
        params: dict | None = None,
        json: dict | list | None = None,
    ):
        """
        Perform an authenticated GitHub API request.

        The path must be a relative GitHub API path.
        """

        if not isinstance(method, str):
            raise GitHubAPIError("Invalid HTTP method.")

        method = method.upper()

        if method not in {"GET", "POST", "PATCH", "PUT", "DELETE"}:
            raise GitHubAPIError("Unsupported HTTP method.")

        if params is not None and not isinstance(params, dict):
            raise GitHubAPIError("Request parameters must be a dictionary.")

        if json is not None and not isinstance(json, (dict, list)):
            raise GitHubAPIError("Request JSON must be an object or list.")

        url = self._build_url(path)

        return self._send_request(
            method,
            url,
            params=params,
            json=json,
        )

    def get(self, path: str, *, params: dict | None = None):
        """Perform an authenticated GET request."""

        return self.request("GET", path, params=params)

    def post(self, path: str, *, json: dict | list | None = None):
        """Perform an authenticated POST request."""

        return self.request("POST", path, json=json)

    def patch(self, path: str, *, json: dict | list | None = None):
        """Perform an authenticated PATCH request."""

        return self.request("PATCH", path, json=json)

    def put(self, path: str, *, json: dict | list | None = None):
        """Perform an authenticated PUT request."""

        return self.request("PUT", path, json=json)

    def delete(self, path: str):
        """Perform an authenticated DELETE request."""

        return self.request("DELETE", path)

    def get_paginated(
        self,
        path: str,
        *,
        params: dict | None = None,
        max_pages: int = MAX_PAGINATION_PAGES,
    ) -> list:
        """
        Retrieve all pages of a GitHub API collection.

        Follows GitHub's Link response header and validates every
        pagination destination before sending another request.
        """

        if (
            not isinstance(max_pages, int)
            or isinstance(max_pages, bool)
            or not 1 <= max_pages <= MAX_PAGINATION_PAGES
        ):
            raise GitHubAPIError("Invalid pagination page limit.")

        next_url = self._build_url(path)
        next_params = params
        results = []

        for _ in range(max_pages):
            try:
                response = self.session.get(
                    next_url,
                    params=next_params,
                    timeout=REQUEST_TIMEOUT,
                )

            except requests.Timeout as exc:
                raise GitHubAPIError(
                    "GitHub pagination request timed out."
                ) from exc

            except requests.RequestException as exc:
                raise GitHubAPIError(
                    "Could not communicate with GitHub."
                ) from exc

            self._handle_response_error(response)

            try:
                page_data = response.json()
            except ValueError as exc:
                raise GitHubAPIError(
                    "GitHub returned an invalid pagination response.",
                    status_code=response.status_code,
                ) from exc

            if not isinstance(page_data, list):
                raise GitHubAPIError(
                    "GitHub returned an unexpected collection response.",
                    status_code=response.status_code,
                )

            results.extend(page_data)

            links = requests.utils.parse_header_links(
                response.headers.get("Link", "")
            )

            next_link = next(
                (
                    link.get("url")
                    for link in links
                    if link.get("rel") == "next"
                ),
                None,
            )

            if not next_link:
                return results

            next_url = self._validate_pagination_url(next_link)

            # The next Link URL already contains its pagination parameters.
            next_params = None

        raise GitHubAPIError(
            "GitHub pagination exceeded the configured page limit."
        )

    def close(self):
        """Close the underlying HTTP session."""

        self.session.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        self.close()
