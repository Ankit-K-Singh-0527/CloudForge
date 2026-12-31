# CloudForge

**Infrastructure, orchestrated.**

CloudForge is a developer-focused deployment orchestration platform. It
brings GitHub source integration, Docker build execution, and deployment
workflows into one web interface.

The current implementation connects a user's GitHub account, lets them
select a repository and branch, creates a source snapshot, dispatches a
Docker execution workflow to GitHub Actions, and publishes the generated
Dockerfile and execution output back to the user's repository.

The next planned capability is direct application deployment through
Vercel (frontend) and Render (backend).

> **Project status:** GitHub integration and Docker execution
> integration are implemented. The Vercel/Render application deployment
> workflow is the remaining major integration. The CLI and broader
> infrastructure automation areas are not presented as completed
> features.

------------------------------------------------------------------------

## Table of Contents

-   [Current Capabilities](#current-capabilities)
-   [Architecture Overview](#architecture-overview)
-   [GitHub Integration](#github-integration)
-   [Docker Execution Integration](#docker-execution-integration)
-   [Upcoming Vercel and Render
    Deployment](#upcoming-vercel-and-render-deployment)
-   [Technology Stack](#technology-stack)
-   [Repository Structure](#repository-structure)
-   [Documentation](#documentation)
-   [Local Development Setup](#local-development-setup)
-   [Environment Configuration](#environment-configuration)
-   [Verification and Quality Checks](#verification-and-quality-checks)
-   [Security Considerations](#security-considerations)
-   [Development Workflow](#development-workflow)
-   [Roadmap](#roadmap)

------------------------------------------------------------------------

## Current Capabilities

  -----------------------------------------------------------------------
  Area                                Current implementation
  ----------------------------------- -----------------------------------
  Account authentication              Email/password and Google OAuth

  Session management                  Backend-managed sessions using
                                      HttpOnly cookies

  CSRF protection                     CSRF token validation for
                                      state-changing requests

  GitHub account integration          OAuth connection and
                                      repository/branch access

  Repository selection                List accessible repositories and
                                      branches

  Docker configuration                Node.js and Python runtime
                                      configuration

  Repository snapshot                 Backend retrieves and stores a
                                      bounded source snapshot

  Workflow orchestration              Backend dispatches a GitHub Actions
                                      workflow

  Runner authentication               GitHub Actions OIDC token verified
                                      by the backend

  Docker image build                  Image built locally on an ephemeral
                                      GitHub Actions runner

  Container execution                 Resource-limited container with
                                      network disabled

  Output collection                   Container logs and files written to
                                      the mounted output directory

  GitHub publication                  Dockerfile and output published to
                                      `cloudforge/docker-output`

  Execution monitoring                Frontend polls the backend for
                                      status, stage, errors and
                                      publication result
  -----------------------------------------------------------------------

The current Docker feature is an execution and artifact-publication
workflow. It is not a public application hosting service and does not
publish built images to Docker Hub or GHCR.

------------------------------------------------------------------------

## Architecture Overview

CloudForge separates the user interface, orchestration API, and
execution environment.

``` mermaid
flowchart TB
    U[User] --> FE[React + TypeScript Frontend]
    FE --> API[Flask REST API]
    API --> DB[(PostgreSQL)]
    API --> GH[GitHub API]
    API --> DISPATCH[GitHub Actions Workflow Dispatch]
    DISPATCH --> RUNNER[Ephemeral GitHub Actions Runner]
    RUNNER --> OIDC[GitHub OIDC Identity Token]
    OIDC --> API
    RUNNER --> DOCKER[Docker Build and Container Execution]
    DOCKER --> ARTIFACTS[Dockerfile and Execution Output]
    ARTIFACTS --> API
    API --> PUBLISH[GitHub Git Database API]
    PUBLISH --> USERREPO[User's GitHub Repository]
    API --> FE
```

### Component responsibilities

  -----------------------------------------------------------------------
  Component                           Responsibility
  ----------------------------------- -----------------------------------
  React frontend                      User interface, configuration and
                                      execution monitoring

  Flask backend                       Authentication, validation,
                                      persistence and orchestration

  PostgreSQL                          User, session, execution and
                                      publication records

  GitHub OAuth/API                    Connect accounts and access
                                      repositories and branches

  GitHub Actions                      Provide the temporary execution
                                      environment

  GitHub OIDC                         Authenticate the authorised Actions
                                      workflow to the backend

  Docker                              Build and execute the selected
                                      project in the runner

  GitHub Git Database API             Publish generated files as a commit
                                      on a dedicated branch
  -----------------------------------------------------------------------

### Execution lifecycle

``` mermaid
sequenceDiagram
    actor User
    participant FE as CloudForge Frontend
    participant API as Flask Backend
    participant DB as PostgreSQL
    participant GH as GitHub
    participant Runner as Actions Runner
    participant Docker

    User->>FE: Select repository, branch and runtime config
    FE->>API: POST /docker/executions
    API->>GH: Retrieve branch tree and file blobs
    GH-->>API: Repository source snapshot
    API->>DB: Save execution as queued
    API->>GH: Dispatch workflow with execution ID
    API-->>FE: Return execution ID

    GH->>Runner: Start workflow
    Runner->>API: Authenticate using GitHub OIDC
    Runner->>API: GET internal execution snapshot
    API->>DB: Read execution/config/snapshot
    API-->>Runner: Snapshot and build configuration

    Runner->>Docker: Generate Dockerfile and build image
    Runner->>Docker: Create and run restricted container
    Docker-->>Runner: Container state and logs
    Runner->>API: POST completion payload and artifacts
    API->>GH: Publish Dockerfile and output files
    GH-->>API: Commit and branch details
    API->>DB: Save publication and mark execution complete

    loop While execution is active
        FE->>API: GET /docker/executions/{id}
        API-->>FE: Current status and stage
    end
    API-->>FE: Final status, errors or publication details
```

------------------------------------------------------------------------

## GitHub Integration

CloudForge supports connecting a GitHub account through GitHub OAuth.

The integration is used to:

1.  Connect a user's GitHub identity to their CloudForge account.
2.  Retrieve repositories accessible to the connected GitHub account.
3.  Retrieve branches for a selected repository.
4.  Read repository trees and file blobs to create a source snapshot.
5.  Publish generated Docker artifacts to a dedicated branch in the
    user's repository.

The current product direction is one connected GitHub account per
CloudForge account.

### Repository snapshot

When a user starts a Docker execution, the backend retrieves the
selected branch's files through the GitHub API and stores a snapshot
with the execution record.

The snapshot records the source commit SHA and preserves file content
using Base64 encoding. This means the runner can execute the captured
source state without needing the user's GitHub OAuth token.

Current snapshot limits include:

-   Maximum 100 repository files.
-   Maximum 5 MB total snapshot size.
-   Unsafe relative paths and unsupported symbolic links are rejected.

### GitHub publication

Generated output is published to:

``` text
cloudforge/docker-output
```

The backend creates Git blobs, a tree and a commit, then advances the
dedicated branch without force-pushing.

The publication contains:

``` text
Dockerfile
docker-output/
└── execution.log
```

Additional files written by the executed application to the output
directory are also published under `docker-output/`.

The user's selected source branch is not directly updated by this
publication workflow.

------------------------------------------------------------------------

## Docker Execution Integration

Docker execution is orchestrated by the Flask backend but performed on
an ephemeral GitHub Actions runner.

### Execution flow

1.  User selects a GitHub repository and source branch.
2.  User selects a supported runtime and supplies install, build and
    start commands.
3.  Backend validates the request and captures the repository snapshot.
4.  Backend creates a persistent execution record with `queued` status.
5.  Backend dispatches `.github/workflows/docker-execution.yml`.
6.  GitHub Actions starts an Ubuntu runner.
7.  Runner obtains a GitHub OIDC token and authenticates to the
    CloudForge backend.
8.  Runner retrieves the stored source snapshot and configuration.
9.  Runner restores repository files and generates a Dockerfile.
10. Runner builds a Docker image locally.
11. Runner creates and runs a restricted container.
12. Runner collects logs and files from the mounted output directory.
13. Runner sends the Dockerfile and output artifacts to the backend.
14. Backend publishes those files to `cloudforge/docker-output`.
15. Backend stores publication metadata and marks the execution as
    succeeded.
16. Frontend polling displays progress and the final GitHub links.

### Supported runtime configuration

The current configuration supports:

-   Node.js
-   Python

The user provides the runtime version, install command, optional build
command, start command and application port.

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

### Container restrictions

The runner currently creates containers with:

  Restriction     Setting
  --------------- ------------------------------------------------
  Network         Disabled (`--network none`)
  Memory          1 GB
  CPU             2 CPUs
  Process count   256 PIDs
  Output          Host directory mounted at `/cloudforge-output`

The runner waits 10 seconds after starting the container, inspects its
state, stops it if it is still running, and captures its logs. This is a
bounded execution smoke test; it is not an HTTP health check or a
production hosting mechanism.

### Image registry behavior

The Docker image is built locally on the GitHub Actions runner and used
for container execution. The current implementation does **not** push
the image to Docker Hub or GHCR.

What gets published to the user's repository is the generated
`Dockerfile` and the collected execution output.

### Execution states

  State         Meaning
  ------------- ----------------------------------------------------------
  `queued`      Execution record created and workflow awaiting execution
  `running`     Runner is processing the execution
  `succeeded`   Docker execution and GitHub publication completed
  `failed`      Execution or publication failed
  `expired`     Execution passed its expiry time

### Execution stages

-   Repository retrieval
-   Dockerfile generation
-   Image build
-   Container execution
-   Output collection
-   GitHub publication

The frontend polls the execution endpoint every 3 seconds while an
execution is active. If a polling request fails, it retries after 5
seconds. Polling stops when the execution reaches a terminal state.

------------------------------------------------------------------------

## Upcoming Vercel and Render Deployment

The next major integration is direct application deployment from the
CloudForge Deployment section.

### Intended user experience

The user selects a project and clicks **Deploy**. CloudForge will
orchestrate deployment of the appropriate project components:

  -----------------------------------------------------------------------
  Project component       Target platform         Intended configuration
  ----------------------- ----------------------- -----------------------
  Frontend                Vercel                  Deploy the repository
                                                  with the frontend
                                                  directory as the
                                                  project root

  Backend                 Render                  Deploy the repository
                                                  with the backend
                                                  directory as the
                                                  service root
  -----------------------------------------------------------------------

The intended approach is to connect the user's provider accounts, grant
the required repository access, and configure each provider
project/service to use the corresponding root directory.

### Planned orchestration flow

``` mermaid
flowchart TD
    A[User clicks Deploy] --> B[CloudForge validates project and provider connections]
    B --> C[Identify frontend and backend directories]
    C --> D[Create or configure Vercel project]
    C --> E[Create or configure Render service]
    D --> F[Set frontend root directory]
    E --> G[Set backend root directory]
    F --> H[Trigger Vercel deployment]
    G --> I[Trigger Render deployment]
    H --> J[Collect deployment status and URL]
    I --> K[Collect deployment status and URL]
    J --> L[Show deployment result in CloudForge]
    K --> L
```

This is the planned workflow, not a claim that Vercel/Render deployment
automation is already implemented.

### Important implementation considerations

Before building this integration, CloudForge will need to handle:

-   OAuth/account connection and provider permissions.
-   Repository access and provider project/service creation or
    selection.
-   Root directory configuration (`frontend` and `backend`).
-   Build commands, output settings and runtime configuration.
-   Environment variables and secrets without exposing them to the
    browser or logs.
-   Backend service start command and health-check configuration.
-   Frontend API base URL and cross-origin configuration.
-   Deployment status polling or provider webhooks.
-   Deployment URLs, build logs and failure messages.
-   Re-deployment behavior when the source repository changes.

A frontend deployment may depend on the backend URL. The integration
should therefore define how the backend service URL is obtained and
supplied to the frontend build configuration. The final deployment
orchestration should also account for the fact that frontend and backend
deployments can finish at different times or fail independently.

------------------------------------------------------------------------

## Technology Stack

### Frontend

  Technology               Purpose
  ------------------------ --------------------------------------
  React                    UI library
  TypeScript               Static typing
  Vite                     Development server and build tooling
  Tailwind CSS v4          Styling
  shadcn/ui with Base UI   UI component system
  Lucide React             Icons
  React Router             Client-side routing
  Axios                    HTTP requests
  Prettier                 Code formatting
  ESLint                   Linting

### Backend

  Technology                Purpose
  ------------------------- -------------------------
  Python                    Backend language
  Flask                     REST API
  SQLAlchemy                ORM and database access
  PostgreSQL                Persistent database
  Psycopg                   PostgreSQL driver
  Flask-Migrate / Alembic   Database migrations
  Pydantic                  Data validation
  Authlib                   OAuth integration
  PyJWT                     JWT/OIDC verification
  Argon2                    Password hashing
  Requests                  HTTP API communication
  Gunicorn                  Production WSGI server

### Execution and integrations

  Technology                Purpose
  ------------------------- --------------------------------------------
  GitHub OAuth              User GitHub account connection
  GitHub REST API           Repository, branch and workflow operations
  GitHub Git Database API   File blob, tree and commit publication
  GitHub Actions            Ephemeral execution runner
  GitHub OIDC               Runner-to-backend identity
  Docker                    Image build and container execution
  Vercel                    Planned frontend deployment provider
  Render                    Planned backend deployment provider

------------------------------------------------------------------------

## Repository Structure

The repository is organized into frontend, backend, runner, workflow and
documentation areas.

``` text
CloudForge/
├── .github/
│   └── workflows/
│       └── docker-execution.yml
│
├── backend/
│   ├── app/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── templates/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   └── extensions.py
│   ├── migrations/
│   ├── tests/
│   ├── requirements.txt
│   └── run.py
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── types/
│   │   ├── App.tsx
│   │   ├── index.css
│   │   └── main.tsx
│   ├── package.json
│   └── vite.config.ts
│
├── runner/
│   └── docker_execution.py
│
├── docs/
│   ├── authentication.md
│   ├── database/
│   │   └── database-schema.md
│   ├── docker-integration.md
│   └── github-integration.md
│
├── infrastructure/
├── cli/
├── scripts/
├── tests/
├── .env.example
├── docker-compose.yml
└── README.md
```

Some directories are reserved for future work. Their presence does not
mean all planned features are implemented.

------------------------------------------------------------------------

## Documentation

Detailed implementation notes are maintained separately so the README
can remain an overview.

  -------------------------------------------------------------------------------
  Document                                    Description
  ------------------------------------------- -----------------------------------
  [Authentication                             Registration, login, OAuth,
  Architecture](docs/authentication.md)       sessions, CSRF, password recovery
                                              and frontend auth flow

  [GitHub                                     GitHub account connection,
  Integration](docs/github-integration.md)    repository access and GitHub API
                                              design

  [Docker                                     Docker execution lifecycle, runner,
  Integration](docs/docker-integration.md)    security restrictions and artifact
                                              publication

  [Database                                   Database entities, relationships,
  Schema](docs/database/database-schema.md)   constraints and indexes
  -------------------------------------------------------------------------------

------------------------------------------------------------------------

## Local Development Setup

### Prerequisites

-   Git
-   Python 3.13.x (recommended for the current backend environment)
-   Node.js 22.12 or newer
-   npm
-   PostgreSQL database

Docker Desktop is not required to run the CloudForge web frontend and
Flask backend locally. Docker execution is performed by the GitHub
Actions runner.

### 1. Clone the repository

``` powershell
git clone https://github.com/Ankit-K-Singh-0527/CloudForge.git
cd CloudForge
git switch develop
```

### 2. Configure the backend

``` powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Create a local `.env` file in `backend/` using the environment template
available for the backend, then configure the required database and
application settings.

At minimum, the backend requires:

``` env
SECRET_KEY=replace-with-a-secure-random-secret
DATABASE_URL=postgresql+psycopg://USERNAME:PASSWORD@HOST/DATABASE?sslmode=require
```

Additional settings are required for the integrations you want to use,
including Google OAuth, email delivery, GitHub OAuth and GitHub Actions
runner dispatch/OIDC configuration.

Start the backend from the `backend` directory:

``` powershell
python run.py
```

The development server is configured to listen at:

``` text
http://localhost:5000
```

### 3. Configure the frontend

Open a second terminal from the repository root:

``` powershell
cd frontend
npm ci
```

Create a local frontend environment file named `.env` and set the
backend API base URL:

``` env
VITE_API_BASE_URL=http://localhost:5000/api/v1
```

Start the frontend:

``` powershell
npm run dev
```

Vite normally serves the frontend at:

``` text
http://localhost:5173
```

### 4. Run both applications

Keep the backend and frontend terminals running. Open the frontend URL
in a browser.

The frontend uses a shared Axios instance configured with
`withCredentials: true`, so the backend must allow the local frontend
origin and credentialed requests.

------------------------------------------------------------------------

## Environment Configuration

Never commit real credentials, OAuth secrets, API tokens, database
passwords or provider access tokens.

### Backend settings

The backend configuration includes settings for:

  ----------------------------------------------------------------------------
  Setting                                  Purpose
  ---------------------------------------- -----------------------------------
  `SECRET_KEY`                             Flask secret

  `DATABASE_URL`                           PostgreSQL connection

  `FRONTEND_URL`                           Frontend base URL used by relevant
                                           flows

  `FRONTEND_ORIGINS`                       Allowed browser origins for
                                           credentialed CORS

  `GOOGLE_CLIENT_ID` /                     Google OAuth
  `GOOGLE_CLIENT_SECRET`                   

  `GOOGLE_REDIRECT_URI`                    Google OAuth callback

  `GITHUB_CLIENT_ID` /                     GitHub OAuth
  `GITHUB_CLIENT_SECRET`                   

  `GITHUB_REDIRECT_URI`                    GitHub OAuth callback

  `GITHUB_TOKEN_ENCRYPTION_KEY`            Encryption key for stored GitHub
                                           OAuth tokens

  `RESEND_API_KEY`                         Email delivery

  `MAIL_FROM`                              Sender address

  `CLOUDFORGE_RUNNER_DISPATCH_TOKEN`       Backend token used to dispatch
                                           GitHub Actions

  `CLOUDFORGE_RUNNER_REPOSITORY`           Repository containing the runner
                                           workflow

  `CLOUDFORGE_RUNNER_WORKFLOW`             Workflow filename

  `CLOUDFORGE_RUNNER_REF`                  Workflow dispatch ref

  `CLOUDFORGE_RUNNER_OIDC_AUDIENCE`        Expected OIDC audience

  `CLOUDFORGE_RUNNER_ALLOWED_REPOSITORY`   Allowed runner repository

  `CLOUDFORGE_RUNNER_ALLOWED_REF`          Allowed runner Git ref
  ----------------------------------------------------------------------------

### Frontend setting

  Variable              Purpose
  --------------------- ----------------------------
  `VITE_API_BASE_URL`   Base URL for the Flask API

### GitHub Actions variable

The runner workflow reads `CLOUDFORGE_API_URL` from GitHub Actions
repository variables. It must point to the deployed CloudForge API base
URL.

Provider secrets should be stored in the relevant provider/backend
secret configuration, not in source files.

------------------------------------------------------------------------

## Verification and Quality Checks

### Frontend

Run these commands from `frontend/`:

``` powershell
npm run lint
npm run type-check
npm run build
npm run format:check
```

### Backend

Run these commands from `backend/` with the virtual environment
activated:

``` powershell
python -m pytest -v
```

### Health endpoints

The backend exposes health checks:

``` powershell
Invoke-RestMethod http://localhost:5000/api/v1/health
Invoke-RestMethod http://localhost:5000/api/v1/health/ready
```

The readiness endpoint checks database connectivity.

------------------------------------------------------------------------

## Security Considerations

CloudForge handles user accounts, GitHub credentials, source code and
execution output. Security must be considered across all these
boundaries.

### Authentication and API security

-   Passwords are hashed with Argon2id.
-   Session tokens are stored as hashes in the database.
-   Authentication uses backend-managed sessions and HttpOnly cookies.
-   State-changing authenticated requests use CSRF validation.
-   Credentialed CORS is restricted to configured frontend origins.
-   Backend routes must enforce authorization; frontend route guards are
    not a security boundary.

### GitHub integration security

-   GitHub OAuth credentials and access tokens must not be exposed to
    the frontend.
-   Stored GitHub access tokens are encrypted by the backend.
-   Runner dispatch credentials are backend secrets.
-   GitHub Actions runner identity is verified using OIDC claims.
-   Repository paths and published artifact paths are validated.

### Docker execution security

-   Repository snapshot and output sizes are bounded.
-   Unsafe paths and symbolic links are rejected by the runner.
-   Container network access is disabled.
-   Container memory, CPU and process counts are limited.
-   The workflow and individual operations have execution time limits.
-   Temporary runner workspaces and containers are cleaned up after
    execution.

These controls are defense-in-depth, not a guarantee that arbitrary
untrusted code is harmless. Docker containers share the host kernel; the
current runner should not be described as a fully hardened hostile-code
sandbox.

### Secret handling

-   Do not commit `.env` files.
-   Do not print access tokens or secrets in logs.
-   Do not expose provider credentials in frontend code.
-   Use least-privilege provider permissions.
-   Keep deployment secrets in backend/provider secret stores.

------------------------------------------------------------------------

## Development Workflow

CloudForge uses feature branches and integrates completed work into
`develop`.

Update the development branch:

``` powershell
git switch develop
git pull origin develop
```

Create a feature branch:

``` powershell
git switch -c feature/your-feature-name
```

After implementation, run relevant checks, then commit and push:

``` powershell
git add .
git commit -m "feat: describe your change"
git push -u origin feature/your-feature-name
```

After review and verification, merge the feature branch into `develop`
and push the updated branch.

Avoid committing secrets, local environment files, virtual environments,
generated build output or unrelated changes.

------------------------------------------------------------------------

## Roadmap

  -----------------------------------------------------------------------
  Area                                Status
  ----------------------------------- -----------------------------------
  Frontend foundation and dashboard   Implemented

  Backend foundation and API          Implemented

  Authentication and session          Implemented
  management                          

  Google OAuth authentication         Implemented

  GitHub account integration          Implemented

  GitHub repository and branch access Implemented

  Docker configuration and execution  Implemented

  GitHub Actions runner and OIDC      Implemented
  authentication                      

  Docker output publication to GitHub Implemented

  Frontend execution monitoring       Implemented

  Vercel frontend deployment          Planned / remaining
  integration                         

  Render backend deployment           Planned / remaining
  integration                         

  Unified deployment status, logs and Planned
  URLs                                

  CLI workflows                       Future scope

  Broader infrastructure provisioning Future scope
  and lifecycle management            
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## Project Vision

CloudForge aims to reduce the manual work involved in taking an
application from source code to a running deployment.

The platform is being built around a unified workflow:

**Connect source → Configure → Build → Deploy → Monitor**

The goal is to let developers work with familiar tools and providers
while CloudForge coordinates the steps and presents the workflow through
one interface.

**CloudForge --- Infrastructure, orchestrated.**
