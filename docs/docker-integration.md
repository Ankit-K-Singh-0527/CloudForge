# CloudForge Docker Execution --- Technical & Interview Guide

> **Purpose:** This document explains the implemented Docker execution
> feature end to end. It is both an implementation reference and an
> interview-preparation guide.
>
> **Implementation reference:** CloudForge `develop` branch. The paths
> and behavior below were checked against the repository after the
> Docker frontend execution monitor was merged.

------------------------------------------------------------------------

## 1. What the feature does

CloudForge accepts a GitHub repository and branch, lets the user
configure a supported runtime and its commands, then executes that
project in a Docker container on a temporary GitHub Actions runner.

After execution, CloudForge publishes:

-   A generated `Dockerfile` at the root of a dedicated branch in the
    user's source repository.
-   Files produced by the container under `docker-output/` (including
    `execution.log`).

The frontend then displays the execution status, current stage, errors,
and GitHub publication details.

**Important distinction:** CloudForge builds a Docker image locally on
the ephemeral GitHub Actions runner so it can run the container. The
current implementation does **not** push that image to Docker Hub or
GitHub Container Registry (GHCR). It publishes the Dockerfile and
execution output to the user's GitHub repository.

### Supported runtime configurations

The frontend currently offers Node.js and Python defaults. The backend
validates the runtime and configuration before creating an execution.

Example Node.js configuration:

``` json
{
  "runtime": "node",
  "version": "22",
  "install_command": "npm install",
  "build_command": "npm run build",
  "start_command": "npm run start",
  "port": 3000
}
```

Example Python defaults:

``` json
{
  "runtime": "python",
  "version": "3.12",
  "install_command": "pip install -r requirements.txt",
  "build_command": "",
  "start_command": "python app.py",
  "port": 8000
}
```

These are configurable commands, not automatic framework detection. The
user is responsible for choosing commands that match the selected
repository.

------------------------------------------------------------------------

## 2. High-level architecture

The frontend and Flask backend are part of CloudForge. Docker itself
runs on a GitHub-hosted Actions runner, not on the user's browser and
not on the Render-hosted backend.

``` text
User's browser
  |
  | 1. Select repository, branch and build configuration
  | 2. POST /docker/executions
  v
CloudForge Flask backend
  |
  | 3. Read repository tree and blobs using the user's
  |    connected GitHub credentials
  | 4. Save repository snapshot and execution record
  | 5. Dispatch GitHub Actions workflow
  v
CloudForge GitHub repository
  |
  | 6. workflow_dispatch(execution_id)
  v
GitHub-hosted Actions runner (Ubuntu)
  |
  | 7. Obtain GitHub OIDC identity token
  | 8. Authenticate to CloudForge backend
  | 9. Download stored repository snapshot/configuration
  | 10. Restore files and generate Dockerfile
  | 11. docker build (image stays on runner)
  | 12. Create and run restricted container
  | 13. Collect execution output and logs
  | 14. POST completion payload to backend
  v
CloudForge Flask backend
  |
  | 15. Validate payload and publish files through GitHub Git API
  | 16. Save publication and final execution result
  v
User's GitHub repository
  |
  +-- cloudforge/docker-output
        +-- Dockerfile is at repository root of this branch
        +-- docker-output/
              +-- execution.log
              +-- other files written to /cloudforge-output
  |
  v
Frontend polls GET /docker/executions/{id}
and displays the final status and publication links.
```

### Main components and responsibilities

  ------------------------------------------------------------------------------------------------
  Component                                                    Responsibility
  ------------------------------------------------------------ -----------------------------------
  `frontend/src/pages/DockerPage.tsx`                          Repository/configuration UI,
                                                               execution creation, polling, status
                                                               and result display

  `frontend/src/services/dockerService.ts`                     Typed HTTP calls for repository,
                                                               branch and execution endpoints

  `backend/app/routes/docker_executions.py`                    Public user endpoints and internal
                                                               runner endpoints

  `backend/app/services/docker_execution_service.py`           Validate config, retrieve
                                                               repository snapshot, create DB
                                                               record and dispatch workflow

  `backend/app/models/docker_execution.py`                     Persist execution state, snapshot,
                                                               configuration, result and
                                                               timestamps

  `backend/app/services/github_workflow_dispatch_service.py`   Trigger the central GitHub Actions
                                                               workflow

  `.github/workflows/docker-execution.yml`                     Define the GitHub Actions job and
                                                               runner environment

  `runner/docker_execution.py`                                 Restore project, generate
                                                               Dockerfile, build image, run
                                                               container and collect artifacts

  `backend/app/services/github_runner_auth_service.py`         Verify the GitHub Actions OIDC
                                                               identity

  `backend/app/services/docker_runner_service.py`              Serve snapshot/stage updates,
                                                               process completion and coordinate
                                                               publication

  `backend/app/services/github_publish_service.py`             Create Git blobs/tree/commit and
                                                               advance the dedicated output branch

  `backend/app/services/github_publication_service.py`         Persist and serialize publication
                                                               metadata
  ------------------------------------------------------------------------------------------------

------------------------------------------------------------------------

## 3. End-to-end execution lifecycle

### Step 1 --- User configures an execution in the frontend

File: `frontend/src/pages/DockerPage.tsx`

When the Docker page opens:

1.  It checks the user's GitHub connection status.
2.  If connected, it retrieves the repositories available to that
    account.
3.  When a repository is selected, it loads that repository's branches.
4.  It displays a runtime configuration form.
5.  Before submission, it checks that a repository and branch are
    selected, the GitHub connection exists, a CSRF token is available,
    required commands/version are not blank, and the port is an integer
    from 1 through 65535.

The frontend uses `dockerService.createExecution(...)` to submit:

``` json
{
  "repository_full_name": "owner/repository",
  "branch": "main",
  "build_config": {
    "runtime": "node",
    "version": "22",
    "install_command": "npm install",
    "build_command": "npm run build",
    "start_command": "npm run start",
    "port": 3000
  }
}
```

The POST includes the `X-CSRF-Token` header. The frontend does not send
the complete repository files; the backend retrieves the repository
snapshot itself using the connected GitHub account.

### Step 2 --- Backend validates and snapshots the source repository

Files:

-   `backend/app/routes/docker_executions.py`
-   `backend/app/services/docker_execution_service.py`
-   `backend/app/services/github_project_service.py`

Endpoint:

``` http
POST /api/v1/docker/executions
```

The route requires normal CloudForge authentication and CSRF validation.

`create_docker_execution(...)` validates:

-   Repository identifier must be in `owner/repository` format.
-   A non-empty branch must be supplied.
-   Runtime must be `node` or `python`.
-   Runtime version must match the accepted numeric version format.
-   Install and start commands must be non-empty strings no longer than
    500 characters.
-   Build command must be a string no longer than 500 characters (it may
    be empty).
-   Port must be an integer from 1 to 65535. Boolean values are
    explicitly rejected even though Python treats `bool` as a subclass
    of `int`.

The backend then calls `retrieve_repository_snapshot(...)`.

That service:

1.  Retrieves the selected branch's Git tree.
2.  Iterates through file entries and ignores directories.
3.  Retrieves each file's Git blob.
4.  Validates each relative path to reject absolute paths, backslashes
    and `.` / `..` path components.
5.  Stores each file's path, blob SHA, size, mode, encoding and content.

File content is retained as Base64. This is important because decoding
every repository file as UTF-8 would corrupt or reject binary files.

Snapshot limits in `docker_execution_service.py`:

-   Maximum 100 repository files.
-   Maximum total snapshot size 5 MB.

If the snapshot is empty or exceeds either limit, the request is
rejected.

### Step 3 --- Create a persistent execution record

File: `backend/app/models/docker_execution.py`

The backend stores a `DockerExecution` record before dispatching the
workflow. Important fields include:

  Field                    Meaning
  ------------------------ ---------------------------------------------------------
  `id`                     UUID identifying this execution
  `user_id`                CloudForge user who requested it
  `repository_full_name`   Selected GitHub repository
  `branch_name`            Selected source branch
  `commit_sha`             Exact source commit captured in the snapshot
  `repository_snapshot`    JSON snapshot of repository files
  `build_config`           Validated runtime and command configuration
  `status`                 `queued`, `running`, `succeeded`, `failed` or `expired`
  `current_stage`          Current runner stage, or null
  `result`                 Final publication details
  `error_message`          Failure details, if any
  timestamps               Created, started, completed, expiry and updated times

The execution expiry is one hour after creation
(`EXECUTION_EXPIRY_HOURS = 1`).

The record is initially saved with status `queued`. Saving before
dispatch means the runner can refer to a durable execution ID and
retrieve its snapshot/configuration later.

If workflow dispatch fails, the service marks the record as failed and
stores the dispatch error.

### Step 4 --- Dispatch the central GitHub Actions workflow

File: `backend/app/services/github_workflow_dispatch_service.py`

The backend sends a request to GitHub's workflow-dispatch API for the
configured CloudForge runner repository and workflow.

The dispatch request contains:

-   The configured runner branch/ref.
-   The `execution_id` as a workflow input.
-   A bearer token from `CLOUDFORGE_RUNNER_DISPATCH_TOKEN`.

The GitHub API is expected to return HTTP `204` for a successful
workflow dispatch. Other statuses or request failures are treated as
dispatch errors.

Relevant configuration names in `backend/app/config.py`:

-   `CLOUDFORGE_RUNNER_DISPATCH_TOKEN`
-   `CLOUDFORGE_RUNNER_REPOSITORY`
-   `CLOUDFORGE_RUNNER_WORKFLOW`
-   `CLOUDFORGE_RUNNER_REF`

The dispatch token is a backend secret. It is not sent to the browser or
passed to the runner as the runner's identity credential.

### Step 5 --- GitHub Actions starts an ephemeral runner

File: `.github/workflows/docker-execution.yml`

The workflow is triggered manually through `workflow_dispatch` and
requires an `execution_id` input.

Key workflow settings:

``` yaml
permissions:
  contents: read
  id-token: write

concurrency:
  group: cloudforge-docker-${{ inputs.execution_id }}
  cancel-in-progress: false

jobs:
  docker-execution:
    runs-on: ubuntu-latest
    timeout-minutes: 15
```

The job checks out the CloudForge repository (where the runner script
lives), sets up Python 3.12, and runs:

``` bash
python runner/docker_execution.py
```

The workflow passes these environment values to the script:

-   `EXECUTION_ID`
-   `CLOUDFORGE_API_URL`

The GitHub-hosted runner provides Docker for the build/run steps. The
workflow's `id-token: write` permission allows the job to request a
GitHub OIDC token.

The concurrency group is based on the execution ID, so two workflow runs
for the same execution are not intentionally run concurrently by this
configuration.

------------------------------------------------------------------------

## 4. Runner authentication: GitHub OIDC

Files:

-   `runner/docker_execution.py`
-   `backend/app/services/github_runner_auth_service.py`
-   `backend/app/routes/docker_executions.py`

The runner needs to call internal CloudForge endpoints. Those endpoints
must not trust an arbitrary unauthenticated HTTP request.

The runner obtains an OIDC token using the GitHub Actions-provided
environment variables:

-   `ACTIONS_ID_TOKEN_REQUEST_URL`
-   `ACTIONS_ID_TOKEN_REQUEST_TOKEN`

It requests the audience:

``` text
https://cloudforge-runner
```

The backend verifies the JWT using GitHub's published JSON Web Key Set
(JWKS). It checks the signature, RS256 algorithm, issuer, audience and
required claims.

It also checks that the token belongs to the configured:

-   GitHub repository.
-   Git ref.
-   `workflow_dispatch` event.
-   Exact workflow reference.

This is an identity check for the authorised GitHub Actions workflow. It
is separate from the user's browser session and separate from the GitHub
token used by the backend to read/publish the user's project.

Internal runner requests use:

``` http
Authorization: Bearer <GitHub OIDC token>
```

Internal endpoints:

``` http
GET   /internal/docker/executions/{execution_id}
PATCH /internal/docker/executions/{execution_id}/stage
POST  /internal/docker/executions/{execution_id}/complete
```

The route authenticates the runner before processing the request.

------------------------------------------------------------------------

## 5. Runner: restore the repository snapshot

File: `runner/docker_execution.py`

The runner creates a temporary workspace beneath GitHub Actions'
`RUNNER_TEMP` directory:

``` text
cloudforge-execution/
  project/
  output/
```

It asks the backend for the execution record. The backend returns:

-   Execution ID.
-   Repository and branch.
-   Source commit SHA.
-   Stored repository snapshot.
-   Build configuration.

The runner restores each snapshot file into `project/`.

For every file, it:

1.  Validates that the path is relative and does not contain traversal
    components.
2.  Rejects symbolic links (Git mode `120000`).
3.  Requires Base64 content.
4.  Decodes the content.
5.  Creates parent directories.
6.  Writes the original bytes to disk.

The result is a working copy of the repository at the commit captured by
the backend. The runner does not need to clone the user's repository or
receive the user's GitHub OAuth token.

------------------------------------------------------------------------

## 6. Generate the Dockerfile

File: `runner/docker_execution.py`, function
`generate_dockerfile(config)`

The runner creates a Dockerfile from the validated configuration.

For Node.js, the base image is:

``` dockerfile
FROM node:<version>-bookworm-slim
```

For Python:

``` dockerfile
FROM python:<version>-slim
```

The generated Dockerfile follows this general structure:

``` dockerfile
FROM node:22-bookworm-slim

WORKDIR /app

COPY . .

RUN mkdir -p /cloudforge-output
ENV CLOUDFORGE_OUTPUT_DIR=/cloudforge-output

RUN npm install
RUN npm run build

EXPOSE 3000

CMD ["/bin/sh", "-lc", "npm run start"]
```

The build command is included only when it is non-empty.

### Why these instructions exist

  Instruction       Purpose
  ----------------- --------------------------------------------------------------
  `FROM`            Selects the runtime base image and version
  `WORKDIR /app`    Sets the working directory inside the image
  `COPY . .`        Copies the restored repository into the image
  `RUN mkdir`       Creates the directory used for generated output
  `ENV`             Makes the output directory path available to the application
  install command   Installs project dependencies during image build
  build command     Runs the optional project build step
  `EXPOSE`          Documents the configured application port
  `CMD`             Defines the command used to start the container

`EXPOSE` is metadata; it does not publish a host port. The current
runner does not use `docker run -p` and does not perform an external
HTTP health check.

The Dockerfile is also retained for later publication to the source
repository.

------------------------------------------------------------------------

## 7. Build the Docker image

File: `runner/docker_execution.py`, function `build_image()`

The runner executes:

``` bash
docker build --pull -t cloudforge-execution:latest <project-directory>
```

Meaning:

-   `docker build`: builds an image from the generated Dockerfile.
-   `--pull`: checks for a newer version of the selected base image.
-   `-t cloudforge-execution:latest`: assigns a local image name/tag.
-   `<project-directory>`: supplies the restored project as the build
    context.

The build command has a 600-second timeout in the runner's `run_command`
wrapper.

The image is built on the temporary GitHub Actions machine. It is used
for the next step and is not pushed to a registry in this
implementation.

------------------------------------------------------------------------

## 8. Create and execute the container

File: `runner/docker_execution.py`, function `execute_container()`

The runner creates the output directory on the host, then creates a
container with these restrictions:

``` bash
docker create \
  --name <unique-container-name> \
  --network none \
  --memory 1g \
  --cpus 2 \
  --pids-limit 256 \
  --volume <host-output-directory>:/cloudforge-output \
  cloudforge-execution:latest
```

The runner then starts the container:

``` bash
docker start <container-name>
```

### Meaning of the runtime restrictions

  -----------------------------------------------------------------------
  Option                              Purpose
  ----------------------------------- -----------------------------------
  `--network none`                    Disables container network
                                      connectivity

  `--memory 1g`                       Limits container memory to 1 GB

  `--cpus 2`                          Limits CPU capacity to two CPUs

  `--pids-limit 256`                  Limits the number of processes/PIDs

  `--volume ...:/cloudforge-output`   Makes the host output directory
                                      available inside the container
  -----------------------------------------------------------------------

The application is given 10 seconds to start and produce output. The
runner then inspects the container state.

-   If the container is still running, the runner stops it with a
    five-second stop grace period.
-   If it has exited with a non-zero exit code, the runner reads its
    logs and reports a failure.
-   It then captures container logs and writes them to
    `output/execution.log`.

### Important behavior to understand

This is a bounded execution smoke test, not a production hosting
service. A container that remains running after the 10-second
observation window is stopped and treated as having completed the
smoke-test phase. The current implementation does not prove that an HTTP
endpoint is healthy or that the application can serve requests over the
network.

The container is not exposed to the public internet. `EXPOSE` in the
Dockerfile does not change that.

------------------------------------------------------------------------

## 9. Collect output artifacts

File: `runner/docker_execution.py`, function `collect_artifacts()`

The application can write files to `/cloudforge-output` inside the
container. Because that path is a bind mount, the files appear in the
runner's host-side `output/` directory.

The runner recursively scans that directory and collects regular files.

It rejects:

-   Symbolic links.
-   Unsafe relative paths.
-   More than 100 output files.
-   More than 5 MB total output.

Each artifact is sent as Base64 with a destination path such as:

``` json
{
  "path": "docker-output/execution.log",
  "content": "<base64-content>",
  "encoding": "base64"
}
```

Base64 preserves arbitrary bytes, including binary output.

The generated Dockerfile is sent separately as UTF-8 text in the
completion payload.

------------------------------------------------------------------------

## 10. Backend receives completion and publishes to GitHub

Files:

-   `backend/app/routes/docker_executions.py`
-   `backend/app/services/docker_runner_service.py`
-   `backend/app/services/github_publish_service.py`
-   `backend/app/services/github_publication_service.py`

The runner sends a completion request to:

``` http
POST /internal/docker/executions/{execution_id}/complete
```

A successful payload contains:

``` json
{
  "success": true,
  "dockerfile": "<generated Dockerfile text>",
  "artifacts": [
    {
      "path": "docker-output/execution.log",
      "content": "<base64-content>",
      "encoding": "base64"
    }
  ]
}
```

If the runner fails, it sends `success: false` and an error message
instead.

### Destination branch

The backend publishes to:

``` text
cloudforge/docker-output
```

This is a dedicated output branch. It does not publish generated output
directly to the user's selected source branch.

If the destination branch does not exist, `docker_runner_service.py`
creates it from the selected source branch. If it already exists, it
reuses it.

The publication contains:

``` text
Dockerfile
docker-output/
  execution.log
  <other generated output files>
```

### How the GitHub publication is created

`publish_project_files(...)` uses Git's lower-level data model through
GitHub's Git Database API:

1.  Validate every output path, encoding, duplicate path and size.
2.  Resolve the destination branch's current commit.
3.  Retrieve that commit's tree SHA.
4.  Create a Git blob for each file.
5.  Create a new tree based on the existing tree, adding/replacing the
    supplied paths.
6.  Create a commit with the previous branch commit as its parent.
7.  Advance the destination branch ref to the new commit with
    `force: false`.

This approach creates a commit containing all published files without
force-overwriting branch history. The existing tree is used as the base,
so files not included in the new publication are retained.

The publication service records:

-   Repository identity and URL.
-   Destination branch and branch URL.
-   Commit SHA, message and URL.
-   Number of published files.

The execution is then marked `succeeded`, the serialized publication
result is stored, the error is cleared, and the completion timestamp is
set.

If publication fails, the backend marks the execution failed and records
a publication error. The runner also reports a failed execution when its
earlier build or container steps fail.

------------------------------------------------------------------------

## 11. Execution status and frontend monitoring

Files:

-   `frontend/src/services/dockerService.ts`
-   `frontend/src/pages/DockerPage.tsx`
-   `backend/app/routes/docker_executions.py`

The public status endpoint is:

``` http
GET /docker/executions/{execution_id}
```

It requires the authenticated CloudForge user. The backend queries by
both execution ID and user ID, preventing one user from retrieving
another user's execution record simply by guessing an ID.

### Status values

  Status        Meaning
  ------------- ------------------------------------------------
  `queued`      Request saved and waiting for runner execution
  `running`     Runner has started and is updating stages
  `succeeded`   Execution and GitHub publication completed
  `failed`      Execution or publication failed
  `expired`     Execution exceeded its one-hour expiry window

### Execution stages

  Stored stage              Frontend label
  ------------------------- -----------------------------
  `repository_retrieval`    Retrieving repository
  `dockerfile_generation`   Generating Dockerfile
  `image_build`             Building Docker image
  `container_execution`     Executing container
  `output_collection`       Collecting execution output
  `github_publication`      Publishing output to GitHub

The runner reports stage changes using the internal PATCH endpoint. The
backend only accepts the known stage names.

### Polling behavior

After the create endpoint returns an execution ID, the frontend polls
the status endpoint:

-   Every 3 seconds while the execution is active.
-   Every 5 seconds after a polling request fails, then retries.
-   Stops polling when status becomes `succeeded`, `failed` or
    `expired`.

The UI displays the execution ID, repository, source branch, status and
current stage. On success, it displays publication repository,
destination branch, file count, commit SHA, branch link and commit link.
On failure, it displays the backend error message. Polling errors are
displayed separately from execution errors.

**Why can the final stage show "Not available"?** The backend sets
`current_stage = None` when an execution reaches a terminal state. The
UI therefore has no active stage to display after completion. This is
expected behavior in the current implementation; the final status and
publication result are the durable completion indicators.

------------------------------------------------------------------------

## 12. Security and reliability design

The implementation has several layers of validation and restriction.

### User/API security

-   The public create endpoint requires CloudForge authentication.
-   The create endpoint also requires CSRF validation.
-   The status endpoint is scoped to the authenticated user.
-   The runner's internal endpoints require a verified GitHub OIDC
    bearer token.
-   OIDC validation checks the issuer, audience, signature and expected
    repository/ref/event/workflow claims.

### Repository and file validation

-   Repository snapshot is limited to 100 files and 5 MB.
-   Repository paths are checked for traversal and invalid path forms.
-   Runner rejects symlinks and unsafe paths when restoring files.
-   Output publication validates paths, rejects `.git` path components,
    duplicate paths and unsupported encodings.
-   Output is limited to 100 files and 5 MB.
-   Publication never force-updates the destination branch.

### Container restrictions

-   No container network.
-   1 GB memory limit.
-   Two CPU limit.
-   256 PID limit.
-   The application output is restricted to a mounted output directory
    for collection.
-   The workflow itself has a 15-minute job timeout; individual runner
    commands use their own timeout where configured.

### Important security limitation

These controls reduce risk but do not make arbitrary untrusted code
harmless. The runner executes repository-supplied build/install/start
commands and builds a Docker image from repository content. Container
resource and network restrictions are useful defense-in-depth, but
Docker containers share the host kernel and are not an absolute security
boundary. The current implementation does not show a complete hardened
sandbox policy such as a non-root user, read-only root filesystem,
dropped Linux capabilities, seccomp profile, or an independent
disposable VM per execution. Do not claim those protections in an
interview.

------------------------------------------------------------------------

## 13. Failure handling

  -----------------------------------------------------------------------
  Failure point                       Expected behavior
  ----------------------------------- -----------------------------------
  Invalid request/configuration       Backend rejects request with a
                                      client error

  GitHub repository/branch            Snapshot retrieval fails; execution
  inaccessible                        is not dispatched

  Snapshot too large/empty            Execution request is rejected

  Database save fails                 Transaction rolls back and request
                                      fails

  Workflow dispatch fails             Stored execution is marked failed

  OIDC token unavailable/invalid      Runner cannot access internal
                                      endpoints

  Snapshot invalid or unsafe          Runner reports failure

  Docker build fails/times out        Runner reports failure to backend

  Container exits non-zero            Logs are captured and failure is
                                      reported

  Output exceeds limits or contains   Artifact collection fails
  symlink                             

  GitHub publication fails            Backend marks execution failed with
                                      publication-stage error

  Browser polling request fails       UI shows polling error and retries
                                      after five seconds

  Execution expires                   Backend marks it expired when an
                                      active execution is checked after
                                      expiry
  -----------------------------------------------------------------------

The runner has a `finally` block that attempts to remove the container
and delete its temporary workspace, even after a failure.

------------------------------------------------------------------------

## 14. Configuration and deployment checklist

Do not place secret values in this document or commit them to Git.

### Backend environment/configuration

The implementation reads these configuration names:

  ----------------------------------------------------------------------------
  Name                                     Purpose
  ---------------------------------------- -----------------------------------
  `CLOUDFORGE_RUNNER_DISPATCH_TOKEN`       Token used by backend to dispatch
                                           the workflow

  `CLOUDFORGE_RUNNER_REPOSITORY`           Repository containing the central
                                           runner workflow

  `CLOUDFORGE_RUNNER_WORKFLOW`             Workflow filename

  `CLOUDFORGE_RUNNER_REF`                  Ref on which the workflow is
                                           dispatched

  `CLOUDFORGE_RUNNER_OIDC_AUDIENCE`        Expected OIDC audience

  `CLOUDFORGE_RUNNER_ALLOWED_REPOSITORY`   Repository allowed to issue runner
                                           tokens

  `CLOUDFORGE_RUNNER_ALLOWED_REF`          Allowed Git ref for the runner
                                           workflow

  `CLOUDFORGE_API_URL`                     Supplied to the runner by the
                                           workflow as a GitHub Actions
                                           repository variable
  ----------------------------------------------------------------------------

The user's GitHub credentials are separately used by the backend GitHub
integration to read the selected repository and publish output. The
dispatch token, runner OIDC token and user's GitHub credentials serve
different purposes.

### GitHub Actions requirements

-   Workflow file exists at `.github/workflows/docker-execution.yml`.
-   Workflow dispatch is enabled.
-   `contents: read` and `id-token: write` permissions are present.
-   Repository variable `CLOUDFORGE_API_URL` points to the deployed
    CloudForge API base URL.
-   Backend OIDC settings match the workflow repository, ref, filename
    and audience.
-   The backend dispatch token has permission to dispatch the workflow.

------------------------------------------------------------------------

## 15. How to explain the feature in an interview

### 60-second explanation

"I built a Docker execution workflow in CloudForge that takes a selected
GitHub repository and runtime configuration, snapshots the source files
on the backend, and dispatches a central GitHub Actions workflow. The
Actions runner authenticates back to the Flask API using GitHub OIDC,
retrieves the stored snapshot, restores the files, generates a
Dockerfile, builds the image locally and runs a resource-limited
container. It collects container logs and files written to a mounted
output directory, then sends the results back to the backend. The
backend publishes the generated Dockerfile and output files to a
dedicated `cloudforge/docker-output` branch using GitHub's Git Database
API. The frontend polls the execution endpoint and shows progress,
errors and publication details. The image is not pushed to a registry in
this version."

### Likely interview questions

**Q1. Why does Docker run on GitHub Actions instead of the Flask
backend?**

The backend is responsible for application APIs, persistence and
orchestration. Docker builds and untrusted project execution are moved
to a dedicated ephemeral CI runner so the web application server does
not need to host Docker execution workloads. It also avoids requiring
Docker daemon access on the deployed backend.

**Q2. Why save a repository snapshot before dispatching the workflow?**

It gives the execution a stable source state and lets the runner
retrieve the exact commit and files associated with the request. The
runner does not depend on the user's branch changing or on the user's
GitHub credentials being available inside the runner.

**Q3. Why store the commit SHA?**

It identifies the source revision used for the execution and makes the
run traceable. If the branch changes after the snapshot is created, the
execution still uses the stored snapshot.

**Q4. Why use OIDC instead of a long-lived runner API token?**

GitHub Actions can issue a short-lived identity token to a workflow with
`id-token: write`. The backend verifies that token and checks claims to
restrict access to the expected workflow/repository/ref. This avoids
storing a permanent runner-to-backend secret in the workflow.

**Q5. Why is the dispatch token still needed if OIDC is used?**

They authenticate different directions. The backend uses its dispatch
token to ask GitHub to start a workflow. Once the workflow is running,
the runner uses OIDC to prove its identity to the backend.

**Q6. Why Base64-encode repository and output files?**

A repository may contain binary files. Base64 allows file bytes to be
represented safely inside JSON without assuming UTF-8 text.

**Q7. Why use a separate `cloudforge/docker-output` branch?**

It keeps generated Docker artifacts separate from the user's selected
source branch and avoids automatically changing their main development
branch.

**Q8. Why use Git blobs, trees and commits instead of uploading files
one by one through the contents API?**

The Git Database API allows the service to create file blobs, assemble a
tree and create one commit containing all files. It also allows the
existing tree to be used as the base and the branch ref to be advanced
without force-pushing.

**Q9. What does `--network none` achieve?**

It disables network connectivity for the container. This reduces the
ability of executed project code to communicate externally during the
container run. It also means this implementation cannot validate a web
server by reaching it over a published network port.

**Q10. Does `EXPOSE 3000` make the application publicly accessible?**

No. `EXPOSE` documents the intended container port. It does not publish
the port on the host. The current runner does not use port mapping.

**Q11. How do you know whether execution succeeded?**

The runner reports completion to the backend. The backend validates the
completion payload, publishes the files, stores publication metadata and
only then marks the execution as succeeded. A successful Docker build
alone is not the final success condition.

**Q12. What happens if GitHub publication fails after the container ran
successfully?**

The backend treats publication as part of the execution lifecycle. If
publication fails, it marks the execution as failed rather than
reporting full success without the expected published output.

**Q13. Why does the UI poll instead of keeping a single HTTP request
open?**

The Docker workflow is asynchronous and can take longer than a normal
API request. The create endpoint returns an execution ID quickly, and
the frontend uses that ID to retrieve the latest persisted status.

**Q14. What are the current limitations?**

The implementation supports Node.js and Python configurations, has
repository/output count and size limits, uses a short 10-second
container observation window, does not perform an HTTP health check,
does not publish images to a registry, and does not implement a fully
hardened hostile-code sandbox. It is an execution and
artifact-publication workflow, not a production hosting platform.

------------------------------------------------------------------------

## 16. Source code map

Use these files when revising the implementation before an interview:

``` text
frontend/
  src/
    pages/
      DockerPage.tsx
    services/
      dockerService.ts

backend/
  app/
    routes/
      docker_executions.py
    models/
      docker_execution.py
      github_publication.py
    services/
      docker_execution_service.py
      docker_runner_service.py
      github_project_service.py
      github_workflow_dispatch_service.py
      github_runner_auth_service.py
      github_publish_service.py
      github_publication_service.py
    config.py

.github/
  workflows/
    docker-execution.yml

runner/
  docker_execution.py
```

### Suggested study order

1.  Read `DockerPage.tsx` and `dockerService.ts` to understand the user
    interaction and HTTP contract.
2.  Read `docker_executions.py` to identify the public and internal
    endpoints.
3.  Read `docker_execution_service.py` and `github_project_service.py`
    to understand validation and snapshot creation.
4.  Read `docker_execution.py` workflow YAML to understand how the
    runner starts.
5.  Read `github_runner_auth_service.py` to understand OIDC
    verification.
6.  Read `runner/docker_execution.py` from top to bottom to understand
    the actual Docker lifecycle.
7.  Read `docker_runner_service.py` and `github_publish_service.py` to
    understand result processing and publication.
8.  Return to the frontend to connect backend state changes with what
    the user sees.

------------------------------------------------------------------------

## 17. Verified implementation behavior

The following was verified during manual UI testing of the feature:

-   A Docker execution request was created successfully.
-   The execution reached `succeeded`.
-   The source repository and selected source branch were displayed.
-   Publication completed to `cloudforge/docker-output`.
-   The UI displayed the published file count, commit SHA and GitHub
    links.
-   The published branch and commit links opened successfully.

This verifies the tested end-to-end path. It does not mean every
possible runtime, repository shape or failure scenario has been
exhaustively tested.

------------------------------------------------------------------------

## 18. Final mental model

Remember the responsibilities in this order:

1.  **Frontend:** collect configuration and observe status.
2.  **Flask API:** validate, snapshot, persist and dispatch.
3.  **GitHub Actions:** provide a temporary execution machine.
4.  **OIDC:** authenticate that machine to CloudForge.
5.  **Runner script:** restore source, generate Dockerfile, build image,
    run container and collect output.
6.  **Backend publication service:** publish the Dockerfile and
    artifacts to a dedicated branch.
7.  **Database:** preserve execution state and publication metadata.
8.  **Frontend polling:** turn backend state into visible progress and
    final results.

The key architectural idea is that CloudForge orchestrates the workflow,
while GitHub Actions performs the Docker workload.
