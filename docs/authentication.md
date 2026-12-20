# CloudForge Authentication Architecture

**Document:** Authentication System Documentation  
**Project:** CloudForge  
**Backend:** Python, Flask, SQLAlchemy  
**Frontend:** React, TypeScript, Axios  
**Database:** PostgreSQL  
**Authentication methods:** Email and password, Google OAuth 2.0  
**Session strategy:** Server-side sessions using secure cookies  
**Password hashing:** Argon2id  
**CSRF protection:** HMAC-SHA256-based token validation  
**Email delivery:** Resend API  

---

## 1. Introduction

CloudForge uses a server-managed authentication architecture. The backend is responsible for verifying user credentials, managing authentication sessions, validating requests, handling password recovery, and integrating with Google OAuth.

The frontend communicates with the backend through a shared Axios instance. Authentication state is maintained through a React Context provider, while the backend remains the authority for determining whether a user has a valid session.

The system supports:

- User registration using email and password.
- User login using email and password.
- Google OAuth authentication.
- Server-side session creation and validation.
- Secure session cookies.
- CSRF protection for state-changing requests.
- User logout and session revocation.
- Password recovery through time-limited email tokens.
- Password reset and revocation of existing sessions.
- Protected frontend routes.
- Guest-only frontend routes.

## 2. Authentication Design Principles

### 2.1 Backend-authoritative authentication

The frontend does not independently establish whether a user is authenticated.

The backend validates the session cookie against the stored session record. The frontend obtains the current authentication state through `/auth/me`.

### 2.2 Separation of identity and credentials

User identity information, password credentials, and external provider identities are stored separately.

The architecture uses:

- `User`: Core account information.
- `UserCredential`: Password authentication information.
- `UserIdentity`: External authentication provider identities.
- `UserSession`: Active and historical session records.

This separation allows multiple authentication methods to be associated with the same account without mixing provider-specific information with password credentials.

### 2.3 Secure credential storage

Plaintext passwords are never stored in the database.

Passwords are hashed using Argon2id. Session tokens and password-reset tokens are also stored as SHA-256 digests rather than their original raw values.

### 2.4 Session-based authentication

CloudForge uses server-side sessions rather than storing authentication tokens in browser local storage.

The browser receives an HttpOnly session cookie. The backend uses the corresponding token to identify and validate the session.

### 2.5 Explicit account linking

Google authentication does not automatically link a Google identity to an existing email/password account.

If a Google account attempts to authenticate using an email address already associated with an existing CloudForge account, the system returns an account conflict instead of silently linking the accounts.

---

## 3. High-Level Architecture

```mermaid
flowchart TD
    A[User] --> B[React Frontend]
    B --> C[AuthProvider]
    C --> D[Axios API Client]
    D --> E[Flask Authentication Routes]

    E --> F[Authentication Services]
    F --> G[User and Credential Models]
    F --> H[Session Service]
    F --> I[CSRF Service]
    F --> J[Google Authentication Service]
    F --> K[Password Recovery Services]

    G --> L[(PostgreSQL)]
    H --> L
    I --> L
    J --> L
    K --> L

    K --> M[Email Service]
    M --> N[Resend API]
```

### Main responsibilities

| Component | Responsibility |
|---|---|
| React frontend | Authentication interface and user interaction |
| AuthProvider | Authentication state management |
| Axios API client | HTTP communication and cookie transmission |
| Authentication routes | HTTP endpoints and request handling |
| Authentication services | Registration, login and account authentication |
| Session service | Session creation, validation and revocation |
| CSRF service | CSRF token derivation and validation |
| Google authentication service | Google identity verification and account handling |
| Password recovery services | Reset-token creation and password replacement |
| Email service | Sending password recovery emails |
| PostgreSQL | Persistent user, credential, identity and session data |

## 4. Database Authentication Models

### 4.1 User Model

**File:** `backend/app/models/user.py`

The `User` model represents the primary CloudForge account.

| Field | Description |
|---|---|
| `id` | UUID account identifier |
| `email` | User email address, maximum length 320 |
| `full_name` | User's full name, maximum length 120 |
| `is_active` | Indicates whether the account is active |
| `email_verified_at` | Timestamp when the email was verified; nullable |
| `created_at` | Account creation timestamp |
| `updated_at` | Last account update timestamp |

The model maintains relationships with:

- User credentials.
- External identities.
- Authentication sessions.
- Workspace memberships.
- Created workspaces.
- Created projects.
- Audit events.
- Password-reset tokens.

Email normalization strips surrounding whitespace and converts the address to lowercase.

### 4.2 UserCredential Model

**File:** `backend/app/models/user_credential.py`

This model stores password authentication information separately from the main user record.

| Field | Description |
|---|---|
| `id` | UUID credential identifier |
| `user_id` | Unique foreign key referencing the user |
| `password_hash` | Argon2id password hash |
| `created_at` | Credential creation timestamp |
| `updated_at` | Last credential update timestamp |

A unique user relationship ensures that a user has one password credential record.

### 4.3 UserIdentity Model

**File:** `backend/app/models/user_identity.py`

This model represents external authentication identities.

| Field | Description |
|---|---|
| `id` | Identity identifier |
| `user_id` | Associated CloudForge user |
| `provider` | Authentication provider, such as `google` |
| `provider_user_id` | Stable identifier assigned by the provider |
| `provider_email` | Email returned by the provider |
| `created_at` | Identity creation timestamp |

A unique constraint is maintained on:

`(provider, provider_user_id)`

Google's stable `sub` identifier is used as the provider user ID. The email address is not used as the primary provider identity key.

### 4.4 UserSession Model

**File:** `backend/app/models/user_session.py`

This model stores server-side authentication sessions.

| Field | Description |
|---|---|
| `id` | UUID session identifier |
| `user_id` | Associated user |
| `token_hash` | SHA-256 digest of the raw session token |
| `csrf_token_hash` | SHA-256 digest of the CSRF token |
| `expires_at` | Absolute session expiration timestamp |
| `created_at` | Session creation timestamp |
| `last_seen_at` | Last recorded session activity |
| `revoked_at` | Session revocation timestamp; nullable |

The raw session token is not stored in the database.

### 4.5 Password Reset Token Model

Password recovery uses a dedicated reset-token record associated with the user.

The password-reset service stores a SHA-256 digest of the generated token instead of storing the raw token. The raw token is used in the email link and subsequently supplied to the reset endpoint.

Reset tokens have a limited lifetime and are consumed after successful use.

---

## 5. Backend Authentication Structure

The main backend authentication implementation is organized into routes, services, middleware, models, templates and configuration.

```text
backend/
└── app/
    ├── routes/
    │   └── auth.py
    ├── services/
    │   ├── auth_service.py
    │   ├── google_auth_service.py
    │   ├── session_service.py
    │   ├── csrf_service.py
    │   ├── password_service.py
    │   ├── password_reset_service.py
    │   ├── password_reset_flow_service.py
    │   ├── email_service.py
    │   ├── email_config.py
    │   └── email_template_service.py
    ├── models/
    │   ├── user.py
    │   ├── user_credential.py
    │   ├── user_identity.py
    │   ├── user_session.py
    │   └── password_reset_token.py
    ├── templates/
    │   └── emails/
    │       ├── password_reset.html
    │       └── password_reset.txt
    ├── middleware.py
    └── config.py
```

### Responsibilities of the main services

| Service | Responsibility |
|---|---|
| `auth_service.py` | Registration, password login and logout orchestration |
| `google_auth_service.py` | Google identity lookup, account creation and conflict handling |
| `session_service.py` | Session creation, validation, activity updates and revocation |
| `csrf_service.py` | CSRF token derivation, hashing and comparison |
| `password_service.py` | Password policy, hashing and verification |
| `password_reset_service.py` | Reset-token validation and password replacement |
| `password_reset_flow_service.py` | Reset request processing and email preparation |
| `email_service.py` | Communication with Resend |
| `email_config.py` | Email configuration validation |
| `email_template_service.py` | Reset URL validation and email template rendering |

---

## 6. Password Security

**File:** `backend/app/services/password_service.py`

CloudForge uses Argon2id for password hashing.

Argon2id is designed to make password guessing expensive by using configurable computational and memory resources.

### Password policy

| Rule | Requirement |
|---|---|
| Minimum length | 12 characters |
| Maximum length | 128 characters |
| Storage | Argon2id hash |
| Plaintext storage | Not permitted |

### Password hashing

The `hash_password()` function receives the plaintext password and returns its Argon2id hash.

The resulting hash is stored in `UserCredential.password_hash`.

### Password verification

The `verify_password()` function verifies a supplied password against the stored hash.

The implementation safely handles password mismatches and invalid hash conditions rather than treating them as successful authentication.

### Login security

When a user logs in:

1. The email address is normalized.
2. The user and corresponding credential are retrieved.
3. The account's active status is checked.
4. The supplied password is verified against the stored Argon2id hash.
5. Invalid credentials produce the same general error message: `Invalid email or password.`

This avoids revealing whether a particular email address has an account through different login error messages.

---

## 7. User Registration

**Endpoint:** `POST /auth/register`  
**Implementation:** `backend/app/routes/auth.py` and `backend/app/services/auth_service.py`

Registration is performed through a backend service transaction.

### Registration process

```mermaid
flowchart TD
    A[Registration Request] --> B[Validate Request Origin]
    B --> C[Validate JSON Payload]
    C --> D[Normalize Name and Email]
    D --> E[Validate Input and Password]
    E --> F[Create User]
    F --> G[Generate Argon2id Password Hash]
    G --> H[Create UserCredential]
    H --> I[Create Personal Workspace]
    I --> J[Create Owner Membership]
    J --> K[Create Audit Event]
    K --> L[Commit Transaction]
    L --> M[Create Authentication Session]
    M --> N[Return User and CSRF Token]
    N --> O[Set Session Cookie]
```

### Registration validation

- The request must contain a JSON object.
- The name must be between 1 and 120 characters.
- The email must be valid and no longer than 320 characters.
- The password must satisfy the 12–128 character policy.
- The email is normalized before account creation.

### Database transaction

Registration creates the following records:

1. `User`
2. `UserCredential`
3. Personal `Workspace`
4. Owner `WorkspaceMembership`
5. `AuditEvent`

These operations are committed atomically. If an exception occurs, the transaction is rolled back.

### Response

A successful registration returns HTTP `201` and creates an authentication session.

The response contains:

- A message.
- Public user information.
- A CSRF token.

The session cookie is also set in the response.

---

## 8. User Login

**Endpoint:** `POST /auth/login`

### Login process

```mermaid
flowchart TD
    A[Login Request] --> B[Validate Request Origin]
    B --> C[Validate JSON Payload]
    C --> D[Normalize Email]
    D --> E[Retrieve User and Credential]
    E --> F[Check Account Active]
    F --> G[Verify Argon2id Password]
    G --> H[Create Server-Side Session]
    H --> I[Derive CSRF Token]
    I --> J[Return User and CSRF Token]
    J --> K[Set HttpOnly Session Cookie]
```

If the credentials are incorrect or the account is inactive, authentication is rejected.

### Login response

A successful response contains:

```json
{
  "message": "Authentication successful",
  "user": {
    "id": "user-uuid",
    "email": "user@example.com",
    "full_name": "Example User",
    "is_active": true,
    "email_verified_at": null,
    "created_at": "timestamp"
  },
  "csrf_token": "generated-csrf-token"
}
```

The example illustrates the response structure; actual values are supplied by the backend.

---

## 9. Server-Side Session Management

**File:** `backend/app/services/session_service.py`

CloudForge uses server-side session records with random session tokens.

### 9.1 Session token generation

A session token is generated using:

`secrets.token_urlsafe(32)`

The raw token is returned to the browser through the session cookie.

The backend stores only its SHA-256 digest in the database.

### 9.2 Session lifetime

The session service defines the following limits:

| Setting | Duration |
|---|---:|
| Absolute session lifetime | 7 days |
| Idle timeout | 24 hours |
| Activity update interval | 5 minutes |

The absolute lifetime limits how long a session can exist, even if it remains active.

The idle timeout invalidates a session after a period without recorded activity.

### 9.3 Session validation

When an authenticated request arrives:

1. The backend reads the configured session cookie.
2. The raw token is hashed.
3. The corresponding session record is retrieved.
4. Revocation status is checked.
5. Absolute expiration is checked.
6. Idle timeout is checked.
7. The associated user is checked for active status.
8. Session activity is updated when the five-minute update interval has elapsed.

Invalid or expired sessions are revoked.

### 9.4 Session revocation

The session service supports:

- Revoking an individual session.
- Revoking all active sessions belonging to a user.

Individual logout uses the current session token. Password reset uses the all-sessions revocation operation.

---

## 10. Authentication Cookies

**File:** `backend/app/config.py`

CloudForge has two separate cookie configurations.

| Property | Authentication cookie | OAuth session cookie |
|---|---|---|
| Cookie name | `cloudforge_session` | `cloudforge_oauth` |
| Purpose | CloudForge authentication session | Authlib OAuth state/session handling |
| HttpOnly | True | True |
| SameSite | Lax | Lax |
| Path | `/` | `/` |
| Development Secure | False | False |
| Production Secure | True | True |

### Authentication cookie

The application authentication cookie is configured through:

- `AUTH_COOKIE_NAME`
- `AUTH_COOKIE_HTTPONLY`
- `AUTH_COOKIE_SECURE`
- `AUTH_COOKIE_SAMESITE`
- `AUTH_COOKIE_PATH`

The authentication cookie has a maximum age of 604800 seconds, equivalent to seven days.

### OAuth session cookie

The OAuth session cookie is configured separately through:

- `SESSION_COOKIE_NAME`
- `SESSION_COOKIE_HTTPONLY`
- `SESSION_COOKIE_SECURE`
- `SESSION_COOKIE_SAMESITE`
- `SESSION_COOKIE_PATH`

This cookie supports the OAuth library's session/state handling. It is distinct from the CloudForge authentication session cookie.

### Environment-specific security

In development, secure-cookie settings are disabled to support local HTTP development.

In production, both cookies use the Secure attribute.

Production configuration also requires an environment-provided `SECRET_KEY` and explicitly configured frontend origins.

---

## 11. CSRF Protection

**File:** `backend/app/services/csrf_service.py`

CloudForge uses a session-associated CSRF token to protect state-changing requests.

### 11.1 Token derivation

The CSRF token is derived using HMAC-SHA256.

The domain-separated message is:

`cloudforge:csrf:v1:{session_token}`

The session token and application secret key are used to derive the CSRF token.

The database stores only the SHA-256 hash of the CSRF token.

### 11.2 Token validation

The CSRF service:

1. Receives the supplied CSRF token.
2. Hashes the supplied value.
3. Compares it with the stored CSRF hash.
4. Uses `hmac.compare_digest()` for constant-time comparison.

### 11.3 Request method handling

The middleware defines the following safe HTTP methods:

- `GET`
- `HEAD`
- `OPTIONS`

These methods bypass CSRF validation.

Unsafe methods require a valid CSRF token.

### 11.4 CSRF request header

The frontend sends the CSRF token through:

`X-CSRF-Token`

For example, logout sends the token in this header.

### 11.5 CSRF token retrieval

**Endpoint:** `GET /auth/csrf`

This endpoint requires authentication.

It derives the expected CSRF token from the current session, verifies it against the stored hash, and returns the token to the frontend.

---

## 12. Request-Origin Validation and Authentication Middleware

**File:** `backend/app/middleware.py`

### 12.1 Origin validation

The `validate_request_origin()` function checks the request's `Origin` header against the configured `FRONTEND_ORIGINS` list.

Requests are rejected when:

- The Origin header is missing.
- The origin is not included in the trusted frontend origins.

The comparison uses the configured origin values.

### 12.2 Authentication middleware

The `require_auth` decorator protects endpoints that require an authenticated user.

It:

1. Reads the configured authentication cookie.
2. Validates the session.
3. Rejects missing or invalid sessions.
4. Attaches the validated session and user to Flask's request context.

The middleware exposes:

- `g.user_session`
- `g.current_user`
- `g.session_token`

### 12.3 CSRF middleware

The `require_csrf` decorator validates CSRF protection for unsafe methods.

It requires:

- A valid request origin.
- An `X-CSRF-Token` header.
- A valid authenticated session.
- A matching CSRF token.

---

## 13. Google OAuth 2.0 Authentication

**Files:**

- `backend/app/routes/auth.py`
- `backend/app/services/google_auth_service.py`

Google authentication uses OAuth 2.0 through the configured Google client credentials and callback URI.

### 13.1 Google login endpoint

**Endpoint:** `GET /auth/google/login`

The backend creates the OAuth authorization request and redirects the browser to Google's authorization page.

If Google OAuth is unavailable because the OAuth client is not configured, the endpoint returns HTTP `503`.

### 13.2 Google callback

**Endpoint:** `GET /auth/google/callback`

After Google completes authentication, the backend:

1. Retrieves the OAuth access token.
2. Reads the Google user information.
3. Extracts the provider's stable `sub` identifier.
4. Reads the email address and name.
5. Checks the email verification status.
6. Passes the verified identity information to the Google authentication service.
7. Creates or retrieves the corresponding CloudForge user.
8. Creates a CloudForge server-side session.
9. Sets the authentication cookie.
10. Redirects to the frontend authentication callback page.

### 13.3 Google identity handling

The Google authentication service uses the combination of:

- Provider: `google`
- Provider user ID: Google's stable `sub` value

The service first searches for an existing linked identity.

If one exists:

- The associated CloudForge user is retrieved.
- The account's active status is checked.
- The existing user is returned.

If no linked identity exists but a CloudForge user already has the same email address, the service raises `GoogleAccountConflict`.

It does not automatically link the Google identity to the existing account.

If neither identity nor account exists, the service creates:

1. A new `User`.
2. A new `UserIdentity`.
3. A personal `Workspace`.
4. An owner `WorkspaceMembership`.
5. An `AuditEvent`.

These records are committed atomically.

### 13.4 Google OAuth frontend communication

The frontend opens the Google login endpoint in a popup window.

The popup eventually reaches:

`/auth/callback?popup=true`

The callback page communicates the result to the original window using `postMessage`.

The parent window checks the message origin and message type.

On successful authentication, the frontend calls `refreshSession()` to retrieve the authenticated user and CSRF token from the backend.

The popup communicates the result and closes.

The frontend accepts the following normalized failure categories:

- `account_exists`
- `google_auth_failed`

---

## 14. Password Recovery

Password recovery is handled through a time-limited token delivered by email.

**Files:**

- `backend/app/routes/auth.py`
- `backend/app/services/password_reset_service.py`
- `backend/app/services/password_reset_flow_service.py`
- `backend/app/services/email_service.py`
- `backend/app/services/email_config.py`
- `backend/app/services/email_template_service.py`
- `backend/app/templates/emails/password_reset.html`
- `backend/app/templates/emails/password_reset.txt`

### 14.1 Password recovery request

**Endpoint:** `POST /auth/forgot-password`

The endpoint accepts a password recovery request.

The password-reset flow:

1. Normalizes the supplied email address.
2. Checks whether the account exists.
3. Checks whether the account is active.
4. Checks whether the account has a password credential.
5. Generates a reset token.
6. Stores the token's SHA-256 digest.
7. Constructs a frontend reset URL.
8. Renders the HTML and plain-text email templates.
9. Sends the email through Resend.

Invalid, nonexistent, inactive or passwordless accounts are silently ignored by the recovery flow.

### 14.2 Reset token generation

The reset service generates a cryptographically random token using:

`secrets.token_urlsafe(32)`

The raw token is not stored in the database.

Instead, the service calculates its SHA-256 digest and stores that digest in the password-reset token record.

The raw token is included in the password-reset URL sent to the user.

### 14.3 Reset token lifetime

The reset-token lifetime is:

**30 minutes**

A reset token is intended for one-time use.

When a new reset token is generated, previously unused reset tokens for the account are marked as used.

### 14.4 Password reset email

The reset URL is constructed using the configured frontend URL and the token query parameter.

Its structure is:

`{FRONTEND_URL}/reset-password?token={token}`

The email templates provide:

- A password reset link.
- A fallback URL.
- The 30-minute expiration notice.
- A one-time-use notice.
- Guidance to ignore the email if the request was not made by the recipient.
- A warning not to share the reset link.

Both HTML and plain-text email versions are provided.

### 14.5 Email delivery

The email service communicates with the Resend API.

It sends requests to:

`https://api.resend.com/emails`

The request includes:

- Sender address.
- Recipient address.
- Email subject.
- HTML content.
- Optional plain-text content.

The service uses the Resend API key for authorization and applies a 10-second request timeout.

Email configuration is read from:

- `RESEND_API_KEY`
- `MAIL_FROM`
- `FRONTEND_URL`

Missing or invalid configuration results in an email configuration error.

If email rendering or delivery fails after a reset token has been created, the flow attempts to mark that token as used so that an undelivered reset link cannot remain valid.

### 14.6 Account enumeration protection

The forgot-password endpoint always returns a generic response:

`If an account exists for that email, password reset instructions will be sent.`

It returns HTTP `200` even when the supplied email does not correspond to an eligible account.

This prevents the endpoint from revealing whether an email address is registered with CloudForge.

### 14.7 Reset password endpoint

**Endpoint:** `POST /auth/reset-password`

The reset endpoint receives:

- Reset token.
- New password.

The password-reset service performs the following operations:

1. Validates the supplied token and password input.
2. Validates the password against the 12–128 character policy.
3. Hashes the supplied token using SHA-256.
4. Searches for the corresponding reset-token record.
5. Checks whether the token has already been used.
6. Checks whether the token has expired.
7. Locks the relevant user and credential records.
8. Generates a new Argon2id password hash.
9. Updates the user's password credential.
10. Marks the reset token as used.
11. Revokes all active sessions belonging to the user.
12. Commits the database transaction.

Expired tokens are marked as used and rejected.

Invalid, expired or already-consumed tokens cannot be used to reset the password.

### 14.8 Atomic password replacement

The password update, token consumption and session revocation are performed within a database transaction.

This ensures that the password change and associated security actions are committed together.

The reset process does not simply update the password and leave existing sessions active. It also revokes the user's active sessions.

### Password recovery flow

```mermaid
flowchart TD
    A[User Requests Password Recovery] --> B[POST /auth/forgot-password]
    B --> C[Normalize Email]
    C --> D{Eligible Account?}

    D -->|No| E[Return Generic Response]
    D -->|Yes| F[Generate Random Reset Token]

    F --> G[Hash Token with SHA-256]
    G --> H[Store Token Digest]
    H --> I[Build Reset URL]
    I --> J[Render Email Templates]
    J --> K[Send Email through Resend]
    K --> L[User Opens Reset Link]

    L --> M[POST /auth/reset-password]
    M --> N[Hash Supplied Token]
    N --> O[Validate Token and Expiration]
    O --> P[Validate New Password]
    P --> Q[Generate Argon2id Hash]
    Q --> R[Update User Credential]
    R --> S[Consume Reset Token]
    S --> T[Revoke All Active Sessions]
    T --> U[Commit Transaction]
```

---

## 15. Logout

**Endpoint:** `POST /auth/logout`

Logout is protected by both authentication and CSRF middleware:

- `@require_auth`
- `@require_csrf`

### Logout process

1. The backend validates the current session.
2. The CSRF token is validated.
3. The session token is passed to the logout service.
4. The session is revoked in the database.
5. The authentication cookie is cleared.
6. A successful logout response is returned.

The backend also handles an already-invalidated session without treating it as a new successful session revocation.

The frontend clears its local authentication state after the logout request succeeds.

---

## 16. Current User and Session Restoration

### 16.1 Current user endpoint

**Endpoint:** `GET /auth/me`

This endpoint requires a valid authentication session.

It returns the public user information through the `_user_response` helper.

The response does not expose password hashes, session tokens, CSRF hashes or other internal credential data.

### 16.2 Session restoration

When the frontend starts, `AuthProvider` calls `refreshSession()`.

The process is:

1. Call `GET /auth/me`.
2. Retrieve the current user.
3. Call `GET /auth/csrf`.
4. Retrieve the CSRF token.
5. Update the frontend authentication state.

If either request fails, the frontend clears the user and CSRF token state.

This means the frontend reconstructs authentication state from the backend rather than relying on previously stored browser authentication data.

---

## 17. Backend Authentication API Reference

| Method | Endpoint | Purpose | Protection |
|---|---|---|---|
| GET | `/auth/google/login` | Begin Google OAuth | Public |
| GET | `/auth/google/callback` | Complete Google OAuth | OAuth callback |
| POST | `/auth/register` | Register account | Origin validation |
| POST | `/auth/login` | Authenticate user | Origin validation |
| POST | `/auth/forgot-password` | Request password recovery | Origin validation |
| POST | `/auth/reset-password` | Replace password using reset token | Origin validation |
| POST | `/auth/logout` | Revoke current session | Authentication + CSRF |
| GET | `/auth/me` | Retrieve current user | Authentication |
| GET | `/auth/csrf` | Retrieve current CSRF token | Authentication |

### Public user response

The backend uses a shared `_user_response` helper to expose the following fields:

| Field | Description |
|---|---|
| `id` | User UUID |
| `email` | Account email |
| `full_name` | User's full name |
| `is_active` | Account active status |
| `email_verified_at` | Email verification timestamp |
| `created_at` | Account creation timestamp |

Sensitive credential and session fields are excluded.

---

## 18. Frontend Authentication Architecture

The frontend separates authentication state, API communication, route protection and authentication UI.

```text
frontend/
└── src/
    ├── components/
    │   └── auth/
    │       ├── AuthGuard.tsx
    │       ├── GuestGuard.tsx
    │       └── GoogleAuthButton.tsx
    ├── context/
    │   └── AuthProvider.tsx
    ├── pages/
    │   └── public/
    │       └── AuthCallbackPage.tsx
    ├── services/
    │   ├── api.ts
    │   └── authService.ts
    ├── types/
    │   └── auth-types.ts
    ├── App.tsx
    └── main.tsx
```

### 18.1 Axios API client

**File:** `frontend/src/services/api.ts`

CloudForge uses a shared Axios instance for backend communication.

Configuration:

- Base URL: `VITE_API_BASE_URL`
- `withCredentials: true`
- Default `Content-Type: application/json`

The `withCredentials` setting allows browser requests to include the authentication cookie when communicating with the configured API.

### 18.2 Authentication service

**File:** `frontend/src/services/authService.ts`

The authentication service provides methods for:

- Registration.
- Login.
- Logout.
- Retrieving the current user.
- Retrieving the CSRF token.
- Requesting password recovery.
- Resetting the password.

The service communicates with the corresponding backend authentication endpoints.

### 18.3 Authentication types

**File:** `frontend/src/types/auth-types.ts`

The `AuthUser` interface represents the public user information:

| Property | Type |
|---|---|
| `id` | string |
| `email` | string |
| `full_name` | string |
| `is_active` | boolean |
| `email_verified_at` | string or null |
| `created_at` | string |

The `AuthContextType` interface defines:

- `user`
- `csrfToken`
- `isAuthenticated`
- `isLoading`
- `login()`
- `register()`
- `logout()`
- `refreshSession()`

### 18.4 AuthProvider

**File:** `frontend/src/context/AuthProvider.tsx`

The AuthProvider is the central frontend authentication state manager.

It maintains:

| State | Purpose |
|---|---|
| `user` | Current authenticated user |
| `csrfToken` | Current CSRF token |
| `isLoading` | Indicates session verification is in progress |

It exposes:

- `login()`
- `register()`
- `logout()`
- `refreshSession()`

The `isAuthenticated` property is derived from whether `user` is non-null.

The provider uses React state, callbacks and memoization to manage authentication state and context values.

### 18.5 Initial authentication restoration

The provider invokes `refreshSession()` during initialization.

The frontend therefore checks whether the browser already has a valid server-side session before deciding whether the user is authenticated.

### 18.6 Logout state handling

The frontend logout method requires a CSRF token.

It sends the logout request with the `X-CSRF-Token` header and clears the frontend user and token state only after the request succeeds.

This avoids presenting a failed backend logout as a completed logout.

---

## 19. Protected and Guest Routes

### 19.1 AuthGuard

**File:** `frontend/src/components/auth/AuthGuard.tsx`

AuthGuard protects routes that require authentication.

Its behavior:

1. Displays a loading interface while session verification is in progress.
2. Checks whether the user is authenticated.
3. Redirects unauthenticated users to `/login`.
4. Preserves the attempted location in navigation state.
5. Renders protected content when authentication succeeds.

### 19.2 GuestGuard

**File:** `frontend/src/components/auth/GuestGuard.tsx`

GuestGuard protects pages intended for unauthenticated visitors.

Its behavior:

1. Displays a loading interface while authentication is being checked.
2. Redirects authenticated users to `/dashboard`.
3. Renders the guest page when the user is unauthenticated.

### 19.3 Route organization

**File:** `frontend/src/App.tsx`

The application route structure is:

| Route | Access |
|---|---|
| `/` | Public |
| `/auth/callback` | Public OAuth callback |
| `/login` | Guest-only |
| `/register` | Guest-only |
| `/dashboard` | Protected |
| `/projects` | Protected |
| `/deployments` | Protected |
| `/settings` | Protected |
| `/profile` | Protected |
| `/home` | Redirects to `/dashboard` |
| `*` | Not found |

The protected platform routes are nested inside the authenticated application layout.

### 19.4 Application provider hierarchy

**File:** `frontend/src/main.tsx`

The application provider hierarchy is:

```text
StrictMode
└── ThemeProvider
    └── AuthProvider
        └── BrowserRouter
            └── App
```

AuthProvider wraps the router, making authentication context available throughout the application's route hierarchy.

---

## 20. Google OAuth Popup Communication

### GoogleAuthButton

**File:** `frontend/src/components/auth/GoogleAuthButton.tsx`

The Google authentication button:

1. Registers a window message listener.
2. Opens a popup window.
3. Navigates the popup to the backend Google login endpoint.
4. Receives the authentication result through `postMessage`.
5. Checks that the message origin matches the frontend's origin.
6. Calls `refreshSession()` after receiving a successful authentication message.
7. Navigates to the dashboard after the session is restored.

The message listener is cleaned up when the component unmounts.

### AuthCallbackPage

**File:** `frontend/src/pages/public/AuthCallbackPage.tsx`

The callback page handles popup and non-popup authentication flows.

For popup authentication:

- It checks whether the callback has `popup=true`.
- It handles normalized authentication errors.
- It sends the result to the opener using the frontend origin.
- It closes the popup.

For normal navigation:

- Authenticated users are redirected to the dashboard.
- Unauthenticated users are redirected to login with an appropriate error state.

---

## 21. Profile and Account Information

**File:** `frontend/src/pages/ProfilePage.tsx`

The profile page reads the current user from AuthProvider.

It displays:

- Full name.
- Email address.
- Account active status.
- Email verification status.
- Account ID.
- Account creation date.

The page is read-only.

Email verification status is determined using whether `email_verified_at` is non-null.

The profile page does not expose password hashes or other internal authentication data.

### Header logout interaction

**File:** `frontend/src/components/AppHeader.tsx`

The application header provides a profile dropdown containing the user's name, email, profile navigation and logout action.

Logout:

1. Requests confirmation through `window.confirm`.
2. Calls the AuthProvider logout method.
3. Closes the dropdown.
4. Navigates to `/login` on success.
5. Displays an error message if logout fails.

---

## 22. Environment Configuration

**File:** `backend/app/config.py`

Authentication-related configuration is loaded through environment variables.

| Variable | Purpose |
|---|---|
| `SECRET_KEY` | Application secret used by session and CSRF-related operations |
| `DATABASE_URL` | Database connection |
| `FRONTEND_URL` | Frontend base URL |
| `FRONTEND_ORIGINS` | Trusted frontend origins |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `GOOGLE_REDIRECT_URI` | Google OAuth callback URL |
| `RESEND_API_KEY` | Resend API authorization |
| `MAIL_FROM` | Password recovery email sender |

### Configuration classes

| Configuration | Purpose |
|---|---|
| `BaseConfig` | Common application configuration |
| `DevelopmentConfig` | Local development settings |
| `ProductionConfig` | Production security settings |
| `TestingConfig` | Test configuration |

### Important configuration behavior

- Development uses `AUTH_COOKIE_SECURE = False`.
- Production uses `AUTH_COOKIE_SECURE = True`.
- Production also enables the Secure setting for the OAuth session cookie.
- Production obtains `SECRET_KEY` from the environment.
- Production requires explicit frontend origins.
- The base configuration provides a localhost frontend-origin default for development.
- The default Google callback URL points to the local backend.

Production deployment must supply the correct environment-specific values rather than relying on development defaults.

---

## 23. Authentication Error Handling

The authentication routes use appropriate HTTP status codes to distinguish request failures.

| Status | Meaning |
|---|---|
| `200` | Successful operation |
| `201` | Account successfully registered |
| `400` | Invalid registration or reset request |
| `401` | Invalid credentials or unauthenticated request |
| `403` | Untrusted origin or failed CSRF validation |
| `409` | Account conflict |
| `500` | Internal service or session error |
| `503` | Google OAuth unavailable |

Password recovery deliberately returns a generic successful response for eligible and ineligible email addresses to avoid account enumeration.

---

## 24. Authentication Security Measures

The following table summarizes the security controls present in the implementation.

| Security measure | Implementation |
|---|---|
| Password hashing | Argon2id |
| Password policy | 12–128 characters |
| Session token generation | `secrets.token_urlsafe(32)` |
| Session token storage | SHA-256 digest |
| CSRF token derivation | HMAC-SHA256 |
| CSRF token storage | SHA-256 digest |
| CSRF comparison | `hmac.compare_digest()` |
| Session expiration | 7-day absolute lifetime |
| Idle timeout | 24 hours |
| Session revocation | Individual and all-user-session revocation |
| Authentication cookie | HttpOnly |
| Production cookie security | Secure enabled |
| Request-origin validation | Explicit frontend-origin allowlist |
| Password-reset token generation | `secrets.token_urlsafe(32)` |
| Password-reset token storage | SHA-256 digest |
| Password-reset expiration | 30 minutes |
| Password-reset reuse | One-time use |
| Password-reset session handling | Revoke all active user sessions |
| Account linking | Explicit Google identity matching |
| Account enumeration protection | Generic password recovery response |

---

## 25. Authentication Lifecycle Summary

### Registration

```mermaid
sequenceDiagram
    actor User
    participant Frontend
    participant Backend
    participant Database

    User->>Frontend: Submit registration details
    Frontend->>Backend: POST /auth/register
    Backend->>Backend: Validate and normalize input
    Backend->>Backend: Hash password using Argon2id
    Backend->>Database: Create user and related records
    Database-->>Backend: Transaction committed
    Backend->>Backend: Create session and CSRF token
    Backend-->>Frontend: User, CSRF token and cookie
    Frontend-->>User: Authenticated application
```

### Login and session restoration

```mermaid
sequenceDiagram
    actor User
    participant Frontend
    participant Backend
    participant Database

    User->>Frontend: Submit login details
    Frontend->>Backend: POST /auth/login
    Backend->>Database: Retrieve user and credential
    Backend->>Backend: Verify password
    Backend->>Database: Create session record
    Backend-->>Frontend: User, CSRF token and cookie

    Note over Frontend,Database: Subsequent application initialization

    Frontend->>Backend: GET /auth/me
    Backend->>Database: Validate session
    Backend-->>Frontend: Current user
    Frontend->>Backend: GET /auth/csrf
    Backend-->>Frontend: CSRF token
    Frontend->>Frontend: Restore authentication state
```

### Logout

```mermaid
sequenceDiagram
    actor User
    participant Frontend
    participant Backend
    participant Database

    User->>Frontend: Select logout
    Frontend->>Backend: POST /auth/logout
    Note over Frontend,Backend: Session cookie and CSRF header
    Backend->>Database: Revoke current session
    Backend-->>Frontend: Success response and cleared cookie
    Frontend->>Frontend: Clear user and CSRF state
    Frontend-->>User: Redirect to login
```

---

## 26. Important Architectural Distinctions

### Authentication versus authorization

Authentication establishes the identity of the user and validates the session.

Authorization determines what an authenticated user is allowed to access or modify.

AuthGuard protects frontend routes from unauthenticated access. It should not be treated as a replacement for backend authorization checks on sensitive resources.

### Cookie versus database session

The browser cookie carries the raw session token.

The database stores the token's digest and associated session information.

The cookie alone does not determine whether a session is valid. The backend checks the stored session record on authenticated requests.

### Google identity versus CloudForge user

Google provides an external identity.

CloudForge maintains its own user account and session.

A successful Google OAuth flow results in a CloudForge session, not merely a frontend indication that Google authentication succeeded.

### Password reset versus ordinary login

Password reset is a separate token-based recovery process.

It does not require the user to have an active login session. Instead, the user proves possession of a valid, unexpired reset token.

After the password is changed, active sessions are revoked.

---

## 27. Conclusion

CloudForge implements a backend-authoritative authentication architecture with server-side session management.

The system combines Argon2id password hashing, secure session cookies, session-token hashing, HMAC-based CSRF protection, origin validation, Google OAuth identity management and token-based password recovery.

The frontend uses a centralized AuthProvider, shared Axios client, authentication service and route guards to maintain a consistent authentication experience.

The separation of users, credentials, external identities and sessions provides a foundation for managing multiple authentication methods while keeping account identity and authentication mechanisms distinct.

Password recovery follows the same security-oriented design: cryptographically random tokens, hashed token storage, limited validity, one-time use, generic request responses, secure email delivery and session revocation after password replacement.