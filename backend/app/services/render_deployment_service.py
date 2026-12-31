
import re
from uuid import UUID

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from app.extensions import db
from app.models import RenderDeployment
from app.services.github_repository_service import (
    get_repository,
    list_repository_branches,
)
from app.services.render_account_service import get_user_render_client


class RenderDeploymentError(Exception):
    """Base exception for deployment operations."""


class RenderDeploymentValidationError(RenderDeploymentError):
    """Deployment configuration is invalid."""


class RenderDeploymentPersistenceError(RenderDeploymentError):
    """Deployment information could not be saved."""


ALLOWED_SERVICE_TYPES = {
    "static_site",
    "web_service",
}

ALLOWED_RUNTIMES = {
    "node",
    "python",
    "ruby",
    "go",
    "elixir",
    "rust",
}

ALLOWED_REGIONS = {
    "frankfurt",
    "oregon",
    "ohio",
    "singapore",
    "virginia",
}

SERVICE_NAME_PATTERN = re.compile(
    r"^[a-z0-9]+(?:-[a-z0-9]+)*$"
)

ENV_KEY_PATTERN = re.compile(
    r"^[A-Za-z_][A-Za-z0-9_]*$"
)


def _validate_required_string(
    value,
    field_name: str,
    max_length: int,
) -> str:
    if (
        not isinstance(value, str)
        or not value.strip()
        or len(value.strip()) > max_length
    ):
        raise RenderDeploymentValidationError(
            f"A valid {field_name} is required."
        )

    return value.strip()


def _validate_relative_directory(
    value,
    field_name: str,
    *,
    optional: bool = False,
) -> str | None:
    if value is None or value == "":
        if optional:
            return None

        raise RenderDeploymentValidationError(
            f"A valid {field_name} is required."
        )

    if (
        not isinstance(value, str)
        or len(value) > 512
        or not value.strip()
        or value.startswith("/")
        or value.endswith("/")
        or "\\" in value
        or "\x00" in value
    ):
        raise RenderDeploymentValidationError(
            f"{field_name} must be a relative directory path."
        )

    parts = value.split("/")

    if any(part in {"", ".", ".."} for part in parts):
        raise RenderDeploymentValidationError(
            f"{field_name} contains an invalid path component."
        )

    return value


def _validate_service_name(value) -> str:
    name = _validate_required_string(
        value,
        "service name",
        63,
    )

    if (
        len(name) < 3
        or not SERVICE_NAME_PATTERN.fullmatch(name)
    ):
        raise RenderDeploymentValidationError(
            "Service name must contain 3–63 lowercase letters, "
            "numbers, and single hyphens."
        )

    return name


def _validate_environment_variables(value) -> list[dict]:
    if value is None:
        return []

    if not isinstance(value, dict):
        raise RenderDeploymentValidationError(
            "Environment variables must be supplied as an object."
        )

    if len(value) > 50:
        raise RenderDeploymentValidationError(
            "A maximum of 50 environment variables is allowed."
        )

    result = []

    for key, env_value in value.items():
        if (
            not isinstance(key, str)
            or not ENV_KEY_PATTERN.fullmatch(key)
            or len(key) > 128
        ):
            raise RenderDeploymentValidationError(
                "An environment variable has an invalid key."
            )

        if (
            not isinstance(env_value, str)
            or len(env_value) > 4096
        ):
            raise RenderDeploymentValidationError(
                f"Environment variable '{key}' has an invalid value."
            )

        result.append({
            "key": key,
            "value": env_value,
        })

    return result


def _validate_repository_and_branch(
    user,
    repository_full_name: str,
    branch_name: str,
) -> dict:
    repository_full_name = _validate_required_string(
        repository_full_name,
        "GitHub repository",
        512,
    )

    branch_name = _validate_required_string(
        branch_name,
        "Git branch",
        240,
    )

    parts = repository_full_name.split("/")

    if len(parts) != 2:
        raise RenderDeploymentValidationError(
            "Repository must use the owner/repository format."
        )

    owner, repository_name = parts

    # Verify that the connected GitHub account can access this repository.
    repository = get_repository(
        user,
        owner,
        repository_name,
    )

    if (
        repository.get("archived")
        or repository.get("disabled")
    ):
        raise RenderDeploymentValidationError(
            "Archived or disabled repositories cannot be deployed."
        )

    canonical_name = repository.get("full_name")

    if not isinstance(canonical_name, str):
        raise RenderDeploymentValidationError(
            "GitHub returned an invalid repository."
        )

    # Verify that the selected branch actually exists.
    page = 1
    branch_found = False

    while page <= 100:
        result = list_repository_branches(
            user,
            owner,
            repository_name,
            page=page,
            per_page=100,
        )

        branches = result.get("branches", [])

        if any(
            branch.get("name") == branch_name
            for branch in branches
        ):
            branch_found = True
            break

        if len(branches) < 100:
            break

        page += 1

    if not branch_found:
        raise RenderDeploymentValidationError(
            "The selected branch does not exist or is inaccessible."
        )

    repository_url = repository.get("html_url")

    if not isinstance(repository_url, str):
        raise RenderDeploymentValidationError(
            "GitHub did not provide a valid repository URL."
        )

    return {
        "full_name": canonical_name,
        "url": repository_url,
        "branch": branch_name,
    }


def _build_render_payload(
    *,
    owner_id: str,
    service_type: str,
    service_name: str,
    repository_url: str,
    branch_name: str,
    root_directory: str | None,
    config: dict,
) -> dict:
    payload = {
        "type": service_type,
        "name": service_name,
        "ownerId": owner_id,
        "repo": repository_url,
        "branch": branch_name,
        "autoDeployTrigger": "commit",
    }

    if root_directory:
        payload["rootDir"] = root_directory

    env_vars = _validate_environment_variables(
        config.get("env_vars")
    )

    if env_vars:
        payload["envVars"] = env_vars

    if service_type == "static_site":
        build_command = _validate_required_string(
            config.get("build_command"),
            "build command",
            1000,
        )

        publish_path = _validate_relative_directory(
            config.get("publish_path"),
            "publish path",
        )

        payload["serviceDetails"] = {
            "buildCommand": build_command,
            "publishPath": publish_path,
        }

    elif service_type == "web_service":
        runtime = config.get("runtime")

        if (
            not isinstance(runtime, str)
            or runtime not in ALLOWED_RUNTIMES
        ):
            raise RenderDeploymentValidationError(
                "The selected runtime is not supported."
            )

        build_command = _validate_required_string(
            config.get("build_command"),
            "build command",
            1000,
        )

        start_command = _validate_required_string(
            config.get("start_command"),
            "start command",
            1000,
        )

        region = config.get("region", "singapore")

        if (
            not isinstance(region, str)
            or region not in ALLOWED_REGIONS
        ):
            raise RenderDeploymentValidationError(
                "The selected Render region is not supported."
            )

        payload["serviceDetails"] = {
            "runtime": runtime,
            "region": region,
            "plan": "free",
            "envSpecificDetails": {
                "buildCommand": build_command,
                "startCommand": start_command,
            },
        }

    else:
        raise RenderDeploymentValidationError(
            "Only Static Sites and Web Services are supported."
        )

    return payload


def _extract_render_service(response: dict) -> dict:
    if not isinstance(response, dict):
        raise RenderDeploymentError(
            "Render returned an invalid service response."
        )

    service = response.get("service", response)

    if (
        not isinstance(service, dict)
        or not isinstance(service.get("id"), str)
    ):
        raise RenderDeploymentError(
            "Render did not return a valid service ID."
        )

    return service


def create_render_deployment(
    user,
    config: dict,
) -> RenderDeployment:
    """
    Create a Render Static Site or Web Service.

    The workspace ID and API credentials are obtained from the
    authenticated user's saved Render connection.
    """

    if not isinstance(config, dict):
        raise RenderDeploymentValidationError(
            "A valid deployment configuration is required."
        )

    service_type = config.get("service_type")

    if (
        not isinstance(service_type, str)
        or service_type not in ALLOWED_SERVICE_TYPES
    ):
        raise RenderDeploymentValidationError(
            "Only Static Sites and Web Services are supported."
        )

    service_name = _validate_service_name(
        config.get("service_name")
    )

    root_directory = _validate_relative_directory(
        config.get("root_directory"),
        "root directory",
        optional=True,
    )

    repository = _validate_repository_and_branch(
        user,
        config.get("repository_full_name"),
        config.get("branch"),
    )

    # Retrieve the saved Render connection.
    client, connection = get_user_render_client(user)

    try:
        payload = _build_render_payload(
            owner_id=connection.owner_id,
            service_type=service_type,
            service_name=service_name,
            repository_url=repository["url"],
            branch_name=repository["branch"],
            root_directory=root_directory,
            config=config,
        )

        # Create the actual service through Render.
        response = client.create_service(payload)

        service = _extract_render_service(response)

        service_details = service.get("serviceDetails")

        if not isinstance(service_details, dict):
            service_details = {}

        deployment = RenderDeployment(
            user_id=user.id,
            render_service_id=service["id"],
            service_type=service_type,
            service_name=service_name,
            repository_full_name=repository["full_name"],
            branch_name=repository["branch"],
            root_directory=root_directory,
            service_url=service_details.get("url"),
            dashboard_url=service.get("dashboardUrl"),
            latest_deploy_status="created",
        )

        try:
            db.session.add(deployment)
            db.session.commit()

        except IntegrityError as exc:
            db.session.rollback()

            raise RenderDeploymentPersistenceError(
                "Render created the service, but its CloudForge "
                "deployment record conflicts with an existing record. "
                f"Render service ID: {service['id']}"
            ) from exc

        except SQLAlchemyError as exc:
            db.session.rollback()

            raise RenderDeploymentPersistenceError(
                "Render created the service, but CloudForge could "
                "not save its deployment record. "
                f"Render service ID: {service['id']}"
            ) from exc

        return deployment

    finally:
        client.close()


def get_user_render_deployments(user) -> list[RenderDeployment]:
    """Return only deployments owned by the authenticated user."""

    try:
        return db.session.scalars(
            select(RenderDeployment)
            .where(RenderDeployment.user_id == user.id)
            .order_by(RenderDeployment.created_at.desc())
        ).all()

    except SQLAlchemyError as exc:
        db.session.rollback()

        raise RenderDeploymentPersistenceError(
            "Render deployments could not be retrieved."
        ) from exc


def get_user_render_deployment(
    user,
    deployment_id: UUID,
) -> RenderDeployment | None:
    """Retrieve one deployment while enforcing user ownership."""

    try:
        return db.session.scalar(
            select(RenderDeployment).where(
                RenderDeployment.id == deployment_id,
                RenderDeployment.user_id == user.id,
            )
        )

    except SQLAlchemyError as exc:
        db.session.rollback()

        raise RenderDeploymentPersistenceError(
            "The Render deployment could not be retrieved."
        ) from exc


def _parse_render_timestamp(value) -> datetime | None:
    """Convert a Render ISO timestamp into a Python datetime."""

    if not isinstance(value, str) or not value.strip():
        return None

    try:
        return datetime.fromisoformat(
            value.replace("Z", "+00:00")
        )

    except ValueError:
        return None


def _extract_latest_render_deploy(deployments) -> dict | None:
    """Extract the newest deployment from Render's paginated response."""

    if not isinstance(deployments, list) or not deployments:
        return None

    first_item = deployments[0]

    if not isinstance(first_item, dict):
        raise RenderDeploymentError(
            "Render returned an invalid deployment response."
        )

    deploy = first_item.get("deploy", first_item)

    if (
        not isinstance(deploy, dict)
        or not isinstance(deploy.get("id"), str)
    ):
        raise RenderDeploymentError(
            "Render returned an invalid deployment record."
        )

    return deploy


def refresh_render_deployment(
    user,
    deployment_id: UUID,
) -> RenderDeployment | None:
    """
    Refresh a deployment's service information and latest deploy status.

    The deployment is always retrieved using the authenticated user's ID.
    """

    deployment = get_user_render_deployment(
        user,
        deployment_id,
    )

    if deployment is None:
        return None

    client, _ = get_user_render_client(user)

    try:
        service_response = client.get_service(
            deployment.render_service_id
        )

        if not isinstance(service_response, dict):
            raise RenderDeploymentError(
                "Render returned an invalid service response."
            )

        service = service_response.get(
            "service",
            service_response,
        )

        if (
            not isinstance(service, dict)
            or service.get("id") != deployment.render_service_id
        ):
            raise RenderDeploymentError(
                "Render returned an unexpected service."
            )

        service_details = service.get("serviceDetails")

        if isinstance(service_details, dict):
            service_url = service_details.get("url")

            if isinstance(service_url, str):
                deployment.service_url = service_url

        dashboard_url = service.get("dashboardUrl")

        if isinstance(dashboard_url, str):
            deployment.dashboard_url = dashboard_url

        deploy_responses = client.list_deploys(
            deployment.render_service_id,
            limit=1,
        )

        latest_deploy = _extract_latest_render_deploy(
            deploy_responses
        )

        if latest_deploy is not None:
            deployment.latest_deploy_id = latest_deploy["id"]

            deploy_status = latest_deploy.get("status")

            if isinstance(deploy_status, str):
                deployment.latest_deploy_status = deploy_status

            # Only update the last-deployed timestamp when Render
            # reports that the deployment has finished.
            finished_at = _parse_render_timestamp(
                latest_deploy.get("finishedAt")
            )

            if finished_at is not None:
                deployment.last_deployed_at = finished_at

        try:
            db.session.commit()

        except SQLAlchemyError as exc:
            db.session.rollback()

            raise RenderDeploymentPersistenceError(
                "Updated Render deployment information "
                "could not be saved."
            ) from exc

        return deployment

    finally:
        client.close()


def trigger_render_redeployment(
    user,
    deployment_id: UUID,
    *,
    clear_cache: bool = False,
) -> RenderDeployment | None:
    """
    Trigger a new Render deployment for a CloudForge-owned service.

    The browser supplies only the CloudForge deployment ID.
    The Render service ID is retrieved from the database.
    """

    if not isinstance(clear_cache, bool):
        raise RenderDeploymentValidationError(
            "clear_cache must be a boolean."
        )

    deployment = get_user_render_deployment(
        user,
        deployment_id,
    )

    if deployment is None:
        return None

    client, _ = get_user_render_client(user)

    try:
        response = client.trigger_deploy(
            deployment.render_service_id,
            clear_cache=clear_cache,
        )

        if not isinstance(response, dict):
            raise RenderDeploymentError(
                "Render returned an invalid redeployment response."
            )

        deploy = response.get("deploy", response)

        if (
            not isinstance(deploy, dict)
            or not isinstance(deploy.get("id"), str)
        ):
            raise RenderDeploymentError(
                "Render did not return a valid deployment ID."
            )

        deployment.latest_deploy_id = deploy["id"]

        deploy_status = deploy.get("status")

        if isinstance(deploy_status, str):
            deployment.latest_deploy_status = deploy_status

        try:
            db.session.commit()

        except SQLAlchemyError as exc:
            db.session.rollback()

            raise RenderDeploymentPersistenceError(
                "Render accepted the redeployment, but CloudForge "
                "could not save its deployment information. "
                f"Render deploy ID: {deploy['id']}"
            ) from exc

        return deployment

    finally:
        client.close()
