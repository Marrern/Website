CREATE TABLE IF NOT EXISTS public.moderation_reports (
  id text PRIMARY KEY,
  report_type text NOT NULL CHECK (report_type IN ('profile','message')),
  reporter_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  target_user_id text REFERENCES public.users(id) ON DELETE CASCADE,
  message_id text REFERENCES public.messages(id) ON DELETE CASCADE,
  listing_id text REFERENCES public.listings(id) ON DELETE SET NULL,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','dismissed','actioned')),
  moderator_id text REFERENCES public.users(id) ON DELETE SET NULL,
  moderator_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT moderation_reports_valid_target CHECK (
    (report_type = 'profile' AND target_user_id IS NOT NULL AND message_id IS NULL)
    OR (report_type = 'message' AND message_id IS NOT NULL AND target_user_id IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_profile_unique
  ON public.moderation_reports (reporter_id, target_user_id)
  WHERE report_type = 'profile';
CREATE UNIQUE INDEX IF NOT EXISTS moderation_reports_message_unique
  ON public.moderation_reports (reporter_id, message_id)
  WHERE report_type = 'message';
CREATE INDEX IF NOT EXISTS moderation_reports_status_created
  ON public.moderation_reports (status, created_at DESC);
