# Itqan (إتقان) — Master Engineering & Architecture Plan

> **Status:** Phase 0 Approved — Moving to Phase 1 (Foundation).  
> **Target Platform:** **إتقان (Itqan)** — Arabic-first, RTL-first online platform for learning the Holy Quran and Quranic Sciences.
> **Deviations Log:** Any deviation from this plan must be recorded in `DECISIONS.md`.

---

## 1. System Architecture

### 1.1 High-Level Stack & Runtime Boundaries

- **Framework:** Next.js (latest stable, App Router) with React 19 & TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitAny: true`).
- **Rendering Strategy:**
  - **React Server Components (RSC)** by default for public pages, catalog, course details, SEO metadata, and initial authenticated shells.
  - **Server Actions & Route Handlers** for mutations, signed URL generation, file upload authorization, payment checkouts, webhooks, and admin CRUD — always re-verifying auth, RBAC permissions, and Zod schemas server-side.
  - **TanStack Query** for interactive client state (Mushaf reader navigation/audio sync, admin data tables with optimistic updates/rollback, media library browser, quiz runner, live notifications).
- **Database, Auth, Storage & Realtime:** **Supabase**
  - **Postgres** with Row Level Security (RLS) enabled and deny-by-default on every table.
  - **Supabase Auth** (Email/Password, Magic Link, optional Google OAuth controlled via `site_settings`, email verification, password reset) with SSR cookie sessions (`@supabase/ssr`).
  - **Supabase Storage** with separated buckets:
    - `public-assets` (logos, course thumbnails, blog covers, teacher avatars — public CDN read, admin/teacher restricted write).
    - `lesson-media` (paid videos, audio, PDFs — private bucket, served strictly via short-lived signed URLs after enrollment check).
    - `recitations` (student hifz/tilawah audio submissions — private bucket, signed URL access for owning student, assigned course teacher, and admin).
    - `certificates` (generated verification PDFs — private/signed or hash-verified download).
  - **Supabase Realtime** for notifications, teacher recitation feedback updates, and live session status indicators.
- **Styling & Design System:**
  - **Tailwind CSS v4** (`@theme` tokens mapped to CSS custom properties for light/dark themes).
  - **RTL-first logical CSS** (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`).
  - **shadcn/ui** primitives restyled to the Emerald & Gold design language.
  - **Fonts (self-hosted via `next/font`):**
    - Display/Calligraphy: `Reem Kufi` / `Aref Ruqaa` (`--font-display`)
    - Arabic UI & Body: `IBM Plex Sans Arabic` (`--font-sans`)
    - Quranic Text: Self-hosted **KFGQPC Uthmani Hafs** (`--font-quran`) — strictly isolated with zero fallback font for ayah rendering.
- **i18n Architecture (`next-intl`):**
  - Arabic (`ar`) as default & primary locale; message dictionaries (`messages/ar.json`, prepared `messages/en.json`) hold all UI strings.
  - Locale-aware numeral formatting helper (`Arabic-Indic` vs `Western` digits toggled from `site_settings`).
- **Single Source of Truth for Brand & Settings:**
  - `config/site.ts` defines safe build-time fallback defaults (including placeholder name "إتقان" / "Itqan").
  - `site_settings` DB table overrides all brand fields (name, tagline, logo, favicon, color presets, social URLs, contact email/phone, payment provider selection, feature flags, maintenance mode, active numeral format).
  - Empty optional strings (social links, phone, email, logo) evaluate to `null`/empty and are **automatically omitted** from the DOM — never rendered as `#`, empty icons, or placeholder strings.
- **External Integrations (Provider-Agnostic Adapters):**
  - **Payments (`PaymentProvider` interface):** **Paymob** is the primary adapter (Egypt: cards, wallets, Fawry/Aman via HMAC-verified callbacks); **Stripe** is optional and **disabled by default** (may be unavailable for Egyptian merchants). Both sit behind `PaymentProvider`, selectable in admin settings, with webhook signature verification, idempotency keys, and replay protection. Missing keys degrade gracefully with a clear Arabic admin warning banner.
  - **Video & Media Hosting (`MediaProvider` interface):** Abstracts video/media delivery between `SupabaseStorageMediaProvider` (default for MVP: private `lesson-media` bucket with short-lived signed URLs) and external video adapters (`BunnyStreamMediaProvider` / `ExternalUnlistedProvider`) so large video libraries do not hit Supabase Storage/egress limits.
  - **Meetings (`MeetingProvider` interface):** `ExternalLinkMeetingAdapter` (Zoom / Google Meet / Jitsi URL stored securely and revealed only to booked/enrolled participants near session time), structured for future `LiveKitAdapter` / `JitsiEmbedAdapter`.
  - **Email (Custom SMTP from Day One):** Supabase built-in SMTP is heavily rate-limited and unsuitable for production; configure a dedicated custom SMTP provider (e.g., Resend / Postmark / ZeptoMail / custom SMTP via Nodemailer) from Day 1, with DB-only persistence fallback for contact messages if SMTP keys are temporarily absent.
  - **Rate Limiting Store:** Dual-mode serverless sliding-window limiter (`lib/security/rate-limit.ts`) using **Upstash Redis** as the primary store when `UPSTASH_REDIS_REST_URL` is configured, with a **Postgres sliding-window table/RPC fallback** so serverless Vercel functions share state cleanly without mandatory external infra in dev.
  - **Footer Attribution:** Public footer permanently links to `/quran-sources` and credits **Quran.com (API v4)**, **AlQuran Cloud**, **EveryAyah**, and **KFGQPC (King Fahd Glorious Quran Printing Complex)**.

### 1.2 Caching, Revalidation & Performance Strategy

- Public pages (`Home`, `Courses`, `About`, `FAQ`, `Blog`, `Pricing`, `Privacy/Terms`) use Next.js `revalidateTag` / `revalidatePath` triggered automatically by admin mutations (`site_settings`, `pages_content`, `courses`, `posts`, `faqs`, `testimonials`).
- Quran data (`surahs`, `ayahs`) is immutable reference data cached aggressively via `unstable_cache` / static tags (`quran-data`) with `Cache-Control` headers.
- Authenticated areas (`/dashboard`, `/learn`, `/teacher`, `/admin`) are dynamically rendered (`no-store`) and strictly authorization-checked per request.

---

## 2. Folder Structure

```text
/
├── .env.example
├── .github/workflows/ci.yml        # tsc, eslint, prettier, vitest, verify-quran, build, playwright
├── next.config.ts                  # CSP/HSTS headers, image optimization, next-intl plugin
├── tsconfig.json                   # strict, noUncheckedIndexedAccess, path aliases
├── vitest.config.ts
├── playwright.config.ts
├── PLAN.md
├── DECISIONS.md                    # Architectural deviations & decision log
├── README.md
├── data/
│   └── quran-manifest.json         # Committed SHA-256 checksum manifest (normalized Quran text)
├── docs/
│   └── admin-guide-ar.md           # Arabic admin user guide + troubleshooting
├── messages/
│   ├── ar.json                     # Primary Arabic UI dictionary
│   └── en.json                     # Structural parity for future English toggle
├── public/
│   ├── fonts/                      # Self-hosted KFGQPC Uthmani Hafs, Reem Kufi, IBM Plex Sans Arabic
│   └── patterns/                   # Static fallback SVG assets if needed
├── scripts/
│   ├── import-quran.ts             # Imports Quran.com v4 + AlQuran Cloud cross-check + EveryAyah audio + sample report
│   ├── verify-quran.ts             # Hard gate: 114 surahs, 6236 ayahs, 604 pages, 30 juz, manifest & DB check
│   └── seed-demo.ts                # Clearly labeled "محتوى تجريبي" seed script (removable via admin)
├── supabase/
│   ├── config.toml
│   └── migrations/
│       ├── 0001_extensions_and_enums.sql
│       ├── 0002_rbac_and_profiles.sql
│       ├── 0003_site_settings_and_cms.sql
│       ├── 0004_quran_core_tables.sql
│       ├── 0005_learning_courses_quizzes.sql
│       ├── 0006_hifz_live_certificates.sql
│       ├── 0007_commerce_media_audit.sql
│       ├── 0008_rls_policies.sql
│       └── 0009_functions_and_triggers.sql
└── src/
    ├── app/
    │   ├── layout.tsx              # Root RTL layout, fonts, theme anti-FOUC script, Lenis/Motion providers
    │   ├── globals.css             # Tailwind v4 @theme, CSS variables, grain, Quran font isolation
    │   ├── not-found.tsx           # Branded 404
    │   ├── error.tsx               # Branded error boundary
    │   ├── sitemap.ts
    │   ├── robots.ts
    │   ├── (public)/
    │   │   ├── page.tsx            # Home scroll story
    │   │   ├── courses/
    │   │   │   ├── page.tsx        # Catalog + filters
    │   │   │   └── [slug]/page.tsx # Course detail
    │   │   ├── teachers/page.tsx
    │   │   ├── live-sessions/page.tsx
    │   │   ├── pricing/page.tsx
    │   │   ├── about/page.tsx
    │   │   ├── contact/page.tsx
    │   │   ├── blog/
    │   │   │   ├── page.tsx
    │   │   │   └── [slug]/page.tsx
    │   │   ├── faq/page.tsx
    │   │   ├── privacy/page.tsx
    │   │   ├── terms/page.tsx
    │   │   ├── quran-sources/page.tsx # Quran data & audio attribution page
    │   │   └── verify/[code]/page.tsx # Public certificate QR verification
    │   ├── (auth)/
    │   │   ├── login/page.tsx
    │   │   ├── register/page.tsx
    │   │   ├── forgot-password/page.tsx
    │   │   ├── reset-password/page.tsx
    │   │   └── auth/callback/route.ts
    │   ├── (student)/
    │   │   ├── dashboard/page.tsx
    │   │   ├── mushaf/page.tsx     # Full Mushaf reader (surah/page, tajweed, audio sync, hifz repeat)
    │   │   ├── learn/[courseSlug]/[lessonId]/page.tsx
    │   │   ├── hifz/page.tsx       # Hifz tracker & recitation upload
    │   │   ├── sessions/page.tsx   # Booked live sessions & recordings
    │   │   ├── certificates/page.tsx
    │   │   ├── notifications/page.tsx
    │   │   ├── orders/page.tsx
    │   │   └── profile/page.tsx    # Settings, favorites, GDPR export/delete
    │   ├── (teacher)/
    │   │   └── teacher/
    │   │       ├── page.tsx        # Teacher overview & earnings
    │   │       ├── courses/page.tsx
    │   │       ├── courses/[id]/page.tsx
    │   │       ├── sessions/page.tsx
    │   │       ├── recitations/page.tsx # Review student audio submissions
    │   │       └── students/page.tsx
    │   ├── (admin)/
    │   │   └── admin/
    │   │       ├── layout.tsx      # Admin sidebar, global search, ⌘K command palette, impersonation banner
    │   │       ├── page.tsx        # Analytics overview
    │   │       ├── courses/page.tsx
    │   │       ├── tracks/page.tsx
    │   │       ├── quizzes/page.tsx
    │   │       ├── sessions/page.tsx
    │   │       ├── content/page.tsx     # Site content editor (live preview)
    │   │       ├── blog/page.tsx
    │   │       ├── faq/page.tsx
    │   │       ├── testimonials/page.tsx
    │   │       ├── media/page.tsx       # Bulk upload, folders, usage check, safe delete
    │   │       ├── users/page.tsx       # Users, roles, RBAC editor, impersonation
    │   │       ├── commerce/page.tsx    # Orders, payments, coupons, pricing plans, manual grants
    │   │       ├── communication/page.tsx # Contact inbox, announcements, email templates
    │   │       ├── settings/page.tsx    # Site settings, SMTP, payment keys, maintenance, demo cleanup
    │   │       ├── trash/page.tsx       # Soft-deleted items restore / permanent purge
    │   │       └── audit-log/page.tsx
    │   └── api/
    │       ├── health/route.ts
    │       ├── quran/              # Read-only cached ayah/surah/page endpoints
    │       ├── media/sign/route.ts # Short-lived signed URLs + upload authorization
    │       ├── payments/
    │       │   ├── checkout/route.ts
    │       │   └── webhooks/
    │       │       ├── paymob/route.ts
    │       │       └── stripe/route.ts
    │       ├── certificates/[id]/pdf/route.ts
    │       └── account/export/route.ts
    ├── config/
    │   ├── env.ts                  # Zod-validated server & public env schemas
    │   └── site.ts                 # Fallback site constants (never leaks dead links)
    ├── lib/
    │   ├── motion.ts               # Centralized easing, durations, variants, reduced-motion helpers
    │   ├── supabase/
    │   │   ├── client.ts
    │   │   ├── server.ts
    │   │   ├── admin.ts            # Service-role client (server-only import guard!)
    │   │   └── types.ts            # Generated Database types
    │   ├── auth/
    │   │   ├── session.ts
    │   │   └── rbac.ts             # Permission check helpers (UI + server enforcement)
    │   ├── payments/
    │   │   ├── types.ts            # PaymentProvider interface
    │   │   ├── paymob.ts
    │   │   ├── stripe.ts
    │   │   └── factory.ts
    │   ├── meetings/
    │   │   ├── types.ts            # MeetingProvider interface
    │   │   └── external-link.ts
    │   ├── media/
    │   │   ├── types.ts            # MediaProvider interface (Supabase Storage vs Bunny/External)
    │   │   ├── supabase-storage.ts
    │   │   └── factory.ts
    │   ├── quran/
    │   │   ├── normalization.ts    # Canonical Unicode normalization for checksums & cross-check
    │   │   └── tajweed-parser.ts   # Strict AST/React-node Tajweed markup parser (no raw HTML)
    │   ├── security/
    │   │   ├── sanitize.ts         # Allowlist HTML sanitizer
    │   │   ├── rate-limit.ts       # Sliding-window rate limiter (Upstash + Postgres fallback)
    │   │   └── file-validation.ts  # Magic-byte + MIME + size validation
    │   ├── audit.ts                # Structured audit_log writer (before/after diffs)
    │   ├── numerals.ts             # Arabic-Indic / Western formatter
    │   └── utils.ts
    ├── features/                   # Feature-sliced UI + actions + Zod schemas
    │   ├── quran/                  # MushafReader, TajweedRenderer, AyahPicker, AudioSyncPlayer
    │   ├── home/                   # HeroCalligraphy, GeometricParallax, LearningPathHorizontal, StudyTracks
    │   ├── courses/                # CourseCatalog, LessonPlayer, QuizRunner, ProgressRings
    │   ├── hifz/                   # HifzTracker, RecitationRecorder
    │   ├── live-sessions/          # SessionCalendar, BookingButton
    │   ├── certificates/           # PdfGenerator, QrVerifier
    │   └── admin/                  # CommandPalette, MediaLibrary, ContentEditor, RbacMatrix, TrashTable
    └── components/
        ├── ui/                     # Restyled shadcn primitives
        ├── layout/                 # Navbar, Footer, ThemeToggle, MobileNav, PageTransition
        └── shared/                 # AyahMedallion, GoldHairline, CursorSpotlight, ErrorState, EmptyState
```

---

## 3. Full Database Schema & RLS Policy Outline

> **Global Schema Conventions:**
>
> - Primary keys: `uuid DEFAULT gen_random_uuid()` (except canonical `surahs.number` `smallint` and `ayahs` composite/serial `id`).
> - Standard lifecycle columns on mutable domain tables: `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()` (maintained by trigger), `deleted_at timestamptz NULL` (soft delete).
> - **RLS enabled on ALL tables** with default deny (no permissive `USING (true)` on private tables).
> - Helper SQL functions (`SECURITY DEFINER`, `SET search_path = public`):
>   - `auth_has_permission(perm_key text) RETURNS boolean`
>   - `auth_is_role(role_slug text) RETURNS boolean`
>   - `auth_is_enrolled(p_course_id uuid) RETURNS boolean`
>   - `auth_teaches_course(p_course_id uuid) RETURNS boolean`

### 3.1 Core Identity & RBAC

| Table              | Key Columns                                                                                                                                                                                                                                                                                                                                                                     | Indexes & FKs                               | RLS Policy Summary                                                                                                                                                                                                 |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roles`            | `id (pk)`, `slug (unique)`, `name_ar`, `name_en`, `description`, `is_system`, `created_at`, `updated_at`, `deleted_at`                                                                                                                                                                                                                                                          | `idx_roles_slug`                            | Read: authenticated; Write: `super_admin` or `roles.manage` (cannot delete system roles).                                                                                                                          |
| `permissions`      | `id (pk)`, `key (unique)` (e.g. `courses.write`, `users.impersonate`), `module`, `label_ar`, `created_at`                                                                                                                                                                                                                                                                       | `idx_permissions_module`                    | Read: authenticated; Write: `super_admin` only.                                                                                                                                                                    |
| `role_permissions` | `role_id (fk -> roles CASCADE)`, `permission_id (fk -> permissions CASCADE)`, PK `(role_id, permission_id)`                                                                                                                                                                                                                                                                     | —                                           | Read: authenticated; Write: `super_admin` or `roles.manage`.                                                                                                                                                       |
| `profiles`         | `id (pk, fk -> auth.users CASCADE)`, `full_name`, `avatar_media_id (fk -> media_assets SET NULL)`, `bio_ar`, `role_id (fk -> roles RESTRICT)`, `is_teacher`, `teacher_title_ar`, `teacher_specialties (text[])`, `is_suspended`, `daily_goal_minutes`, `streak_count`, `last_active_date`, `preferred_locale`, `preferred_reciter_id`, `created_at`, `updated_at`, `deleted_at` | `idx_profiles_role`, `idx_profiles_teacher` | Public: read non-suspended teacher display fields via safe view `public_teachers_view`; Self: read/update own safe columns (role_id & is_suspended blocked via trigger/policy); Admin: `users.read`/`users.write`. |

### 3.2 Site Settings & CMS

| Table           | Key Columns                                                                                                                                                                                                                                                                                                                                                                                                                  | Indexes & FKs                                | RLS Policy Summary                                                      |
| :-------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------- | :---------------------------------------------------------------------- |
| `site_settings` | `id (pk, singleton check)`, `platform_name_ar`, `platform_name_en`, `tagline_ar`, `logo_light_media_id`, `logo_dark_media_id`, `favicon_media_id`, `color_preset`, `social_links (jsonb)`, `contact_email`, `contact_phone`, `smtp_config (jsonb, encrypted/masked)`, `payment_provider`, `payment_config_status (jsonb)`, `feature_toggles (jsonb)`, `maintenance_mode (bool)`, `default_locale`, `numeral_style ('western' | 'arabic_indic')`, `updated_by`, `updated_at` | —                                                                       | Public read via safe column projection/view (excludes `smtp_config` and private keys); Admin (`settings.write`) full update. |
| `pages_content` | `id (pk)`, `page_key (unique: home, about, privacy, terms, etc.)`, `section_key`, `content (jsonb)`, `seo_title_ar`, `seo_description_ar`, `og_image_media_id`, `status ('draft'                                                                                                                                                                                                                                             | 'published'                                  | 'scheduled')`, `published_at`, `created_at`, `updated_at`, `deleted_at` | `unique (page_key, section_key)`                                                                                             | Public: read where `status='published'` and `deleted_at IS NULL`; Admin (`cms.write`): full CRUD. |
| `posts`         | `id (pk)`, `slug (unique)`, `title_ar`, `excerpt_ar`, `body_html`, `ayah_refs (jsonb)`, `cover_media_id`, `author_id (fk -> profiles)`, `tags (text[])`, `seo_title_ar`, `seo_description_ar`, `status`, `published_at`, `is_demo`, `created_at`, `updated_at`, `deleted_at`                                                                                                                                                 | `idx_posts_slug`, `idx_posts_status_pub`     | Public: read published & non-deleted; Admin (`blog.write`): full CRUD.  |
| `faqs`          | `id (pk)`, `question_ar`, `answer_ar`, `category`, `sort_order`, `status`, `is_demo`, `created_at`, `updated_at`, `deleted_at`                                                                                                                                                                                                                                                                                               | `idx_faqs_sort`                              | Public: read published & non-deleted; Admin (`cms.write`): CRUD.        |
| `testimonials`  | `id (pk)`, `author_name_ar`, `author_role_ar`, `quote_ar`, `rating (1..5)`, `avatar_media_id`, `course_id (fk -> courses SET NULL)`, `sort_order`, `status`, `is_demo`, `created_at`, `updated_at`, `deleted_at`                                                                                                                                                                                                             | —                                            | Public: read published & non-deleted; Admin (`cms.write`): CRUD.        |

### 3.3 Verified Quran Data Tables (Immutable Reference Data)

> **Strict Rule:** All four Quran tables (`surahs`, `ayahs`, `reciters`, `ayah_audio`) are **read-only for everyone except the service role** (`anon`, `authenticated`, `teacher`, `admin`, and `super_admin` have `SELECT` only via RLS; `INSERT`/`UPDATE`/`DELETE` are blocked by RLS and never exposed in the admin UI).

| Table        | Key Columns                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Indexes & FKs                                                                                     | RLS Policy Summary                                                                                                           |
| :----------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------- |
| `surahs`     | `number (pk smallint 1..114)`, `name_ar`, `name_uthmani`, `name_en`, `revelation_place ('makkah'                                                                                                                                                                                                                                                                                                                                                                                   | 'madinah')`, `ayah_count (smallint)`, `bismillah_pre (bool)`, `page_start`, `page_end`            | —                                                                                                                            | Read-only (`SELECT` for `anon`, `authenticated`); all writes restricted to `service_role` import script only. |
| `ayahs`      | `id (pk integer 1..6236)`, `surah_number (fk -> surahs)`, `ayah_number (smallint)`, `verse_key (unique text '1:1')`, `text_uthmani (text NOT NULL)`, `text_uthmani_tajweed (text NOT NULL)`, `text_imlaei_simple (text NOT NULL)`, `juz (smallint 1..30)`, `hizb (smallint 1..60)`, `rub_el_hizb (smallint)`, `page (smallint 1..604)`, `sajdah (text NULL)`, `words_meta (jsonb NULL)` (includes `position`, `text_uthmani`, `line_number`, `page_number` for Madani page layout) | `unique (surah_number, ayah_number)`, `idx_ayahs_page`, `idx_ayahs_juz`, `GIN text_imlaei_simple` | Read-only (`SELECT` for `anon`, `authenticated`); all writes restricted to `service_role` import script only.                |
| `reciters`   | `id (pk)`, `slug (unique)`, `name_ar`, `style_ar` (Murattal/Mujawwad), `source_provider`, `source_id`, `audio_base_url`, `supports_word_sync (bool)`, `is_active`, `sort_order`                                                                                                                                                                                                                                                                                                    | —                                                                                                 | Read-only (`SELECT` active rows for `anon`, `authenticated`); all writes restricted to `service_role` (no admin UI editing). |
| `ayah_audio` | `id (pk)`, `reciter_id (fk -> reciters CASCADE)`, `ayah_id (fk -> ayahs CASCADE)`, `audio_url (text NOT NULL)`, `duration_ms (int)`, `segments (jsonb NULL)` (word-level `[word_idx, start_ms, end_ms]` timestamps when `reciters.supports_word_sync = true`)                                                                                                                                                                                                                      | `unique (reciter_id, ayah_id)`                                                                    | Read-only (`SELECT` for `anon`, `authenticated`); all writes restricted to `service_role` import script only.                |

### 3.4 Learning, Courses, Lessons & Quizzes

| Table              | Key Columns                                                                                                                                                                                                                                                                                       | Indexes & FKs                 | RLS Policy Summary                                                                                                                                   |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tracks`           | `id (pk)`, `slug (unique)`, `title_ar`, `subtitle_ar`, `description_ar`, `icon_name`, `accent_token`, `sort_order`, `status`, `is_demo`, `created_at`, `updated_at`, `deleted_at`                                                                                                                 | `idx_tracks_sort`             | Public: read published; Admin (`courses.write`): CRUD.                                                                                               |
| `courses`          | `id (pk)`, `track_id (fk -> tracks RESTRICT)`, `teacher_id (fk -> profiles RESTRICT)`, `slug (unique)`, `title_ar`, `subtitle_ar`, `description_html`, `level ('beginner'                                                                                                                         | 'intermediate'                | 'advanced'                                                                                                                                           | 'all')`, `price_cents (int)`, `currency ('EGP'                                                                                                                                                                                                                 | 'USD')`, `is_free (bool)`, `thumbnail_media_id`, `promo_video_media_id`, `estimated_hours`, `status ('draft'                                                     | 'published'                                                                                                                                                                                                                                                                                      | 'scheduled')`, `published_at`, `is_featured`, `is_demo`, `seo_title_ar`, `seo_description_ar`, `created_at`, `updated_at`, `deleted_at` | `idx_courses_track`, `idx_courses_teacher`, `idx_courses_slug` | Public: read `published` non-deleted metadata; Teacher: CRUD own courses (`teacher_id = auth.uid()`); Admin (`courses.write`): full CRUD. |
| `modules`          | `id (pk)`, `course_id (fk -> courses CASCADE)`, `title_ar`, `description_ar`, `sort_order`, `created_at`, `updated_at`, `deleted_at`                                                                                                                                                              | `idx_modules_course_sort`     | Public: read for published courses; Teacher (course owner) & Admin: CRUD.                                                                            |
| `lessons`          | `id (pk)`, `module_id (fk -> modules CASCADE)`, `course_id (fk -> courses CASCADE)`, `title_ar`, `lesson_type ('video'                                                                                                                                                                            | 'audio'                       | 'article'                                                                                                                                            | 'quiz')`, `content_html`, `ayah_refs (jsonb)`(array of`{surah, from_ayah, to_ayah}`), `video_media_id`, `external_video_url`, `audio_media_id`, `duration_seconds`, `is_free_preview (bool)`, `sort_order`, `status`, `created_at`, `updated_at`, `deleted_at` | `idx_lessons_module_sort`, `idx_lessons_course`                                                                                                                  | **Strict Paywall:** Public reads metadata (`title_ar`, `duration_seconds`, `is_free_preview`) + full content ONLY if `is_free_preview = true`; Full lesson content/media IDs ONLY if `auth_is_enrolled(course_id)` OR `auth_teaches_course(course_id)` OR `auth_has_permission('courses.read')`. |
| `lesson_resources` | `id (pk)`, `lesson_id (fk -> lessons CASCADE)`, `title_ar`, `media_id (fk -> media_assets RESTRICT)`, `sort_order`, `created_at`, `deleted_at`                                                                                                                                                    | `idx_resources_lesson`        | Same paywall as `lessons`.                                                                                                                           |
| `quizzes`          | `id (pk)`, `course_id (fk -> courses CASCADE)`, `lesson_id (fk -> lessons SET NULL)`, `title_ar`, `description_ar`, `pass_percentage (smallint)`, `max_attempts (smallint NULL)`, `time_limit_minutes (int NULL)`, `shuffle_questions (bool)`, `status`, `created_at`, `updated_at`, `deleted_at` | `idx_quizzes_course`          | Enrolled student, owning teacher, or admin (`quizzes.read`).                                                                                         |
| `questions`        | `id (pk)`, `quiz_id (fk -> quizzes CASCADE)`, `question_type ('mcq'                                                                                                                                                                                                                               | 'true_false'                  | 'ordering'                                                                                                                                           | 'fill_blank'                                                                                                                                                                                                                                                   | 'audio')`, `prompt_ar`, `ayah_ref (jsonb NULL)`, `audio_media_id`, `explanation_ar`, `points (smallint)`, `sort_order`, `created_at`, `updated_at`, `deleted_at` | `idx_questions_quiz`                                                                                                                                                                                                                                                                             | Enrolled student (read without `is_correct` answers leaked prematurely via view/RPC), Teacher/Admin full CRUD.                          |
| `options`          | `id (pk)`, `question_id (fk -> questions CASCADE)`, `label_ar`, `is_correct (bool)`, `correct_order (smallint NULL)`, `blank_answer (text NULL)`, `sort_order`                                                                                                                                    | `idx_options_question`        | **Security:** Students read option labels only via safe view/RPC during active attempt; grading runs via server action/RPC; Teacher/Admin full CRUD. |
| `attempts`         | `id (pk)`, `quiz_id (fk -> quizzes CASCADE)`, `user_id (fk -> profiles CASCADE)`, `answers (jsonb)`, `score_percentage (numeric)`, `passed (bool)`, `started_at`, `submitted_at`                                                                                                                  | `idx_attempts_user_quiz`      | Student: read/insert own; Teacher: read for own courses; Admin: read all.                                                                            |
| `enrollments`      | `id (pk)`, `user_id (fk -> profiles CASCADE)`, `course_id (fk -> courses CASCADE)`, `order_id (fk -> orders SET NULL)`, `source ('purchase'                                                                                                                                                       | 'free'                        | 'manual_grant')`, `status ('active'                                                                                                                  | 'revoked'                                                                                                                                                                                                                                                      | 'expired')`, `enrolled_at`, `expires_at`, `created_at`, `updated_at`, `deleted_at`                                                                               | `unique (user_id, course_id)`                                                                                                                                                                                                                                                                    | Student: read own; Teacher: read enrollments of own courses; Admin (`enrollments.write`): full CRUD.                                    |
| `progress`         | `id (pk)`, `user_id (fk -> profiles CASCADE)`, `course_id (fk -> courses CASCADE)`, `lesson_id (fk -> lessons CASCADE)`, `watched_seconds (int)`, `completed (bool)`, `completed_at`, `updated_at`                                                                                                | `unique (user_id, lesson_id)` | Student: read/upsert own if enrolled; Teacher: read own courses; Admin: read all.                                                                    |
| `bookmarks`        | `id (pk)`, `user_id (fk -> profiles CASCADE)`, `target_type ('lesson'                                                                                                                                                                                                                             | 'course'                      | 'ayah'                                                                                                                                               | 'mushaf_page')`, `lesson_id`, `course_id`, `surah_number`, `ayah_number`, `mushaf_page`, `label_ar`, `created_at`                                                                                                                                              | `idx_bookmarks_user`                                                                                                                                             | Strict owner (`user_id = auth.uid()`) CRUD.                                                                                                                                                                                                                                                      |
| `notes`            | `id (pk)`, `user_id (fk -> profiles CASCADE)`, `lesson_id (fk -> lessons CASCADE NULL)`, `ayah_id (fk -> ayahs NULL)`, `body_text`, `created_at`, `updated_at`, `deleted_at`                                                                                                                      | `idx_notes_user`              | Strict owner (`user_id = auth.uid()`) CRUD.                                                                                                          |

### 3.5 Hifz, Live Sessions & Certificates

| Table                    | Key Columns                                                                                                                                                                                                                                                                                                                 | Indexes & FKs                                                                                                       | RLS Policy Summary                                                                                                                           |
| :----------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `hifz_assignments`       | `id (pk)`, `student_id (fk -> profiles CASCADE)`, `teacher_id (fk -> profiles RESTRICT)`, `course_id (fk -> courses SET NULL)`, `assignment_type ('hifz'                                                                                                                                                                    | 'murajaah')`, `from_surah`, `from_ayah`, `to_surah`, `to_ayah`, `due_date`, `next_review_date`, `status ('assigned' | 'submitted'                                                                                                                                  | 'approved'                                                         | 'needs_revision')`, `teacher_notes`, `created_at`, `updated_at`, `deleted_at`                 | `idx_hifz_student`, `idx_hifz_teacher`                                                                                                                          | Student: read own; Teacher: CRUD own assigned students; Admin: full CRUD. |
| `recitation_submissions` | `id (pk)`, `assignment_id (fk -> hifz_assignments CASCADE NULL)`, `student_id (fk -> profiles CASCADE)`, `teacher_id (fk -> profiles RESTRICT)`, `surah_number`, `from_ayah`, `to_ayah`, `audio_media_id (fk -> media_assets RESTRICT)`, `student_notes`, `teacher_feedback`, `rating (smallint NULL)`, `status ('pending'  | 'reviewed'                                                                                                          | 'approved'                                                                                                                                   | 'retry')`, `reviewed_at`, `created_at`, `updated_at`, `deleted_at` | `idx_recit_student`, `idx_recit_teacher_status`                                               | Student: read/insert own; Teacher: read & review submissions assigned to them; Admin: full CRUD.                                                                |
| `live_sessions`          | `id (pk)`, `course_id (fk -> courses SET NULL)`, `teacher_id (fk -> profiles RESTRICT)`, `title_ar`, `description_ar`, `starts_at`, `ends_at`, `max_capacity`, `meeting_provider ('external_link')`, `meeting_url_encrypted` (masked from unbooked), `recording_media_id`, `is_public_preview (bool)`, `status ('scheduled' | 'live'                                                                                                              | 'completed'                                                                                                                                  | 'cancelled')`, `is_demo`, `created_at`, `updated_at`, `deleted_at` | `idx_sessions_starts`, `idx_sessions_teacher`                                                 | Public: read schedule metadata (`meeting_url_encrypted` excluded); Meeting URL returned only to booked/enrolled users via server RPC/route; Teacher/Admin CRUD. |
| `bookings`               | `id (pk)`, `session_id (fk -> live_sessions CASCADE)`, `user_id (fk -> profiles CASCADE)`, `status ('confirmed'                                                                                                                                                                                                             | 'cancelled'                                                                                                         | 'attended')`, `reminded_at`, `created_at`, `updated_at`                                                                                      | `unique (session_id, user_id)`                                     | Student: read/insert/cancel own; Teacher: read/mark attendance for own sessions; Admin: CRUD. |
| `certificates`           | `id (pk)`, `verification_code (unique text)`, `user_id (fk -> profiles CASCADE)`, `course_id (fk -> courses RESTRICT)`, `student_name_snapshot`, `course_title_snapshot`, `issued_at`, `pdf_media_id`, `revoked_at`, `created_at`                                                                                           | `idx_cert_code`, `unique (user_id, course_id)`                                                                      | Student: read own; Public verification lookup only via RPC `verify_certificate(code)` returning limited non-PII fields; Admin: issue/revoke. |

### 3.6 Commerce, Media, Communication & Audit

| Table              | Key Columns                                                                                                                                                                                                                                                                      | Indexes & FKs                                                                                                                                                       | RLS Policy Summary                                                                                                                                                                                                        |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pricing_plans`    | `id (pk)`, `slug (unique)`, `name_ar`, `description_ar`, `price_cents`, `currency`, `billing_period ('one_time'                                                                                                                                                                  | 'monthly'                                                                                                                                                           | 'yearly')`, `features (jsonb)`, `included_course_ids (uuid[])`, `is_highlighted`, `sort_order`, `status`, `is_demo`, `created_at`, `updated_at`, `deleted_at`                                                             | —                                                                                            | Public: read published; Admin (`commerce.write`): CRUD. |
| `coupons`          | `id (pk)`, `code (unique uppercase)`, `discount_type ('percent'                                                                                                                                                                                                                  | 'fixed')`, `discount_value`, `max_uses`, `used_count`, `valid_from`, `valid_until`, `course_id (NULL = all)`, `is_active`, `created_at`, `updated_at`, `deleted_at` | `idx_coupons_code`                                                                                                                                                                                                        | Server-only validation RPC (`validate_coupon`) for students; Admin (`commerce.write`): CRUD. |
| `orders`           | `id (pk)`, `order_number (unique)`, `user_id (fk -> profiles RESTRICT)`, `course_id (fk -> courses SET NULL)`, `plan_id (fk -> pricing_plans SET NULL)`, `coupon_id (fk -> coupons SET NULL)`, `subtotal_cents`, `discount_cents`, `total_cents`, `currency`, `status ('pending' | 'paid'                                                                                                                                                              | 'failed'                                                                                                                                                                                                                  | 'refunded'                                                                                   | 'cancelled')`, `created_at`, `updated_at`               | `idx_orders_user`, `idx_orders_status`                                                                | Student: read own; Admin (`commerce.read`): read/update; Created strictly via server checkout route. |
| `payments`         | `id (pk)`, `order_id (fk -> orders CASCADE)`, `provider ('paymob'                                                                                                                                                                                                                | 'stripe'                                                                                                                                                            | 'free')`, `provider_payment_id`, `idempotency_key (unique)`, `amount_cents`, `currency`, `status ('initiated'                                                                                                             | 'succeeded'                                                                                  | 'failed'                                                | 'refunded')`, `raw_webhook_payload (jsonb)`, `created_at`, `updated_at`                               | `idx_payments_order`, `idx_payments_provider_id`                                                     | Student: read own via order ownership (excluding `raw_webhook_payload`); Admin (`commerce.read`): read; Writes server-only via service role in webhook/checkout handlers. |
| `webhook_events`   | `id (pk)`, `provider`, `event_id (unique per provider)`, `payload_hash`, `processed_at`                                                                                                                                                                                          | `unique (provider, event_id)`                                                                                                                                       | Service-role only (replay protection & idempotency).                                                                                                                                                                      |
| `media_assets`     | `id (pk)`, `bucket`, `storage_path (unique)`, `file_name`, `mime_type`, `size_bytes`, `width`, `height`, `duration_seconds`, `folder_path`, `tags (text[])`, `alt_text_ar`, `uploaded_by (fk -> profiles)`, `created_at`, `updated_at`, `deleted_at`                             | `idx_media_folder`, `idx_media_mime`                                                                                                                                | `public-assets`: public read; `lesson-media`/`recitations`: metadata restricted to uploader/teacher/admin, actual bytes served only via authorized signed URL endpoint; Admin (`media.write`) / Teacher (own media) CRUD. |
| `contact_messages` | `id (pk)`, `name`, `email`, `phone`, `subject`, `message`, `status ('new'                                                                                                                                                                                                        | 'in_progress'                                                                                                                                                       | 'resolved'                                                                                                                                                                                                                | 'archived')`, `assigned_to`, `admin_notes`, `created_at`, `updated_at`, `deleted_at`         | `idx_contact_status`                                    | Insert via rate-limited server action (anon/auth); Read/Update/Delete: Admin (`communication.write`). |
| `notifications`    | `id (pk)`, `user_id (fk -> profiles CASCADE)`, `title_ar`, `body_ar`, `action_url`, `category`, `is_read (bool)`, `read_at`, `created_at`                                                                                                                                        | `idx_notif_user_unread`                                                                                                                                             | Recipient: read & mark-read own; Admin (`communication.write`): broadcast/insert.                                                                                                                                         |
| `announcements`    | `id (pk)`, `title_ar`, `body_ar`, `target_role_id (NULL = all)`, `is_banner`, `starts_at`, `ends_at`, `status`, `created_by`, `created_at`, `updated_at`, `deleted_at`                                                                                                           | —                                                                                                                                                                   | Authenticated/Public read active banners; Admin (`communication.write`): CRUD.                                                                                                                                            |
| `email_templates`  | `id (pk)`, `template_key (unique)`, `subject_ar`, `body_html`, `variables (text[])`, `updated_at`                                                                                                                                                                                | —                                                                                                                                                                   | Admin (`communication.write`) only.                                                                                                                                                                                       |
| `rate_limit_hits`  | `id (pk)`, `bucket_key (text)`, `hit_at (timestamptz)`                                                                                                                                                                                                                           | `idx_rate_limit_bucket_hit`                                                                                                                                         | Service-role / `SECURITY DEFINER` RPC `check_rate_limit(...)` only (Postgres fallback when Upstash Redis is unconfigured).                                                                                                |
| `audit_log`        | `id (pk)`, `actor_id (fk -> profiles)`, `impersonator_id (fk -> profiles NULL)`, `action` (`create                                                                                                                                                                               | update                                                                                                                                                              | soft_delete                                                                                                                                                                                                               | restore                                                                                      | purge                                                   | role_change                                                                                           | impersonate                                                                                          | manual_enroll`), `entity_type`, `entity_id`, `before_data (jsonb)`, `after_data (jsonb)`, `ip_hash`, `user_agent`, `created_at`                                           | `idx_audit_actor`, `idx_audit_entity`, `idx_audit_created` | Immutable append-only (`UPDATE`/`DELETE` denied to ALL including admin via RLS & trigger); Read: `admin` / `super_admin` (`audit.read`). |

---

## 4. Complete Route Map

| Route Group          | Path                                                                                                                      | Access                            | Purpose                                                                                                                                                                                                    |
| :------------------- | :------------------------------------------------------------------------------------------------------------------------ | :-------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Public**           | `/`                                                                                                                       | Public                            | Cinematic scroll story (Hero, About, Study Tracks, Horizontal Learning Path, Live Mushaf Demo, Featured Courses, Teachers, Live Schedule, Counters, Testimonials, Pricing, FAQ, CTA)                       |
|                      | `/courses`                                                                                                                | Public                            | Course catalog with track, level, price, teacher filters & search                                                                                                                                          |
|                      | `/courses/[slug]`                                                                                                         | Public                            | Syllabus, preview lessons, teacher info, reviews, enroll/buy                                                                                                                                               |
|                      | `/teachers`                                                                                                               | Public                            | Verified teachers directory & specialties                                                                                                                                                                  |
|                      | `/live-sessions`                                                                                                          | Public                            | Upcoming public & course live sessions schedule                                                                                                                                                            |
|                      | `/pricing`                                                                                                                | Public                            | Plans & coupon preview                                                                                                                                                                                     |
|                      | `/about`                                                                                                                  | Public                            | Mission, methodology, credentials                                                                                                                                                                          |
|                      | `/contact`                                                                                                                | Public                            | Rate-limited contact form (DB + optional SMTP)                                                                                                                                                             |
|                      | `/blog`, `/blog/[slug]`                                                                                                   | Public                            | Articles with DB-referenced Quranic citations                                                                                                                                                              |
|                      | `/faq`                                                                                                                    | Public                            | Searchable categorized FAQ                                                                                                                                                                                 |
|                      | `/privacy`, `/terms`                                                                                                      | Public                            | Legal pages editable from CMS                                                                                                                                                                              |
|                      | `/quran-sources`                                                                                                          | Public                            | Attribution for Quran.com API v4, AlQuran Cloud, EveryAyah, KFGQPC                                                                                                                                         |
|                      | `/verify/[code]`                                                                                                          | Public                            | Certificate QR / verification page                                                                                                                                                                         |
| **Auth**             | `/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback`                                            | Public/Guest                      | Email/password, Magic link, Google OAuth (if enabled), password recovery                                                                                                                                   |
| **Student**          | `/dashboard`                                                                                                              | Auth (Any)                        | Continue learning, daily goal, streak, rings, upcoming sessions                                                                                                                                            |
| **Public / Student** | `/mushaf`                                                                                                                 | Public (guests + auth)            | Full Mushaf reader: page/surah views, Tajweed color mode, synced audio, repeat-range, font sizing. Guests get `localStorage` last-read; login required for bookmarks, DB last-read sync, and hifz tracking |
| **Student**          | `/learn/[courseSlug]/[lessonId]`                                                                                          | Auth + Enrolled (or free preview) | Video/audio/PDF lesson player, notes, bookmarks, speed, completion, quiz runner                                                                                                                            |
|                      | `/hifz`                                                                                                                   | Auth                              | Hifz/Muraja'ah schedule, assigned portions, recitation audio upload & teacher feedback                                                                                                                     |
|                      | `/sessions`                                                                                                               | Auth                              | Student booked sessions, join link reveal, post-session recordings                                                                                                                                         |
|                      | `/certificates`, `/orders`, `/notifications`, `/profile`                                                                  | Auth                              | Earned certificates, purchase history, notifications, profile, GDPR data export & account deletion                                                                                                         |
| **Teacher**          | `/teacher`, `/teacher/courses`, `/teacher/courses/[id]`, `/teacher/sessions`, `/teacher/recitations`, `/teacher/students` | Teacher / Admin                   | Own course/lesson/quiz builder, session scheduling, recitation audio grading, student progress, earnings                                                                                                   |
| **Admin**            | `/admin`                                                                                                                  | Admin / RBAC                      | KPI analytics dashboard (signups, completions, revenue, drop-off)                                                                                                                                          |
|                      | `/admin/courses`, `/admin/tracks`, `/admin/quizzes`, `/admin/sessions`                                                    | RBAC                              | Full learning catalog CRUD, drag-and-drop lesson ordering, Ayah Picker integration                                                                                                                         |
|                      | `/admin/content`, `/admin/blog`, `/admin/faq`, `/admin/testimonials`                                                      | RBAC                              | Live-preview page/section editor, legal & SEO editors                                                                                                                                                      |
|                      | `/admin/media`                                                                                                            | RBAC                              | Bulk & resumable video upload, folders, tags, usage check, safe replace/delete                                                                                                                             |
|                      | `/admin/users`                                                                                                            | RBAC                              | User management, custom RBAC role matrix, suspend/reset, **`super_admin`-only audited impersonation**                                                                                                      |
|                      | `/admin/commerce`                                                                                                         | RBAC                              | Orders, refunds status, coupons, pricing plans, manual enrollments                                                                                                                                         |
|                      | `/admin/communication`                                                                                                    | RBAC                              | Contact inbox, announcements, email templates                                                                                                                                                              |
|                      | `/admin/settings`                                                                                                         | RBAC                              | Brand name/logo/presets, empty-safe contact/socials, SMTP, Paymob/Stripe keys, toggles, maintenance mode, one-click demo data purge                                                                        |
|                      | `/admin/trash`, `/admin/audit-log`                                                                                        | RBAC                              | Soft-delete restore/purge & immutable diff log                                                                                                                                                             |

---

## 5. Component Inventory

### 5.1 Shared & Signature Visual Components

- `GeometricGirihBackdrop` — Layered SVG 8-pointed star / girih pattern with slow rotation & scroll parallax (pauses off-screen via `IntersectionObserver`).
- `AyahMedallion` — Ornamental vector medallion displaying formatted Surah/Ayah or step numerals.
- `CursorSpotlight` — Subtle desktop-only radial gold glow tracked with `requestAnimationFrame` + CSS transform (disabled on touch/reduced-motion).
- `GoldHairline` — Animated `scaleX` hairline divider.
- `WordSplitReveal` — Arabic-safe GSAP/Motion reveal splitting **strictly by words or lines** (`white-space: nowrap` per word span, never per character so Arabic ligatures never break).
- `BrandLogo` — Reads `site_settings` + `config/site.ts`; renders logo image if uploaded, or styled calligraphic platform name alone without broken image placeholders.
- `DynamicSocialLinks` & `DynamicContactInfo` — Filter out empty/null entries at render time so zero dead links exist.
- `ErrorState`, `EmptyState`, `SkeletonBlock` — Consistent Arabic on-brand feedback states with retry action.

### 5.2 Quran & Learning Components

- `MushafReader` — Supports Surah & 604-Page Madani view, toggleable Tajweed color coding (from `text_uthmani_tajweed`), isolated `--font-quran` styling, font-size slider, last-read persistence.
- `MushafAudioBar` — Reciter selector, play/pause, verse-by-verse & word-by-word highlight sync (`segments`), Hifz loop/repeat range (`from_ayah`–`to_ayah` × N repetitions).
- `AdminAyahPicker` — Searchable Surah + Ayah range modal querying DB `ayahs`; inserts immutable reference `{surah, from, to}` + verified preview; flags free-typed Arabic verse-like text in rich editors.
- `LessonPlayer` — Signed-URL HLS/MP4 video player & audio player with resume timestamp, speed control (`0.75x–2x`), completion threshold trigger, keyboard shortcuts, notes drawer.
- `QuizEngine` — Supports MCQ, True/False, Drag-or-Button Ordering, Fill-in-the-blank, Audio prompt; instant feedback mode, attempt timer, celebratory subtle gold-particle completion burst.
- `RecitationRecorder` — Browser MediaRecorder (WebM/Opus or WAV) + file upload with waveform preview for student hifz submissions.

### 5.3 Admin & Motion Shell Components

- `AdminCommandPalette` (`⌘K` / `Ctrl+K`) — Instant navigation + entity search across courses, users, orders, settings.
- `SortableLessonList` — Accessible drag-and-drop + keyboard arrow reorder for modules/lessons.
- `BulkMediaUploader` — Drag-and-drop multi-file queue with resumable TUS progress for large videos, MIME/magic-byte check, folder tagging.
- `SiteContentLiveEditor` — Split-pane form + live preview iframe/panel for home sections.
- `ConfirmDestructiveDialog` — Typed confirmation for permanent purge; standard confirmation for soft delete.

---

## 6. Motion & Interaction System Spec (`lib/motion.ts`)

1. **Single Shared Ticker:**
   - Lenis smooth scroll drives scroll position; `gsap.ticker.add((time) => lenis.raf(time * 1000))` + `gsap.ticker.lagSmoothing(0)` + `lenis.on('scroll', ScrollTrigger.update)` guarantees **one RAF loop** with zero jitter or fighting scroll positions.
   - Automatically bypassed when `prefers-reduced-motion: reduce` is active, on modals/drawers (`data-lenis-prevent`), or during programmatic anchor/focus jumps.
2. **Centralized Tokens in `lib/motion.ts`:**
   - **Easings:** `SACRED_EASE = [0.22, 1, 0.36, 1]` (calm deceleration), `GOLD_SWEEP_EASE = [0.65, 0, 0.35, 1]`, `GSAP_SACRED = "power3.out"`.
   - **Durations:** `micro: 0.18s`, `standard: 0.42s`, `editorial: 0.75s`, `ambient: 40s+`.
   - **Properties Rule:** Strictly `transform` (`translate3d`, `scale`, `rotate`) and `opacity` (plus `clip-path` for calligraphic/gold sweeps). Zero animation of `width`, `height`, `top`, `left`, `margin`, or `padding` to keep CLS < 0.05 and 60fps locked.
3. **Arabic Typography Safety:**
   - Never split Arabic words into character `<span>` elements (causes disconnected glyphs). Always split at word boundaries (`split(" ")`) or line wrappers.
4. **Device & Accessibility Profiles:**
   - `useMotionProfile()` checks `prefers-reduced-motion` + coarse pointer / low-concurrency/low-memory heuristics to downgrade parallax, cursor spotlight, and heavy SVG rotations to crisp fade-only reveals on low-power mobile devices.
   - Off-screen ambient SVGs pause automatically via `IntersectionObserver`.

---

## 7. Architecture Decisions, Risks & Mitigations

### 7.1 Key Architectural Decisions & Tradeoffs

1. **Mushaf 604-Page Madani Line Layout vs. Flowing-Text Fallback:**
   - **Decision:** Store word-level `page_number` and `line_number` (`1..15`) inside `ayahs.words_meta` from Quran.com API v4 (`words=true&fields=line_number,page_number,text_uthmani`) and render each Madani page (`1..604`) as a 15-line justified Mushaf container (`text-align: justify` / `text-align-last: justify` except Fatiha/beginning of Baqarah centered lines) using the single self-hosted **KFGQPC Uthmani Hafs** font. If `words_meta` is unavailable for any reason or on very narrow `< 360px` screens where strict 15-line fixed wrapping compromises legibility, automatically fall back to **flowing-text page mode** grouped by `ayahs.page`.
   - **Tradeoff vs. QCF Per-Page Glyph Fonts:** Dedicated QCF v2 fonts require downloading/hosting 604 separate `.woff2` files (~60–90 MB total) and lose selectable Unicode text for search/copy. Word-level `line_number` grouping with a single Uthmani Hafs font preserves selectable/searchable Unicode text, works with our Tajweed AST parser, adds zero extra font requests, and achieves faithful Madani 15-line page breaks.
2. **Audio Highlighting Granularity (Word-Level vs. Ayah-Level):**
   - **Decision:** Word-level audio highlighting (`segments: [word_idx, start_ms, end_ms][]`) is enabled **only** for reciters whose API source provides verified word timing segments (`reciters.supports_word_sync = true`, e.g., Mishary Rashid Alafasy, Mahmoud Khalil Al-Husary, Abdelbasset Abdessamad Murattal, Maher Al-Muaiqly via Quran.com audio v4). Reciters sourced from EveryAyah or Quran.com without segment timings (`supports_word_sync = false`, e.g., Muhammad Siddiq Al-Minshawi Mujawwad, Sa'd Al-Ghamdi) gracefully fall back to **ayah-level highlighting** with zero UI breakage.
3. **Tajweed-Annotated Text Parsing (Zero Raw HTML Injection):**
   - **Decision:** `text_uthmani_tajweed` arrives from Quran.com API v4 containing inline tags (`<tajweed class=ghunnah>...</tajweed>` / `<span class=end>...</span>`). We **never** pass this through `dangerouslySetInnerHTML`. `src/lib/quran/tajweed-parser.ts` parses the string with a strict finite-state tokenizer into typed AST nodes (`{ type: 'text' | 'tajweed' | 'end', rule?: AllowedTajweedRule, content: string }`) validated against a closed enum of Tajweed rules (`ham_wasl`, `laam_shamsiyah`, `madda_normal`, `madda_permissible`, `madda_obligatory`, `madda_necessary`, `qalqalah`, `ikhafa`, `ikhafa_shafawi`, `idgham_ghunnah`, `idgham_wo_ghunnah`, `idgham_shafawi`, `idgham_mutajanisayn`, `idgham_mutaqaribayn`, `iqlab`, `ghunnah`, `slnt`, `end`), rejecting/stripping any unexpected tags or attributes.
4. **Rate Limiting Store (Serverless):**
   - **Decision:** Use **Upstash Redis** (`@upstash/ratelimit`) as the primary distributed store on serverless Edge/Node functions when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set, with an automatic **Postgres sliding-window RPC fallback** (`rate_limit_hits` table) when Upstash env vars are absent (e.g., local dev / initial MVP). In-memory `Map` rate limiting is explicitly rejected because serverless instances do not share memory.
5. **Email Delivery:**
   - **Decision:** Configure a **custom SMTP provider from Day 1** (e.g., Resend / Postmark / ZeptoMail / custom SMTP via Nodemailer) for both Supabase Auth emails (verification, magic link, password reset) and app transactional emails (`contact_messages`, notifications), avoiding Supabase's heavily rate-limited default SMTP.
6. **Payment Providers:**
   - **Decision:** **Paymob** is the primary adapter (Egypt market, HMAC SHA-512 webhook verification, idempotency + `webhook_events` replay protection). **Stripe** is implemented behind the same `PaymentProvider` interface, **optional and disabled by default** (since Stripe is frequently unavailable to Egyptian merchants).
7. **Video Hosting (`MediaProvider`):**
   - **Decision:** Abstract video delivery behind `MediaProvider` (`src/lib/media/types.ts`). Default MVP uses **`SupabaseStorageMediaProvider`** (private `lesson-media` bucket + short-lived signed URLs). Because Supabase Storage & egress quotas can become costly for long HD video courses, the interface supports plugging in **`BunnyStreamMediaProvider`** or **`ExternalUnlistedProvider`** (signed embed tokens) without refactoring `LessonPlayer` or `lessons`.
8. **Backup, Restore & Dev → Prod Migration Procedure:**
   - **Migrations:** All schema changes live strictly in `/supabase/migrations/*.sql` (never manual dashboard edits). Dev→Prod deploys run `supabase db push` (or CI migration job) against a linked project after passing `tsc`, `eslint`, `vitest`, and RLS tests.
   - **Backups:** Enable daily automated backups + Point-in-Time Recovery (PITR) on Supabase Prod; run pre-migration logical snapshot (`supabase db dump -f backup_YYYYMMDD.sql`) before destructive/major migrations; test restore quarterly onto a staging project. Quran reference tables can always be deterministically re-seeded & verified via `import-quran.ts` + `verify-quran.ts`.

### 7.2 Risks & Mitigations

| Risk                                                      | Impact                                 | Mitigation                                                                                                                                                                                                                                                                                                                                         |
| :-------------------------------------------------------- | :------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Quranic text corruption or font fallback**              | Critical (Trust & Religious Integrity) | DB-only pipeline; dual-source import (`Quran.com v4` + `AlQuran Cloud`) normalized & cross-checked by `scripts/import-quran.ts`; `scripts/verify-quran.ts` checks counts + committed normalized SHA-256 `data/quran-manifest.json` + live DB; human-review sample report printed at import time; self-hosted KFGQPC font with zero fallback stack. |
| **Arabic letter disconnection in split-text animations**  | High (Visual/Legibility defect)        | Enforce word/line-level splitting only via shared `WordSplitReveal` component; add Playwright visual/DOM regression check verifying no character-level spans inside Arabic text.                                                                                                                                                                   |
| **Lenis + GSAP ScrollTrigger desync or scroll hijacking** | High (UX/Accessibility/CLS)            | Single shared GSAP ticker; `data-lenis-prevent` on scrollable inner panels; preserve native keyboard PageUp/Down/Tab scrolling and anchor focus management; test on mobile touch & Safari.                                                                                                                                                         |
| **Bypassed paywall / leaked paid storage URLs**           | Critical (Security)                    | Private Supabase buckets; short-lived signed URLs generated only on authenticated `/api/media/sign` route after verifying `enrollments`, `teacher_id`, or admin RBAC; RLS policies tested via automated suite.                                                                                                                                     |
| **Impersonation abuse**                                   | Critical (Security)                    | `super_admin`-only capability enforced server-side (`auth_is_role('super_admin')`), time-boxed signed cookie, prominent UI banner, and mandatory immutable entry in `audit_log` with `impersonator_id`.                                                                                                                                            |
| **Payment webhook replay or missing keys crash**          | High (Reliability/Financial)           | Provider-agnostic factory returns `isConfigured: false` cleanly when keys are absent; webhooks verify HMAC/Stripe signature + timestamp tolerance + insert into `webhook_events` (`UNIQUE (provider, event_id)`) inside atomic transaction before granting enrollment.                                                                             |
| **Large video upload timeouts / invalid file uploads**    | Medium (Admin UX)                      | Supabase TUS resumable uploads direct from authorized client session + server magic-byte & MIME validation for images/audio/docs + usage tracking before delete; `MediaProvider` ready for Bunny Stream offload.                                                                                                                                   |
| **Scope bloat delaying stability**                        | High (Delivery)                        | Strict phased execution (Phases 1–5) with mandatory verification gates (`tsc`, `eslint`, `vitest`, `verify-quran`, `build`, `playwright`) after every single phase.                                                                                                                                                                                |

---

## 8. Test Strategy & Phase Verification Gates

### 8.1 Test Pyramid

1. **Quran Integrity Gate (`scripts/verify-quran.ts`):**
   - Asserts: 114 surahs, 6,236 ayahs, 604 Madani pages, 30 juz, exact canonical ayah count per surah (e.g. Al-Fatihah 7, Al-Baqarah 286 ... An-Nas 6), zero null/empty `text_uthmani` or `text_uthmani_tajweed`, and normalized equivalence against cross-check source.
2. **Unit & Schema Tests (`Vitest`):**
   - Zod schemas (forms, env validation, admin settings), RBAC permission resolver, Arabic/Western numeral formatter, payment webhook signature verifier & idempotency logic, coupon calculation, HTML allowlist sanitizer, file magic-byte validator.
3. **Database RLS & Security Integration Tests:**
   - Automated tests (against local/test Supabase instance) verifying:
     - Student A cannot read Student B's `progress`, `notes`, `attempts`, `orders`, `recitation_submissions`, or `hifz_assignments`.
     - Unenrolled student cannot read paid `lessons` content or sign paid media URLs.
     - Teacher A cannot edit Teacher B's `courses`, `modules`, `lessons`, or `live_sessions`.
     - Non-admin cannot access `audit_log` or mutate `site_settings` or `roles`.
     - `audit_log` cannot be updated or deleted.
4. **End-to-End Critical Flows (`Playwright`):**
   - Public site RTL rendering, theme toggle persistence (no FOUC), empty social/contact auto-hiding, dynamic platform rename from admin reflected across public metadata & UI.
   - Auth flow (signup/login/logout/reset), Mushaf reader (surah/page switch, tajweed toggle, audio sync, bookmark), Course enrollment (free + sandbox checkout + webhook replay resilience) -> Lesson player -> Quiz submission -> Certificate verification URL.
   - Admin CRUD + soft-delete + restore from Trash + Audit Log entry verification + Media upload/safe-delete check.
   - Accessibility (`@axe-core/playwright`) & `prefers-reduced-motion` checks across mobile (320px/390px) and desktop (1440px).

### 8.2 Mandatory Gate After Every Phase

Before transitioning between Phases 1 → 2 → 3 → 4 → 5:

- `tsc --noEmit` (0 errors)
- `eslint` (0 errors, 0 warnings)
- `vitest run` (all passing)
- `verify-quran` (passing once Phase 1 DB/data is in place)
- `next build` (production build succeeds cleanly)
- Relevant Playwright specs for that phase (0 console/page errors)

---

## 9. Confirmed Decisions & Phase 1 Guardrails

1. **Supabase Environments:** Separate cloud Supabase project for development (keys provided strictly in `.env.local`, never committed or pasted in chat). Migrations in `/supabase/migrations` apply cleanly to a fresh project via Supabase CLI, and RLS integration tests also support local Docker Supabase (`supabase start`).
2. **Package Manager:** `pnpm` (enabled via `corepack`, falling back to `npm i -g pnpm` if Windows elevation is required).
3. **Public Mushaf Access (`/mushaf`):** Accessible to all visitors (no login wall for reading/audio); guests store last-read position in `localStorage`, while authenticated students persist bookmarks, last-read sync, and hifz tracking in Postgres.
4. **Quran Verification & Manifest Workflow:**
   - `scripts/import-quran.ts` pulls from Quran.com API v4 + AlQuran Cloud, cross-checks both sources after documented Unicode normalization (`src/lib/quran/normalization.ts`), writes `surahs`, `ayahs`, `reciters`, `ayah_audio` to Postgres, commits SHA-256 checksums to `data/quran-manifest.json`, and prints a **human-review sample report** (Al-Fatiha, Ayat al-Kursi `2:255`, last Madani page `604`, and all Sajdah ayahs).
   - `scripts/verify-quran.ts` verifies offline against `data/quran-manifest.json` and against the DB (114 surahs, 6,236 ayahs, 604 pages, 30 juz, canonical per-surah counts, non-empty texts, and normalized checksum match). Because the manifest originates from the import itself, it detects drift and corruption; **manual scholar/human review of the sample report is mandatory before production launch.**
5. **Certificates PDF Generation:** Server-side generation using `pdf-lib` with embedded Arabic font + `qrcode` for deterministic rendering without headless Chromium overhead.
