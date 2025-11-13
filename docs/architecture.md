# Architecture Overview

This document outlines the initial technical architecture for the MakeApp platform. It covers the frontend, backend, and infrastructure layers along with the primary technology choices and the reasoning behind them.

## Frontend

- **Framework**: [Next.js 14](https://nextjs.org/) using the App Router for file-system driven routing, Server Components, and built-in data fetching.
- **Language**: TypeScript for type-safety and developer productivity.
- **Styling**: Tailwind CSS for utility-first styling, rapid prototyping, and a consistent design system.
- **Runtime**: Node.js 20 (see `.tool-versions`) ensures compatibility with the latest Next.js features.
- **Build & Tooling**:
  - ESLint with the Next.js preset for linting and code quality.
  - PostCSS with Tailwind CSS and Autoprefixer for CSS processing.
- **Directory Structure**:
  - `app/` contains the App Router entrypoints (`layout.tsx`, `page.tsx`, etc.).
  - Global styling is defined in `app/globals.css`.

### Frontend Responsibilities

- Serve the user-facing web experience.
- Integrate with backend APIs via REST endpoints under `/api/*`.
- Manage client-side state (future enhancements may include Zustand or React Query depending on requirements).
- Handle authentication flows leveraging cookies or tokens issued by the backend.

## Backend

- **Framework**: [NestJS 10](https://nestjs.com/) for a modular, opinionated, and scalable server application architecture.
- **Language**: TypeScript across the entire backend codebase.
- **Database Access**: [Prisma](https://www.prisma.io/) ORM with PostgreSQL as the primary database (configurable via the `DATABASE_URL` environment variable).
- **API Surface**: RESTful HTTP endpoints with a dedicated `/health` route for basic liveness checks.
- **Configuration Management**: `@nestjs/config` loads environment variables and exposes typed configuration services.
- **Validation & Serialization**: `class-validator` and `class-transformer` enable DTO validation and transformation (ready for future modules).

### Backend Responsibilities

- Expose versioned REST APIs (prefixed with `/api`) for frontend consumption.
- Manage domain logic, data persistence, and integration with external services.
- Provide health and readiness probes for infrastructure orchestration.
- Offer a scalable foundation for features such as authentication, background jobs, and real-time updates.

## Infrastructure

- **Runtime Environment**: Node.js 20 across both frontend and backend services (defined in `.tool-versions`).
- **Package Management**: npm with lockfiles to be generated locally when dependencies are installed.
- **Environment Configuration**:
  - `.env` files are excluded from version control. A template (`backend/.env.example`) documents required variables.
  - Prisma uses the `DATABASE_URL` environment variable for database connectivity.
- **Deployment Targets**:
  - Frontend: Compatible with serverless platforms (Vercel, Netlify) or container-based deployments.
  - Backend: Deployable to container orchestration platforms (Docker, Kubernetes) or traditional VM environments.
- **Observability & Operations** (future work): integrate structured logging, metrics, and tracing via tools like OpenTelemetry, Grafana, or Logtail.

## Local Development Workflow

1. Install Node.js 20 (automatic with `asdf` via `.tool-versions` or `.nvmrc` alternative).
2. In `frontend/`, run `npm install` and `npm run dev` to start the Next.js development server on port 3000.
3. In `backend/`, run `npm install`, `npx prisma generate`, and `npm run start:dev` to boot the NestJS API server on port 3000 (adjust ports or use a proxy to avoid conflicts).
4. Update environment variables via `.env` files based on `backend/.env.example` before starting the backend server.

## Next Steps

- Add automated linting and testing workflows (GitHub Actions or similar CI).
- Containerize services with Dockerfiles and docker-compose for consistent local development.
- Implement authentication, database migrations, and domain-specific modules.
- Configure infrastructure-as-code (e.g., Terraform) when deploying to cloud environments.
