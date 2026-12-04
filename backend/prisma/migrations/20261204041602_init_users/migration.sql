-- Initial schema: the `users` table, as in docs/DATABASE.md §3.
-- Generated with `prisma migrate dev --create-only`, then edited by hand for what
-- Prisma cannot express: the citext extension and the display_name CHECK.
-- uuidv7() is built into PostgreSQL 18.

-- Extensions
CREATE EXTENSION IF NOT EXISTS citext;

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "email" CITEXT NOT NULL,
    "email_verified_at" TIMESTAMPTZ,
    "password_hash" TEXT,
    "display_name" VARCHAR(60) NOT NULL,
    "avatar_url" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_email_key" UNIQUE ("email"),
    CONSTRAINT "users_display_name_check" CHECK (length(btrim("display_name")) BETWEEN 1 AND 60)
);
