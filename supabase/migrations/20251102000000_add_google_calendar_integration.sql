-- Add Google Calendar integration table
-- Stores per-user Google OAuth tokens and calendar settings

CREATE TABLE IF NOT EXISTS "public"."google_calendar_tokens" (
    "user_id" "uuid" NOT NULL REFERENCES "auth"."users"("id") ON DELETE CASCADE,
    "google_refresh_token" "text" NOT NULL, -- Encrypted refresh token
    "google_calendar_id" "text" NOT NULL, -- The dedicated calendar ID (e.g., "Home Manager")
    "google_access_token" "text", -- Cached access token (optional, can be regenerated)
    "access_token_expires_at" timestamp with time zone, -- When access token expires
    "connected_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_synced_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "google_calendar_tokens_pkey" PRIMARY KEY ("user_id")
);

-- RLS Policies
ALTER TABLE "public"."google_calendar_tokens" ENABLE ROW LEVEL SECURITY;

-- Users can only access their own tokens
CREATE POLICY "Users can view own Google tokens"
    ON "public"."google_calendar_tokens"
    FOR SELECT
    USING ("user_id" = "auth"."uid"());

CREATE POLICY "Users can insert own Google tokens"
    ON "public"."google_calendar_tokens"
    FOR INSERT
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "Users can update own Google tokens"
    ON "public"."google_calendar_tokens"
    FOR UPDATE
    USING ("user_id" = "auth"."uid"())
    WITH CHECK ("user_id" = "auth"."uid"());

CREATE POLICY "Users can delete own Google tokens"
    ON "public"."google_calendar_tokens"
    FOR DELETE
    USING ("user_id" = "auth"."uid"());

-- Indexes
CREATE INDEX "idx_google_calendar_tokens_user_active" 
    ON "public"."google_calendar_tokens" ("user_id", "is_active");

-- Grants
GRANT ALL ON TABLE "public"."google_calendar_tokens" TO "authenticated";
GRANT ALL ON TABLE "public"."google_calendar_tokens" TO "service_role";

-- Auto-update trigger for updated_at
CREATE TRIGGER "trg_google_calendar_tokens_updated_at"
    BEFORE UPDATE ON "public"."google_calendar_tokens"
    FOR EACH ROW
    EXECUTE FUNCTION "public"."update_updated_at"();

-- Optional: Add tracking field to items table for Google event sync status
-- This is optional and can help with debugging/auditing
ALTER TABLE "public"."items" 
    ADD COLUMN IF NOT EXISTS "google_event_id" "text";

CREATE INDEX IF NOT EXISTS "idx_items_google_event_id" 
    ON "public"."items" ("google_event_id") 
    WHERE "google_event_id" IS NOT NULL;

COMMENT ON COLUMN "public"."items"."google_event_id" IS 'Stable Google Calendar event ID (derived from item.id)';
