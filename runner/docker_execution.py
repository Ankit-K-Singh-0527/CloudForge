import base64
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


EXECUTION_ID = os.environ["EXECUTION_ID"]
API_BASE_URL = os.environ.get("CLOUDFORGE_API_URL", "").rstrip("/")

WORKSPACE = Path(os.environ["RUNNER_TEMP"]) / "cloudforge-execution"
PROJECT_DIR = WORKSPACE / "project"
OUTPUT_DIR = WORKSPACE / "output"

OIDC_AUDIENCE = "https://cloudforge-runner"
MAX_OUTPUT_SIZE = 5 * 1024 * 1024
MAX_OUTPUT_FILES = 100

CONTAINER_NAME = f"cloudforge-{EXECUTION_ID.replace('-', '')[:12]}"


class RunnerError(Exception):
    pass


def api_request(method, path, token, payload=None):
    url = f"{API_BASE_URL}{path}"

    data = None

    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
    }

    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    request = urllib.request.Request(
        url,
        data=data,
        headers=headers,
        method=method,
    )

    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            response_data = response.read()

            if not response_data:
                return {}

            return json.loads(response_data.decode("utf-8"))

    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RunnerError(
            f"CloudForge API returned HTTP {exc.code}: {body}"
        ) from exc

    except urllib.error.URLError as exc:
        raise RunnerError(
            f"Unable to communicate with CloudForge API: {exc.reason}"
        ) from exc


def get_oidc_token():
    request_url = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_URL")
    request_token = os.environ.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN")

    if not request_url or not request_token:
        raise RunnerError("GitHub Actions OIDC is unavailable.")

    separator = "&" if "?" in request_url else "?"

    url = (
        request_url
        + separator
        + urllib.parse.urlencode({"audience": OIDC_AUDIENCE})
    )

    request = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {request_token}",
            "Accept": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            result = json.loads(response.read().decode("utf-8"))

    except Exception as exc:
        raise RunnerError("Unable to obtain GitHub OIDC token.") from exc

    token = result.get("value")

    if not token:
        raise RunnerError("GitHub did not return an OIDC token.")

    return token


def update_stage(token, stage):
    api_request(
        "PATCH",
        f"/internal/docker/executions/{EXECUTION_ID}/stage",
        token,
        {"stage": stage},
    )


def retrieve_execution(token):
    response = api_request(
        "GET",
        f"/internal/docker/executions/{EXECUTION_ID}",
        token,
    )

    execution = response.get("execution")

    if not isinstance(execution, dict):
        raise RunnerError("CloudForge returned an invalid execution.")

    return execution


def validate_relative_path(path):
    if not isinstance(path, str) or not path:
        raise RunnerError("Repository contains an invalid file path.")

    relative = Path(path)

    if relative.is_absolute() or ".." in relative.parts:
        raise RunnerError("Repository contains an unsafe file path.")

    if "\\" in path or "\x00" in path:
        raise RunnerError("Repository contains an invalid file path.")

    return relative


def restore_repository(snapshot):
    files = snapshot.get("files")

    if not isinstance(files, list) or not files:
        raise RunnerError("Repository snapshot contains no files.")

    if len(files) > 100:
        raise RunnerError("Repository contains too many files.")

    PROJECT_DIR.mkdir(parents=True, exist_ok=True)

    for item in files:
        relative_path = validate_relative_path(item.get("path"))

        # Do not recreate Git symlinks inside the runner workspace.
        if item.get("mode") == "120000":
            raise RunnerError(
                f"Symbolic links are not supported: {relative_path}"
            )

        content = item.get("content")

        if not isinstance(content, str):
            raise RunnerError("Repository file content is invalid.")

        if item.get("encoding") != "base64":
            raise RunnerError("Unsupported repository file encoding.")

        try:
            normalized_content = "".join(content.split())
            decoded = base64.b64decode(normalized_content, validate=True)
        except Exception as exc:
            raise RunnerError(
                f"Unable to decode repository file: {relative_path}"
            ) from exc

        destination = PROJECT_DIR / relative_path

        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(decoded)


def generate_dockerfile(config):
    runtime = config["runtime"]
    version = config["version"]

    install_command = config["install_command"]
    build_command = config["build_command"]
    start_command = config["start_command"]
    port = config["port"]

    if runtime == "node":
        base_image = f"node:{version}-bookworm-slim"

    elif runtime == "python":
        base_image = f"python:{version}-slim"

    else:
        raise RunnerError("Unsupported runtime.")

    commands = [
        f"FROM {base_image}",
        "",
        "WORKDIR /app",
        "",
        "COPY . .",
        "",
        "RUN mkdir -p /cloudforge-output",
        "ENV CLOUDFORGE_OUTPUT_DIR=/cloudforge-output",
        "",
        f"RUN {install_command}",
    ]

    if build_command:
        commands.append(f"RUN {build_command}")

    commands.extend([
        "",
        f"EXPOSE {port}",
        "",
        f'CMD ["/bin/sh", "-lc", {json.dumps(start_command)}]',
        "",
    ])

    return "\n".join(commands)


def run_command(command, timeout=600, **kwargs):
    print(f"Running: {command[0]}")

    try:
        return subprocess.run(
            command,
            check=True,
            timeout=timeout,
            **kwargs,
        )

    except subprocess.CalledProcessError as exc:
        raise RunnerError(
            f"Command failed with exit code {exc.returncode}."
        ) from exc

    except subprocess.TimeoutExpired as exc:
        raise RunnerError("Docker operation timed out.") from exc


def build_image():
    run_command(
        [
            "docker",
            "build",
            "--pull",
            "-t",
            "cloudforge-execution:latest",
            str(PROJECT_DIR),
        ],
        timeout=600,
    )


def execute_container():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    run_command([
        "docker",
        "create",
        "--name",
        CONTAINER_NAME,
        "--network",
        "none",
        "--memory",
        "1g",
        "--cpus",
        "2",
        "--pids-limit",
        "256",
        "--volume",
        f"{OUTPUT_DIR}:/cloudforge-output",
        "cloudforge-execution:latest",
    ])

    run_command(["docker", "start", CONTAINER_NAME])

    # Give the application time to start and produce output.
    time.sleep(10)

    inspection = subprocess.run(
        ["docker", "inspect", CONTAINER_NAME],
        capture_output=True,
        text=True,
        check=True,
    )

    container_data = json.loads(inspection.stdout)[0]
    running = container_data["State"]["Running"]
    exit_code = container_data["State"]["ExitCode"]

    if running:
        subprocess.run(
            ["docker", "stop", "--time", "5", CONTAINER_NAME],
            capture_output=True,
            text=True,
            check=False,
        )

    elif exit_code != 0:
        logs = subprocess.run(
            ["docker", "logs", CONTAINER_NAME],
            capture_output=True,
            text=True,
            check=False,
        )

        raise RunnerError(
            "Container exited with a non-zero status.\n"
            + logs.stdout[-4000:]
            + logs.stderr[-4000:]
        )

    logs = subprocess.run(
        ["docker", "logs", CONTAINER_NAME],
        capture_output=True,
        text=True,
        check=False,
    )

    log_content = (
        logs.stdout + "\n" + logs.stderr
    ).encode("utf-8", errors="replace")

    (OUTPUT_DIR / "execution.log").write_bytes(log_content)


def collect_artifacts():
    artifacts = []
    total_size = 0

    for path in OUTPUT_DIR.rglob("*"):
        if path.is_symlink():
            raise RunnerError("Output contains an unsupported symbolic link.")

        if not path.is_file():
            continue

        relative_path = path.relative_to(OUTPUT_DIR).as_posix()

        if not relative_path or ".." in Path(relative_path).parts:
            raise RunnerError("Output contains an unsafe file path.")

        content = path.read_bytes()
        total_size += len(content)

        if total_size > MAX_OUTPUT_SIZE:
            raise RunnerError("Docker output exceeds the 5 MB limit.")

        if len(artifacts) >= MAX_OUTPUT_FILES:
            raise RunnerError("Docker output contains too many files.")

        artifacts.append({
            "path": f"docker-output/{relative_path}",
            "content": base64.b64encode(content).decode("ascii"),
            "encoding": "base64",
        })

    return artifacts


def complete_execution(token, payload):
    return api_request(
        "POST",
        f"/internal/docker/executions/{EXECUTION_ID}/complete",
        token,
        payload,
    )


def main():
    if not API_BASE_URL:
        raise RunnerError(
            "CLOUDFORGE_API_URL is not configured in GitHub Actions."
        )

    token = get_oidc_token()

    try:
        update_stage(token, "repository_retrieval")
        execution = retrieve_execution(token)

        config = execution.get("build_config")
        snapshot = execution.get("repository_snapshot")

        if not isinstance(config, dict):
            raise RunnerError("Build configuration is invalid.")

        if not isinstance(snapshot, dict):
            raise RunnerError("Repository snapshot is invalid.")

        restore_repository(snapshot)

        update_stage(token, "dockerfile_generation")

        dockerfile = generate_dockerfile(config)
        (PROJECT_DIR / "Dockerfile").write_text(
            dockerfile,
            encoding="utf-8",
        )

        update_stage(token, "image_build")
        build_image()

        update_stage(token, "container_execution")
        execute_container()

        update_stage(token, "output_collection")
        artifacts = collect_artifacts()

        update_stage(token, "github_publication")

        complete_execution(token, {
            "success": True,
            "dockerfile": dockerfile,
            "artifacts": artifacts,
        })

        print("Docker execution completed successfully.")

    except Exception as exc:
        print(f"Docker execution failed: {exc}", file=sys.stderr)

        try:
            complete_execution(token, {
                "success": False,
                "error_message": str(exc)[:1000],
            })

        except Exception as completion_error:
            print(
                "Unable to report execution failure to CloudForge: "
                f"{completion_error}",
                file=sys.stderr,
            )

        raise

    finally:
        subprocess.run(
            ["docker", "rm", "-f", CONTAINER_NAME],
            capture_output=True,
            text=True,
            check=False,
        )

        shutil.rmtree(WORKSPACE, ignore_errors=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Runner error: {error}", file=sys.stderr)
        sys.exit(1)