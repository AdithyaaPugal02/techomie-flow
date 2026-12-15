-- Customer payments and statements.
-- payments.customer_id lets a payment be recorded straight against a customer
-- (an advance or an on-account receipt) without a project or quotation, and lets
-- the customer statement find every receipt for that customer.
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS customer_id integer REFERENCES public.customers(id);

-- Fill customer_id for payments that were already linked to a project or quotation.
UPDATE public.payments p SET customer_id = pr.customer_id
  FROM public.projects pr
 WHERE p.customer_id IS NULL AND p.project_id = pr.id;
UPDATE public.payments p SET customer_id = q.customer_id
  FROM public.quotations q
 WHERE p.customer_id IS NULL AND p.quotation_id = q.id;

CREATE INDEX IF NOT EXISTS payments_customer_id_idx ON public.payments (customer_id);
