-- The expense form sends vehicle mileage and petrol price (the petrol
-- calculator), and the expenses API writes both columns on every create and
-- save. They were never added to the database schema, so Postgres rejected
-- those writes with: column "vehicle_mileage" of relation "expenses" does not
-- exist. Add them. Safe to run more than once.
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS vehicle_mileage double precision;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS petrol_price double precision;
