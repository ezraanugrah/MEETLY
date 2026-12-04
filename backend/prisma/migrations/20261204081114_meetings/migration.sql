-- Phase 3: meetings, members, waiting-room requests, attendance, audit events and
-- LiveKit webhook ids, as in docs/DATABASE.md §3. Generated with
-- `prisma migrate dev --create-only`, then edited by hand for what Prisma cannot express:
-- CHECK constraints, partial unique indexes and the identity column of audit_events.

-- CreateEnum
CREATE TYPE "meeting_status" AS ENUM ('upcoming', 'live', 'ended', 'cancelled');

-- CreateEnum
CREATE TYPE "meeting_kind" AS ENUM ('instant', 'scheduled');

-- CreateEnum
CREATE TYPE "member_role" AS ENUM ('host', 'cohost', 'participant');

-- CreateEnum
CREATE TYPE "join_request_status" AS ENUM ('pending', 'admitted', 'denied', 'cancelled', 'expired');

-- CreateTable
CREATE TABLE "meetings" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "code" CHAR(10) NOT NULL,
    "host_user_id" UUID,
    "title" VARCHAR(100) NOT NULL,
    "kind" "meeting_kind" NOT NULL,
    "status" "meeting_status" NOT NULL DEFAULT 'upcoming',
    "scheduled_start_at" TIMESTAMPTZ,
    "scheduled_duration_minutes" SMALLINT,
    "started_at" TIMESTAMPTZ,
    "ended_at" TIMESTAMPTZ,
    "waiting_room_enabled" BOOLEAN NOT NULL DEFAULT true,
    "password_hash" TEXT,
    "mute_on_entry" BOOLEAN NOT NULL DEFAULT false,
    "allow_screen_share" BOOLEAN NOT NULL DEFAULT true,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "max_participants" SMALLINT NOT NULL DEFAULT 10,
    "livekit_room_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meetings_pkey" PRIMARY KEY ("id"),
    -- Meeting IDs are 10 digits and never start with 0.
    CONSTRAINT "meetings_code_check" CHECK ("code" ~ '^[1-9][0-9]{9}$'),
    CONSTRAINT "meetings_scheduled_duration_minutes_check" CHECK ("scheduled_duration_minutes" BETWEEN 5 AND 1440),
    -- MVP cap of 10 participants; also set on the LiveKit room.
    CONSTRAINT "meetings_max_participants_check" CHECK ("max_participants" BETWEEN 2 AND 10),
    -- A scheduled meeting has a start time.
    CONSTRAINT "meetings_schedule_check" CHECK ("kind" = 'instant' OR "scheduled_start_at" IS NOT NULL)
);

-- CreateTable
CREATE TABLE "meeting_members" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "meeting_id" UUID NOT NULL,
    "user_id" UUID,
    "guest_session_id" UUID,
    "display_name" VARCHAR(60) NOT NULL,
    "role" "member_role" NOT NULL DEFAULT 'participant',
    "livekit_identity" TEXT NOT NULL,
    "admitted_at" TIMESTAMPTZ,
    "removed_at" TIMESTAMPTZ,
    "removed_by_member_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meeting_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "join_requests" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "meeting_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "status" "join_request_status" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "decided_at" TIMESTAMPTZ,
    "decided_by_member_id" UUID,

    CONSTRAINT "join_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participant_sessions" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "meeting_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "livekit_participant_sid" TEXT NOT NULL,
    "joined_at" TIMESTAMPTZ NOT NULL,
    "left_at" TIMESTAMPTZ,

    CONSTRAINT "participant_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" BIGINT GENERATED ALWAYS AS IDENTITY,
    "meeting_id" UUID,
    "actor_member_id" UUID,
    "action" TEXT NOT NULL,
    "target_member_id" UUID,
    "data" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "livekit_webhook_events" (
    "id" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "livekit_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "meetings_code_key" ON "meetings"("code");

-- CreateIndex
CREATE UNIQUE INDEX "meetings_livekit_room_name_key" ON "meetings"("livekit_room_name");

-- CreateIndex
CREATE INDEX "meetings_host_user_id_scheduled_start_at_idx" ON "meetings"("host_user_id", "scheduled_start_at");

-- CreateIndex (hand-written: partial index for the cleanup job and status queries)
CREATE INDEX "meetings_open_status_idx" ON "meetings"("status") WHERE "status" IN ('upcoming', 'live');

-- CreateIndex (hand-written: a person is a member of a meeting at most once)
CREATE UNIQUE INDEX "meeting_members_meeting_id_user_id_key" ON "meeting_members"("meeting_id", "user_id") WHERE "user_id" IS NOT NULL;

-- CreateIndex (hand-written)
CREATE UNIQUE INDEX "meeting_members_meeting_id_guest_session_id_key" ON "meeting_members"("meeting_id", "guest_session_id") WHERE "guest_session_id" IS NOT NULL;

-- CreateIndex (hand-written: exactly one host per meeting)
CREATE UNIQUE INDEX "one_host_per_meeting" ON "meeting_members"("meeting_id") WHERE "role" = 'host';

-- CreateIndex
CREATE INDEX "meeting_members_user_id_idx" ON "meeting_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "meeting_members_meeting_id_livekit_identity_key" ON "meeting_members"("meeting_id", "livekit_identity");

-- CreateIndex (hand-written: at most one pending waiting-room request per member)
CREATE UNIQUE INDEX "one_pending_request_per_member" ON "join_requests"("member_id") WHERE "status" = 'pending';

-- CreateIndex
CREATE INDEX "join_requests_meeting_id_status_idx" ON "join_requests"("meeting_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "participant_sessions_livekit_participant_sid_key" ON "participant_sessions"("livekit_participant_sid");

-- CreateIndex
CREATE INDEX "participant_sessions_meeting_id_idx" ON "participant_sessions"("meeting_id");

-- CreateIndex
CREATE INDEX "participant_sessions_member_id_idx" ON "participant_sessions"("member_id");

-- CreateIndex
CREATE INDEX "audit_events_meeting_id_created_at_idx" ON "audit_events"("meeting_id", "created_at");

-- AddForeignKey
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_members" ADD CONSTRAINT "meeting_members_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_members" ADD CONSTRAINT "meeting_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_members" ADD CONSTRAINT "meeting_members_guest_session_id_fkey" FOREIGN KEY ("guest_session_id") REFERENCES "guest_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_members" ADD CONSTRAINT "meeting_members_removed_by_member_id_fkey" FOREIGN KEY ("removed_by_member_id") REFERENCES "meeting_members"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "meeting_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "join_requests" ADD CONSTRAINT "join_requests_decided_by_member_id_fkey" FOREIGN KEY ("decided_by_member_id") REFERENCES "meeting_members"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participant_sessions" ADD CONSTRAINT "participant_sessions_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participant_sessions" ADD CONSTRAINT "participant_sessions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "meeting_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_member_id_fkey" FOREIGN KEY ("actor_member_id") REFERENCES "meeting_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_target_member_id_fkey" FOREIGN KEY ("target_member_id") REFERENCES "meeting_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
