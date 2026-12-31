
from app.routes.auth import auth_bp
from app.routes.github import github_bp
from app.routes.github_repositories import github_repositories_bp
from app.routes.health import health_bp
from app.routes.docker_executions import docker_executions_bp
from app.routes.render import render_bp


def register_routes(app):
    app.register_blueprint(health_bp, url_prefix="/api/v1")
    app.register_blueprint(auth_bp, url_prefix="/api/v1")
    app.register_blueprint(github_bp, url_prefix="/api/v1")
    app.register_blueprint(
        github_repositories_bp,
        url_prefix="/api/v1",
    )
    app.register_blueprint(
        docker_executions_bp,
        url_prefix="/api/v1",
    )
    app.register_blueprint(
    render_bp,
    url_prefix="/api/v1",
    )
