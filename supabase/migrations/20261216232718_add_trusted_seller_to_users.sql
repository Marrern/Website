ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS trusted_seller integer NOT NULL DEFAULT 0;
