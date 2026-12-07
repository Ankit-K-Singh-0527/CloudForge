
import pytest
import requests

from app.services.email_service import (
    EmailDeliveryError,
    send_email,
)


@pytest.fixture
def email_config(app):
    app.config.update(
        RESEND_API_KEY="re_test_api_key",
        MAIL_FROM="CloudForge <onboarding@resend.dev>",
        FRONTEND_URL="http://localhost:5173",
    )

    return app


def test_send_email_success(email_config, monkeypatch):
    with email_config.app_context():

        class MockResponse:
            ok = True
            status_code = 200

            def json(self):
                return {"id": "test-email-id"}

        def mock_post(url, **kwargs):
            assert url == "https://api.resend.com/emails"

            assert kwargs["headers"]["Authorization"] == (
                "Bearer re_test_api_key"
            )

            assert kwargs["json"]["from"] == (
                "CloudForge <onboarding@resend.dev>"
            )

            assert kwargs["json"]["to"] == [
                "recipient@example.com"
            ]

            assert kwargs["json"]["subject"] == "Test email"

            assert kwargs["json"]["html"] == "<p>Hello</p>"

            assert kwargs["json"]["text"] == "Hello"

            assert kwargs["timeout"] == 10

            return MockResponse()

        monkeypatch.setattr(
            "app.services.email_service.requests.post",
            mock_post,
        )

        result = send_email(
            to="recipient@example.com",
            subject="Test email",
            html="<p>Hello</p>",
            text="Hello",
        )

        assert result == "test-email-id"


@pytest.mark.parametrize(
    "email_data",
    [
        {"to": "", "subject": "Test", "html": "<p>Hello</p>"},
        {"to": "user@example.com", "subject": "", "html": "<p>Hello</p>"},
        {"to": "user@example.com", "subject": "Test", "html": ""},
        {"to": "user@example.com", "subject": "Test", "html": "<p>Hello</p>", "text": 123},
    ],
)
def test_send_email_rejects_invalid_input(email_config, email_data):
    with email_config.app_context():
        with pytest.raises(ValueError):
            send_email(**email_data)


def test_send_email_rejects_incomplete_configuration(app):
    with app.app_context():
        app.config.update(
            RESEND_API_KEY=None,
            MAIL_FROM="CloudForge <onboarding@resend.dev>",
            FRONTEND_URL="http://localhost:5173",
        )

        with pytest.raises(Exception, match="Email configuration is incomplete"):
            send_email(
                to="recipient@example.com",
                subject="Test",
                html="<p>Hello</p>",
            )


def test_send_email_handles_provider_rejection(
    email_config,
    monkeypatch,
):
    with email_config.app_context():

        class MockResponse:
            ok = False
            status_code = 422

        monkeypatch.setattr(
            "app.services.email_service.requests.post",
            lambda *args, **kwargs: MockResponse(),
        )

        with pytest.raises(
            EmailDeliveryError,
            match="HTTP 422",
        ):
            send_email(
                to="recipient@example.com",
                subject="Test",
                html="<p>Hello</p>",
            )


def test_send_email_handles_timeout(email_config, monkeypatch):
    with email_config.app_context():

        def mock_post(*args, **kwargs):
            raise requests.Timeout("Request timed out")

        monkeypatch.setattr(
            "app.services.email_service.requests.post",
            mock_post,
        )

        with pytest.raises(
            EmailDeliveryError,
            match="timed out",
        ):
            send_email(
                to="recipient@example.com",
                subject="Test",
                html="<p>Hello</p>",
            )


def test_send_email_handles_network_failure(
    email_config,
    monkeypatch,
):
    with email_config.app_context():

        def mock_post(*args, **kwargs):
            raise requests.ConnectionError("Connection failed")

        monkeypatch.setattr(
            "app.services.email_service.requests.post",
            mock_post,
        )

        with pytest.raises(
            EmailDeliveryError,
            match="Could not communicate",
        ):
            send_email(
                to="recipient@example.com",
                subject="Test",
                html="<p>Hello</p>",
            )


def test_send_email_handles_invalid_provider_response(
    email_config,
    monkeypatch,
):
    with email_config.app_context():

        class MockResponse:
            ok = True
            status_code = 200

            def json(self):
                return {"unexpected": "response"}

        monkeypatch.setattr(
            "app.services.email_service.requests.post",
            lambda *args, **kwargs: MockResponse(),
        )

        with pytest.raises(
            EmailDeliveryError,
            match="did not return an email ID",
        ):
            send_email(
                to="recipient@example.com",
                subject="Test",
                html="<p>Hello</p>",
            )
