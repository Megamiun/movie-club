# movie-club

A web app that replaces a Google Sheets spreadsheet for a weekly movie club. It tracks meetings, picks, ratings, and
watchlists for one or more independent clubs.

For how the system works and the rules for changing it, see [CLAUDE.md](CLAUDE.md).

## Tech stack

| Layer          | Choice                                                  |
|----------------|---------------------------------------------------------|
| Frontend       | Vite + React + TypeScript, Material UI (`frontend/`)    |
| Backend        | Ktor (Kotlin), Gradle multi-module (`backend/`)         |
| Database       | PostgreSQL 17, Exposed ORM, Flyway migrations           |
| Auth           | Email/password (Argon2id) + JWT                         |
| Movie metadata | TMDB API, with IMDB ratings from OMDb                   |
| Poster storage | TMDB's CDN; AWS S3 (or MinIO locally) for member photos |

## Prerequisites

- **Docker** and Docker Compose. This is the easiest way to run everything.
- To run the backend and frontend outside Docker: **JDK 25** (the backend image uses the same version), **Node 22+**,
  and a PostgreSQL 17 instance (the Compose `db` service works).
- A [TMDB](https://www.themoviedb.org/settings/api) API key and read access token. Movie and series lookups need them.
  Everything else works without them.

## Quick start (Docker Compose)

```bash
cp .env.example .env
# Fill in TMDB_API_KEY and TMDB_ACCESS_TOKEN at minimum.

docker compose up --build
```

This starts four services:

| Service    | Address                   | Purpose                                            |
|------------|---------------------------|----------------------------------------------------|
| `db`       | `:5432`                   | PostgreSQL 17                                      |
| `backend`  | `:8080`                   | Ktor API. Runs Flyway migrations on startup        |
| `frontend` | `:5173`                   | The built React app, served by nginx               |
| `minio`    | `:9000` (console `:9001`) | Local S3-compatible store for member photo uploads |

Open http://localhost:5173. A fresh database has no users. Create one with the [dev-user seed](#seeding-a-dev-user),
or register through an invite token (see [docs/flows.md](docs/flows.md)).

> `VITE_API_BASE_URL` (default `http://localhost:8080`) is baked into the frontend bundle at build time, because the
> browser calls the backend directly. If you change the backend's published port or host, rebuild the frontend image
> with the matching `VITE_API_BASE_URL` build argument.

## Local development (hot reload)

Run the backend and frontend directly for hot reload. Only the database needs Docker, plus MinIO if you're testing
photo uploads.

```bash
cp .env.example .env          # then fill in TMDB_API_KEY and TMDB_ACCESS_TOKEN
docker compose up -d db
docker compose up -d minio    # only for member photo uploads
```

**Backend** (http://localhost:8080):

```bash
./gradlew :backend:run
```

The `run` task loads the root `.env` itself, so you don't need to source it into your shell.

**Frontend** (http://localhost:5173):

```bash
cd frontend
cp .env.example .env          # defaults to http://localhost:8080, matching the backend above
npm install
npm run dev
```

There is no dev-server proxy. The frontend calls the backend at `VITE_API_BASE_URL` directly.

## Configuration

Compose and the `run` task read these variables from `.env`. [.env.example](.env.example) lists them all.

| Variable                                                                        | Purpose                                                                                                                                                  |
|---------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------|
| `DATABASE_URL` / `DATABASE_USER` / `DATABASE_PASSWORD`                          | PostgreSQL connection. The defaults match the Compose `db` service.                                                                                      |
| `JWT_SECRET`                                                                    | Signing secret for auth tokens. Change it for anything beyond local development.                                                                         |
| `TMDB_API_KEY` / `TMDB_ACCESS_TOKEN`                                            | From [TMDB's API settings](https://www.themoviedb.org/settings/api). Lookups use the v4 access token (Bearer).                                           |
| `OMDB_API_KEY`                                                                  | From the [OMDb API key page](https://www.omdbapi.com/apikey.aspx) (free tier). Fetches IMDB's rating, which TMDB doesn't expose. Optional: skipped when unset. |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_REGION` / `S3_BUCKET_NAME` | S3 storage for member photos. Posters come from TMDB's CDN and don't use S3.                                                                             |
| `S3_ENDPOINT_URL` / `S3_PUBLIC_BASE_URL`                                        | Point the S3 client at local MinIO (`http://localhost:9000`). Leave unset for real AWS.                                                                  |
| `VITE_API_BASE_URL`                                                             | Backend URL baked into the frontend build. See the note under Quick start.                                                                               |

The backend reads configuration only from real environment variables. Only the Gradle `run` task and Compose read
`.env`.

## Seeding a dev user

Accounts are created only through invite tokens. Creating the first invite needs an authenticated admin, which a fresh
database doesn't have. [docs/dummy-user.sql](docs/dummy-user.sql) inserts one fully registered member directly:

```bash
PGPASSWORD=postgres psql -h localhost -U postgres -d movieclub -f docs/dummy-user.sql
```

It creates `admin@example.com` with password `hunter2`. Use the app's invite flow from there to add real members.

## Testing and checks

**Backend.** Docker must be running, because the integration tests start a real PostgreSQL through Testcontainers.

```bash
./gradlew :backend:test
./gradlew :backend:ktlintCheck    # ktlintFormat auto-fixes
```

**Frontend.** There is no automated test suite yet, so these two commands are the checks.

```bash
cd frontend
npm run build    # tsc -b, then vite build
npm run lint     # oxlint
```

## API reference and sample requests

- [docs/flows.md](docs/flows.md): the auth flow (invite, register, login) with example requests and responses.
- `docs/*.http`: runnable request collections for the IntelliJ or VS Code REST Client. They cover auth, admin, clubs,
  meetings, series, watchlist, ranking, and Wrapped.

## Deployment

CI lives in `.github/workflows/`:

- `deploy-backend.yml` and `deploy-frontend.yml` run on pull requests, and on pushes to `main` that change their own
  directory. Tests and linting run for every change. The `deploy` job runs only on `main`, and only after a reviewer
  approves the `production` GitHub Environment (Settings → Environments → add at least one required reviewer).
- `terraform.yml` runs Terraform for the AWS infrastructure. See [infra/README.md](infra/README.md) for the one-time
  bootstrap and full setup.

Authentication uses GitHub OIDC throughout. **No AWS access keys are stored in GitHub, and no GitHub Secrets are
needed.** Each workflow assumes an IAM role whose ARN is stored as a GitHub *Variable*, since an ARN isn't sensitive.

### GitHub Actions variables

Settings → Secrets and variables → Actions → Variables.

| Variable                     | Used for                                                              |
|------------------------------|-----------------------------------------------------------------------|
| `AWS_DEPLOY_ROLE_ARN`        | IAM role both deploy workflows assume via OIDC                        |
| `EC2_INSTANCE_ID`            | Backend deploy target (SSM Run Command, not SSH)                      |
| `API_BASE_URL`               | Baked into the frontend build as `VITE_API_BASE_URL`                  |
| `CLOUDFRONT_DISTRIBUTION_ID` | Invalidated after every frontend deploy                               |
| `PROJECT_NAME`               | Prefix for AWS resource names, such as the frontend bucket            |

Only needed if `terraform.yml` runs in CI:

| Variable                                              | Used for                                                                                                  |
|-------------------------------------------------------|-----------------------------------------------------------------------------------------------------------|
| `AWS_TERRAFORM_ROLE_ARN`                              | A separate IAM role with broader permissions, for `terraform plan` and `apply`                            |
| `TF_STATE_BUCKET` / `TF_STATE_REGION`                 | Terraform state bucket and region, as in your local `infra/backend.hcl`. The bucket name also scopes the CI role's S3 permissions |
| `DOMAIN_NAME` / `SSH_PUBLIC_KEY` / `SSH_ALLOWED_CIDR` | Mirror the values in `infra/terraform.tfvars`                                                             |

### Runtime secrets

The four sensitive values live only in AWS SSM Parameter Store (`SecureString`), under `/movie-club/`: `jwt_secret`,
`database_password`, `tmdb_access_token`, and `omdb_api_key`. You set them by hand, as described in
[infra/README.md](infra/README.md#one-time-bootstrap-the-secrets). Terraform only reads them. On each backend deploy,
the EC2 instance regenerates its `.env` from them. They never pass through GitHub, a `.tfvars` file, or Terraform state.

## Project structure

```
backend/            Ktor API: routing/, service/, db/ (Exposed repositories and Flyway migrations)
frontend/           Vite + React + MUI single-page app
docs/               Auth flow, .http request collections, and the dev-user seed SQL
infra/              Terraform for the AWS deployment (see infra/README.md)
.github/workflows/  CI: tests, linting, deploys (backend and frontend), and Terraform
```
