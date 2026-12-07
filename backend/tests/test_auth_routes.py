
from unittest.mock import patch

FORGOT_PASSWORD_URL = "/api/v1/auth/forgot-password"
RESET_PASSWORD_URL = "/api/v1/auth/reset-password"
REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
LOGOUT_URL = "/api/v1/auth/logout"
ME_URL = "/api/v1/auth/me"
CSRF_URL = "/api/v1/auth/csrf"

TRUSTED_ORIGIN = "http://localhost:5173"

REGISTRATION_DATA = {
    "full_name": "CloudForge Test User",
    "email": "cloudforge.routes@example.com",
    "password": "CloudForge-Secure-Password-2026",
}


def register_user(client):
    return client.post(
        REGISTER_URL,
        json=REGISTRATION_DATA,
        headers={"Origin": TRUSTED_ORIGIN},
    )


def test_registration_creates_session_and_sets_cookie(client):
    response = register_user(client)

    assert response.status_code == 201

    data = response.get_json()

    assert data["user"]["email"] == REGISTRATION_DATA["email"]
    assert data["user"]["full_name"] == REGISTRATION_DATA["full_name"]
    assert data["csrf_token"]

    cookie_header = response.headers["Set-Cookie"]

    assert "cloudforge_session=" in cookie_header
    assert "HttpOnly" in cookie_header
    assert "SameSite=Lax" in cookie_header


def test_registration_rejects_untrusted_origin(client):
    response = client.post(
        REGISTER_URL,
        json=REGISTRATION_DATA,
        headers={"Origin": "https://untrusted.example"},
    )

    assert response.status_code == 403


def test_registration_rejects_invalid_json(client):
    response = client.post(
        REGISTER_URL,
        data="invalid-json",
        content_type="application/json",
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 400


def test_current_user_returns_authenticated_profile(client):
    register_user(client)

    response = client.get(ME_URL)

    assert response.status_code == 200

    data = response.get_json()

    assert data["user"]["email"] == REGISTRATION_DATA["email"]
    assert data["user"]["full_name"] == REGISTRATION_DATA["full_name"]


def test_current_user_rejects_missing_session(client):
    response = client.get(ME_URL)

    assert response.status_code == 401


def test_csrf_endpoint_returns_session_token(client):
    register_response = register_user(client)

    original_token = register_response.get_json()["csrf_token"]

    response = client.get(CSRF_URL)

    assert response.status_code == 200
    assert response.get_json()["csrf_token"] == original_token


def test_login_creates_session_for_valid_credentials(client):
    register_user(client)

    client.delete_cookie("cloudforge_session")

    response = client.post(
        LOGIN_URL,
        json={
            "email": REGISTRATION_DATA["email"],
            "password": REGISTRATION_DATA["password"],
        },
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 200

    data = response.get_json()

    assert data["user"]["email"] == REGISTRATION_DATA["email"]
    assert data["csrf_token"]
    assert "cloudforge_session=" in response.headers["Set-Cookie"]


def test_login_rejects_incorrect_credentials(client):
    register_user(client)

    client.delete_cookie("cloudforge_session")

    response = client.post(
        LOGIN_URL,
        json={
            "email": REGISTRATION_DATA["email"],
            "password": "Incorrect-Password-2026",
        },
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 401
    assert response.get_json()["error"] == "Invalid email or password."


def test_logout_requires_csrf_token(client):
    register_user(client)

    response = client.post(
        LOGOUT_URL,
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 403

    # The session must remain valid after a rejected logout.
    profile_response = client.get(ME_URL)
    assert profile_response.status_code == 200


def test_logout_revokes_session_and_clears_cookie(client):
    register_response = register_user(client)

    csrf_token = register_response.get_json()["csrf_token"]

    response = client.post(
        LOGOUT_URL,
        headers={
            "Origin": TRUSTED_ORIGIN,
            "X-CSRF-Token": csrf_token,
        },
    )

    assert response.status_code == 200
    assert response.get_json()["message"] == "Logout successful."

    cookie_header = response.headers["Set-Cookie"]

    assert "cloudforge_session=" in cookie_header
    assert "Max-Age=0" in cookie_header

    profile_response = client.get(ME_URL)

    assert profile_response.status_code == 401


def test_logout_rejects_untrusted_origin(client):
    register_response = register_user(client)

    csrf_token = register_response.get_json()["csrf_token"]

    response = client.post(
        LOGOUT_URL,
        headers={
            "Origin": "https://untrusted.example",
            "X-CSRF-Token": csrf_token,
        },
    )

    assert response.status_code == 403


def test_forgot_password_returns_generic_response_for_existing_account(client):
    register_user(client)

    with patch("app.routes.auth.request_password_reset") as mock_reset:
        response = client.post(
            FORGOT_PASSWORD_URL,
            json={"email": REGISTRATION_DATA["email"]},
            headers={"Origin": TRUSTED_ORIGIN},
        )

    assert response.status_code == 200
    assert response.get_json()["message"] == (
        "If an account exists for that email, "
        "password reset instructions will be sent."
    )
    mock_reset.assert_called_once_with(REGISTRATION_DATA["email"])


def test_forgot_password_returns_generic_response_for_unknown_account(client):
    with patch("app.routes.auth.request_password_reset") as mock_reset:
        response = client.post(
            FORGOT_PASSWORD_URL,
            json={"email": "unknown@example.com"},
            headers={"Origin": TRUSTED_ORIGIN},
        )

    assert response.status_code == 200
    assert response.get_json()["message"] == (
        "If an account exists for that email, "
        "password reset instructions will be sent."
    )
    mock_reset.assert_called_once_with("unknown@example.com")


def test_forgot_password_handles_email_delivery_failure(client):
    with patch(
        "app.routes.auth.request_password_reset",
        side_effect=RuntimeError("Email delivery failed."),
    ):
        response = client.post(
            FORGOT_PASSWORD_URL,
            json={"email": REGISTRATION_DATA["email"]},
            headers={"Origin": TRUSTED_ORIGIN},
        )

    assert response.status_code == 200
    assert response.get_json()["message"] == (
        "If an account exists for that email, "
        "password reset instructions will be sent."
    )


def test_forgot_password_rejects_untrusted_origin(client):
    response = client.post(
        FORGOT_PASSWORD_URL,
        json={"email": REGISTRATION_DATA["email"]},
        headers={"Origin": "https://untrusted.example"},
    )

    assert response.status_code == 403


def test_forgot_password_rejects_invalid_json(client):
    response = client.post(
        FORGOT_PASSWORD_URL,
        data="invalid-json",
        content_type="application/json",
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 400


def test_reset_password_accepts_valid_token(client):
        with patch(
            "app.routes.auth.reset_password",
            return_value=True,
        ) as mock_reset:
            response = client.post(
                RESET_PASSWORD_URL,
                json={
                "token": "valid-reset-token",
                "new_password": "New-Secure-Password-2026",
                },
                headers={"Origin": TRUSTED_ORIGIN},
            )

        assert response.status_code == 200
        assert response.get_json()["message"] == (
            "Your password has been reset successfully."
        )

        mock_reset.assert_called_once_with(
            raw_token="valid-reset-token",
            new_password="New-Secure-Password-2026",
        )


def test_reset_password_rejects_invalid_or_expired_token(client):
    with patch(
        "app.routes.auth.reset_password",
        return_value=False,
    ):
        response = client.post(
            RESET_PASSWORD_URL,
            json={
                "token": "invalid-reset-token",
                "new_password": "New-Secure-Password-2026",
            },
            headers={"Origin": TRUSTED_ORIGIN},
        )

    assert response.status_code == 400
    assert response.get_json()["error"] == (
        "Password reset link is invalid or expired."
    )


def test_reset_password_rejects_short_password(client):
    with patch(
        "app.routes.auth.reset_password",
        side_effect=ValueError("Password is too short."),
    ):
        response = client.post(
            RESET_PASSWORD_URL,
            json={
                "token": "valid-reset-token",
                "new_password": "short",
            },
            headers={"Origin": TRUSTED_ORIGIN},
        )

    assert response.status_code == 400
    assert response.get_json()["error"] == (
        "Password must contain between 12 and 128 characters."
    )


def test_reset_password_rejects_missing_token(client):
    response = client.post(
        RESET_PASSWORD_URL,
        json={"new_password": "New-Secure-Password-2026"},
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 400


def test_reset_password_rejects_invalid_json(client):
    response = client.post(
        RESET_PASSWORD_URL,
        data="invalid-json",
        content_type="application/json",
        headers={"Origin": TRUSTED_ORIGIN},
    )

    assert response.status_code == 400


def test_reset_password_rejects_untrusted_origin(client):
    response = client.post(
        RESET_PASSWORD_URL,
        json={
            "token": "valid-reset-token",
            "new_password": "New-Secure-Password-2026",
        },
        headers={"Origin": "https://untrusted.example"},
    )

    assert response.status_code == 403