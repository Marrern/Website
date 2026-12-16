CREATE TABLE IF NOT EXISTS public.user_blocks (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  blocker_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id),
  CONSTRAINT user_blocks_unique UNIQUE (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON public.user_blocks(blocked_id);

CREATE TABLE IF NOT EXISTS public.listing_risk_flags (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  listing_id text NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  seller_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  risk_type text NOT NULL CHECK (risk_type IN ('duplicate', 'suspicious_content')),
  risk_score integer NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, risk_type)
);
CREATE INDEX IF NOT EXISTS listing_risk_flags_status_idx ON public.listing_risk_flags(status, created_at DESC);
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_risk_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_blocks FROM anon, authenticated;
REVOKE ALL ON public.listing_risk_flags FROM anon, authenticated;
GRANT ALL ON public.user_blocks TO service_role;
GRANT ALL ON public.listing_risk_flags TO service_role;