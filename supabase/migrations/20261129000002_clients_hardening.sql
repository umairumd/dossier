-- Clients, hardening (Nov 2026).
--
-- 1. The vault's ciphertext never leaves the server. Row level security lets
--    leaders and account managers see their rows (so the app can list labels),
--    but the encrypted secret itself is not readable through the API with a
--    user's token: only the service role (server actions) reads it, decrypts
--    it, and logs who looked.
-- 2. Public tokens of invoices and documents are the key to the PDF links;
--    they are read with the service role for the Send and Copy link actions,
--    so the user-token API does not need them either.

revoke select (secret_enc) on public.client_vault from authenticated;
revoke select (public_token) on public.invoices from authenticated;
revoke select (public_token) on public.client_documents from authenticated;

-- Nobody writes these tables through the API: inserts, updates and deletes
-- happen in server actions with the service role after the app's own checks.
revoke insert, update, delete on public.clients from authenticated;
revoke insert, update, delete on public.client_managers from authenticated;
revoke insert, update, delete on public.client_sections from authenticated;
revoke insert, update, delete on public.client_section_versions from authenticated;
revoke insert, update, delete on public.client_feedback_templates from authenticated;
revoke insert, update, delete on public.client_feedback from authenticated;
revoke insert, update, delete on public.client_vault from authenticated;
revoke insert, update, delete on public.invoices from authenticated;
revoke insert, update, delete on public.invoice_items from authenticated;
revoke insert, update, delete on public.client_documents from authenticated;
revoke insert, update, delete on public.client_document_versions from authenticated;
