-- Clients rebuild, part 1 of 2: notification types (an enum value must be
-- committed before it is used, so this runs on its own first).
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'client_mention';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'client_rule';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'client_briefing';
