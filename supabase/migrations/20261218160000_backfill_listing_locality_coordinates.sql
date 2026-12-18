-- Restore locality-centroid coordinates for older listings that were created
-- before coordinates were consistently stored. Preserve any user-supplied GPS values.
WITH locality_centroids(name, latitude, longitude) AS (
  VALUES
    ('sliema', 35.912, 14.501),
    ('valletta', 35.8992, 14.5141),
    ('st julians', 35.9184, 14.4891),
    ('san gwann', 35.9054, 14.4808),
    ('swieqi', 35.9204, 14.4817),
    ('gzira', 35.9059, 14.4936),
    ('ta xbiex', 35.8993, 14.495),
    ('msida', 35.8977, 14.4895),
    ('birkirkara', 35.8978, 14.4611),
    ('mosta', 35.909, 14.426),
    ('naxxar', 35.913, 14.443),
    ('attard', 35.8897, 14.4421),
    ('balzan', 35.9002, 14.454),
    ('lija', 35.9004, 14.446),
    ('rabat', 35.8815, 14.3987),
    ('mellieha', 35.9564, 14.3622),
    ('st pauls bay', 35.9485, 14.4059),
    ('bugibba', 35.9502, 14.4125),
    ('qawra', 35.9548, 14.422),
    ('qormi', 35.876, 14.472),
    ('hamrun', 35.8849, 14.484),
    ('santa venera', 35.889, 14.476),
    ('paola', 35.873, 14.498),
    ('fgura', 35.8702, 14.513),
    ('tarxien', 35.865, 14.511),
    ('zejtun', 35.855, 14.533),
    ('zabbar', 35.8769, 14.535),
    ('marsaskala', 35.8626, 14.5673),
    ('marsaxlokk', 35.8417, 14.544),
    ('birzebbuga', 35.8258, 14.526),
    ('siggiewi', 35.855, 14.437),
    ('zurrieq', 35.8315, 14.474),
    ('ghaxaq', 35.8472, 14.5169),
    ('mgarr', 35.921, 14.367),
    ('dingli', 35.8616, 14.3817),
    ('nadur', 36.0374, 14.294),
    ('qala', 36.036, 14.309),
    ('xaghra', 36.05, 14.264),
    ('xewkija', 36.032, 14.259),
    ('ghajnsielem', 36.025, 14.288),
    ('marsalforn', 36.072, 14.259),
    ('gharb', 36.060, 14.208),
    ('xlendi', 36.03, 14.217),
    ('sannat', 36.024, 14.245),
    ('kercem', 36.041, 14.226),
    ('victoria', 36.0441, 14.239)
),
matched AS (
  SELECT l.id, c.latitude, c.longitude,
         row_number() OVER (PARTITION BY l.id ORDER BY length(c.name) DESC) AS match_rank
  FROM public.listings l
  JOIN locality_centroids c
    ON regexp_replace(lower(coalesce(l.location, '')), '[^a-z0-9]', '', 'g')
       LIKE regexp_replace(lower(c.name), '[^a-z0-9]', '', 'g') || '%'
  WHERE l.location_latitude IS NULL OR l.location_longitude IS NULL
)
UPDATE public.listings AS l
SET location_latitude = COALESCE(l.location_latitude, m.latitude),
    location_longitude = COALESCE(l.location_longitude, m.longitude)
FROM matched AS m
WHERE l.id = m.id AND m.match_rank = 1;