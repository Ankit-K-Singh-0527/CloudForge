
from flask import Flask
from flask_cors import CORS

from app.config import config_by_name
from app.extensions import db, migrate, oauth
from app.routes import register_routes
import app.models


def create_app(config_name="development"):
    app = Flask(__name__)

    config_class = config_by_name.get(config_name)

    if config_class is None:
        raise ValueError(f"Invalid configuration: {config_name}")

    app.config.from_object(config_class)

     # Initialize the OAuth extension.
    oauth.init_app(app)

    # Register Google as an OpenID Connect provider.
    if app.config.get("GOOGLE_CLIENT_ID") and app.config.get(
        "GOOGLE_CLIENT_SECRET"
    ):
        oauth.register(
            name="google",
            client_id=app.config["GOOGLE_CLIENT_ID"],
            client_secret=app.config["GOOGLE_CLIENT_SECRET"],
            server_metadata_url=(
                "https://accounts.google.com/.well-known/openid-configuration"
            ),
            client_kwargs={
                "scope": "openid email profile",
            },
        )

    # Register GitHub as an OAuth provider for account linking.
    if (
        app.config.get("GITHUB_CLIENT_ID")
        and app.config.get("GITHUB_CLIENT_SECRET")
        and app.config.get("GITHUB_REDIRECT_URI")
    ):
        oauth.register(
            name="github",
            client_id=app.config["GITHUB_CLIENT_ID"],
            client_secret=app.config["GITHUB_CLIENT_SECRET"],
            access_token_url="https://github.com/login/oauth/access_token",
            authorize_url="https://github.com/login/oauth/authorize",
            api_base_url="https://api.github.com/",
            client_kwargs={
                "scope": "read:user user:email repo",
            },
        )

    # Prevent production from running without a secure secret key.
    if config_name == "production" and not app.config.get("SECRET_KEY"):
        raise RuntimeError(
            "SECRET_KEY must be set in the environment when running in production."
        )

    if not app.config.get("SQLALCHEMY_DATABASE_URI"):
        raise RuntimeError(
            "DATABASE_URL must be configured before initializing the database."
        )

    # Allow browser requests only from explicitly trusted frontend origins.
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": app.config["FRONTEND_ORIGINS"],
            }
        },
        supports_credentials=True,
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
        vary_header=True,
    )

    db.init_app(app)
    migrate.init_app(app, db)

    register_routes(app)

    return app
