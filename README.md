# CareerPilot AI

**From Resume to Interview Ready — Your Personal AI Career Coach.**

A production-oriented full-stack platform covering resume intelligence, personalized interview question generation, an AI mock interviewer (text + voice), answer evaluation, speech and communication analytics, and a personalized career coach.

> **Current state: Phase 5 — Adaptive Text Mock Interview (live).** Auth + onboarding, resume intelligence, semantic job matching, personalized question generation and the adaptive interview room (rubric-aligned answer evaluation, difficulty pacing, weak-skill probing, session reports). Voice mode + WebSocket realtime land in a later phase (see [Module Roadmap](#module-roadmap)).

---

## 1. Architecture

```
                        ┌────────────────────────────────────────────┐
                        │               Preview Gateway              │
                        │        (single external port :3000)        │
                        └────────────────────┬───────────────────────┘
                                             │
                     ┌───────────────────────┴───────────────────────┐
                     │            Web App  ·  Next.js 16             │
                     │  port 3000 — SPA shell (13 views, hash-routed)│
                     │  + Main REST API (App Router route handlers)  │
                     │    /api/health  ·  /api/auth/*  ·  /api/...   │
                     └───────────────┬───────────────────┬───────────┘
                                     │                   │
                        ┌────────────┴───────┐   ┌───────┴────────────┐
                        │  Database (Prisma) │   │  AI Service        │
                        │  SQLite (sandbox)  │   │  FastAPI (Python)  │
                        │  16 normalized     │   │  port 8000         │
                        │  tables            │   │  NLP microservice  │
                        └────────────────────┘   └────────────────────┘
```

- **Web app** (`/`): React 19 + TypeScript + Tailwind CSS 4 + shadcn/ui + Framer Motion + Axios + Recharts. The frontend is a single-route SPA with hash-based view routing (`#/dashboard`), because the hosting platform exposes exactly one route.
- **Main backend**: Next.js Route Handlers under `src/app/api/**`, organized into the same modular packages the architecture defines (authentication, users, profiles, resumes, skills, jobs, interviews, questions, answers, evaluations, speech, career, progress, ai). DTO validation via Zod, typed error envelope, JWT security, ownership checks.
- **AI service** (`mini-services/ai-service`): independent FastAPI app on port 8000 with one router per AI capability and pydantic-validated request/response contracts. Runs behind the same gateway via `?XTransformPort=8000`.
- **Database**: Prisma ORM. SQLite in the sandbox; the schema is provider-agnostic and the normalized model set maps 1:1 to the 16 production tables (MySQL via docker-compose).

### Stack adaptation note (transparent engineering decision)

The original spec targeted React+Vite / Spring Boot / MySQL / Flyway. This build environment exposes a single port through a gateway, has no Docker daemon, no MySQL server and no Maven, and pins the app framework to Next.js 16. The architecture therefore keeps the **same domain model, module boundaries, REST contracts and JWT security design**, implemented on the available runtime. A [porting map](#porting-map-to-spring-boot--mysql) documents the 1:1 translation to Spring Boot + JPA + Flyway + MySQL for self-hosting.

---

## 2. Repository structure

```
careerpilot-ai/
├── src/
│   ├── app/
│   │   ├── layout.tsx                  # root layout, fonts, metadata
│   │   ├── page.tsx                    # single visible route → AppShell (SPA)
│   │   ├── globals.css                 # dark navy glassmorphism theme tokens
│   │   └── api/                        # ── Main REST API (route handlers) ──
│   │       └── health/route.ts         # GET /api/health (api + db + ai probe)
│   ├── components/
│   │   ├── ui/                         # shadcn/ui component library (preinstalled)
│   │   ├── layout/                     # app shell, sidebar, topbar, footer
│   │   ├── shared/                     # GlassCard, icon registry, placeholders
│   │   └── views/                      # 13 view components (dashboard active)
│   ├── stores/                         # zustand (view navigation, session state)
│   ├── hooks/                          # use-toast, use-mobile (preinstalled)
│   └── lib/
│       ├── api/                        # response envelope, AppError, zod validate
│       ├── auth/                       # password (bcryptjs), jwt (jose), session
│       ├── services/                   # per-domain DTOs + service registry + ai-client
│       ├── config.ts                   # env access with dev fallbacks
│       ├── modules.ts                  # 6 core modules registry (drives dashboard)
│       ├── navigation.ts               # view registry: 13 views, groups, hash sync
│       ├── db.ts                       # Prisma client singleton
│       └── types.ts                    # shared type contracts
├── mini-services/
│   └── ai-service/                     # ── FastAPI AI microservice ──
│       ├── app/
│       │   ├── main.py                 # FastAPI app, CORS, health, routers
│       │   ├── core/                   # settings (pydantic-settings), responses
│       │   ├── routers/                # resume, matching, questions, interview,
│       │   │                           # evaluation, speech, career
│       │   └── services/               # one independent service per AI capability
│       ├── requirements.txt
│       ├── Dockerfile
│       ├── .env.example
│       └── package.json                # bun run dev → uvicorn --reload :8000
├── prisma/
│   └── schema.prisma                   # 16 normalized tables
├── infra/
│   └── docker-compose.yml              # MySQL 8.4 + AI service + web (self-host)
├── Dockerfile                          # web production image
├── .env.example
└── README.md
```

### Backend modular packages (REST API)

| Package | Domain | Responsibility | Phase |
|---|---|---|---|
| `authentication` | auth | register, login, JWT issue/verify | 2 |
| `users` | users | account lifecycle, ownership checks | 2 |
| `profiles` | profiles | candidate profile, onboarding | 2 |
| `resumes` | resumes | upload, parsing, ATS score | 3 |
| `skills` | skills | taxonomy, candidate skill graph | 3 |
| `jobs` | jobs | job descriptions, semantic matching | 3 |
| `interviews` | interviews | sessions, lifecycle, scoring | 4–5 |
| `questions` | questions | AI generation, adaptive follow-ups | 4–5 |
| `answers` | answers | text/voice answer submission | 5 |
| `evaluations` | evaluations | structured AI evaluation | 6 |
| `speech` | speech | communication analytics | 6 |
| `career` | career | roadmaps, tasks, resources | 7 |
| `progress` | progress | metric snapshots, trends | 7 |
| `ai` | ai | bridge to FastAPI service | 3+ |

Planned endpoint contracts live in `src/lib/services/registry.ts`.

---

## 3. Running the stack

### Prerequisites

- Bun ≥ 1.3 (web app + script runner)
- Python ≥ 3.12 with pip (AI service)

### 1) Web app (Next.js, port 3000)

```bash
cp .env.example .env          # then edit values (JWT_SECRET etc.)
bun install
bun run db:push               # create/sync all 16 tables
bun run dev                   # http://localhost:3000 (hot reload, logs → dev.log)
```

### 2) AI service (FastAPI, port 8000)

```bash
cd mini-services/ai-service
cp .env.example .env          # add OPENAI_API_KEY when available (optional)
pip install -r requirements.txt
bun run dev                   # uvicorn app.main:app --reload on :8000
```

### 3) Verify

```bash
curl http://127.0.0.1:3000/api/health
# → { "status": "ok", "services": { "api": "up", "database": "up", "aiService": "up" } }

curl http://127.0.0.1:8000/health
# → { "status": "ok", "service": "careerpilot-ai", "fallbackMode": true, ... }
```

The Dashboard view (`#/dashboard`) renders the same probe live.

### Self-hosting with Docker (MySQL profile)

```bash
cp .env.example .env   # set MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, JWT_SECRET
docker compose -f infra/docker-compose.yml --env-file .env up --build
```

Then switch Prisma to MySQL: set `provider = "mysql"` in `prisma/schema.prisma`, point `DATABASE_URL` at `mysql://careerpilot:...@127.0.0.1:3306/careerpilot` and run `bun run db:migrate` (Prisma Migrate generates the equivalent of the Flyway migration set).

---

## 4. Database schema (16 tables)

`users`, `candidate_profiles`, `resumes`, `skills`, `candidate_skills`, `job_descriptions`, `resume_matches`, `interviews`, `interview_questions`, `interview_answers`, `answer_evaluations`, `speech_analytics`, `career_roadmaps`, `learning_tasks`, `learning_resources`, `progress_history`

- Enum-like values are stored as `String` (SQLite portability); JSON payloads are `String` columns with a `*Json` suffix.
- All user-owned rows cascade-delete with their owner; ownership checks are enforced at the API layer.
- Migrations: `bun run db:push` (dev sync) or `bun run db:migrate` (versioned migrations — the Flyway equivalent).

## 5. AI service contract

Base URL: `http://127.0.0.1:8000` (browser traffic goes through the gateway with `?XTransformPort=8000`).

| Method | Path | Purpose | Phase |
|---|---|---|---|
| GET | `/health` | capability probe (used by `/api/health`) | 1 |
| POST | `/ai/resume/parse` | Tika-backed structured resume parsing | 3 |
| POST | `/ai/resume/skills` | NLP skill extraction (spaCy) | 3 |
| POST | `/ai/matching/score` | semantic resume ↔ job scoring (Sentence Transformers) | 3 |
| POST | `/ai/questions/generate` | personalized question set | 4 |
| POST | `/ai/interview/next-question` | adaptive next question | 5 |
| POST | `/ai/evaluation/answer` | structured answer evaluation | 6 |
| POST | `/ai/speech/analyze` | speech/communication analytics | 6 |
| POST | `/ai/career/roadmap` | career roadmap generation | 7 |

All request bodies are pydantic-validated (invalid → `422`). Until an AI provider key is configured the service runs in **development-fallback mode**: endpoints accept and validate input, then return a structured `501 NOT_IMPLEMENTED` envelope naming the module and delivery phase. No credentials are hardcoded; the provider is configured exclusively via `.env`.

## 6. API conventions (main backend)

- Envelope: `{ "success": true, "data": ... }` or `{ "success": false, "error": { "code", "message", "details? } }`
- Errors: typed `AppError` → status + machine-readable code (`VALIDATION_ERROR` 422, `UNAUTHORIZED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `UPSTREAM_ERROR` 502, `NOT_IMPLEMENTED` 501).
- Validation: Zod schemas in `src/lib/services/*` are the single source for DTO contracts (reused client-side with react-hook-form).
- Security: JWT (HS256, `jose`) issued at `POST /api/auth/register` and `POST /api/auth/login`; delivered as an HttpOnly `cp_token` cookie (SameSite=Lax, Secure in production) and also returned in the response body for API clients. `requireAuth()` guards protected endpoints; user-owned resources are always filtered by `userId`. `POST /api/auth/logout` clears the cookie.
- `/api/health` returns the flat `HealthResponse` contract (no envelope) for infrastructure probing.

## 7. Module roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation: structure, schema, API, AI service, shell, 13 views | done |
| 2 | Authentication + Users + Profiles + Onboarding | **done** |
| 3 | Resume Intelligence + Skill extraction + Job Matching | **done** |
| 4 | Question Generator + Interview Setup | **done** |
| 5 | Mock Interviewer — adaptive text room (evaluation, pacing, weak-skill probes, session report); voice + WebSocket realtime follow | **done (text)** |
| 6 | Speech Analytics + Performance Report view (evaluations already live in the room) | planned |
| 7 | Career Coach (roadmap, tasks, resources) + Progress History | planned |

## 8. Frontend views

13 views, hash-routed inside the single exposed route (`src/app/page.tsx`):

`#/login` (active) · `#/register` (active) · `#/onboarding` (active) · `#/dashboard` (active) · `#/resume-analyzer` (active) · `#/job-matching` (active) · `#/question-generator` (active) · `#/interview-setup` (active) · `#/interview-room` (active) · `#/performance-report` · `#/speech-analytics` · `#/career-roadmap` · `#/progress-history`

Design system: deep navy background, violet/blue accents, glassmorphism cards, Framer Motion transitions, responsive (sidebar collapses to a mobile drawer), sticky footer, scrollable panels with custom scrollbars.

## 9. Porting map to Spring Boot + MySQL

| This repository | Spring Boot equivalent |
|---|---|
| `src/app/api/**` route handlers | `@RestController` per package (`auth`, `resumes`, …) |
| Zod DTO schemas | `record` DTOs + `jakarta.validation` annotations |
| `AppError` + envelope | `@RestControllerAdvice` + `ProblemDetail` |
| `lib/auth` (jose + bcryptjs) | Spring Security + `jjwt`, `BCryptPasswordEncoder` |
| Prisma models (16 tables) | JPA entities with identical columns/relations |
| `bun run db:migrate` | Flyway `V1__init.sql` generated from the same schema |
| `services/ai-client.ts` | `AiServiceClient` (`RestClient`) → same FastAPI endpoints |
| Next.js WebSocket (Phase 5) | Spring `@ServerEndpoint` / STOMP |
| `infra/docker-compose.yml` | unchanged (swap `web` image for the Spring Boot jar) |

## 10. Development rules (enforced throughout the project)

1. One module at a time; each module ends verified in the browser before the next begins.
2. Reusable components over copy-paste (`components/shared`, shadcn/ui).
3. Never hardcode credentials; every service ships a `.env.example`.
4. DTO validation, typed error envelope and ownership checks on every endpoint.
5. No mock data as a substitute for real functionality — scaffolded views are explicitly labeled with their delivery phase; when an API key is unavailable, a clearly labeled development fallback is used.
