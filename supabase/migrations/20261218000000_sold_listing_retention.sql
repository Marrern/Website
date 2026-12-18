ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS sold_at timestamptz;

-- Existing sold listings start their retention window from the best available
-- timestamp already recorded for the status change.
UPDATE public.listings
SET sold_at = COALESCE(updated_at, created_at)
WHERE status = 'sold' AND sold_at IS NULL;

CREATE INDEX IF NOT EXISTS listings_sold_retention_idx
  ON public.listings (sold_at)
  WHERE status = 'sold';