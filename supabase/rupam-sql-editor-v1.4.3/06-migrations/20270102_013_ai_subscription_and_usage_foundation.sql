
-- ============================================================
-- Rupam Business Platform
-- Migration 013
-- AI Subscription and Usage Foundation
--
-- Date: 2027-01-02
--
-- PURPOSE
--   1. Configurable AI subscription plans.
--   2. Historical subscription records.
--   3. One current entitlement per business.
--   4. Manual payment records with future gateway compatibility.
--   5. Shared AI usage ledger for both AI features.
--
-- FEATURES
--   - review_assistant
--   - business_profile_assistant
--
-- Both features consume the same monthly allowance.
--
-- IMPORTANT
--   This migration creates the data foundation only.
--   Secure transactional operations are added in Migration 014.
--   AI generation and payment gateway integration are not included.
--
-- No existing tables, functions, triggers or policies are modified.
-- ============================================================

BEGIN;

-- ============================================================
-- 0. PREFLIGHT
-- ============================================================

DO $migration_preflight$
BEGIN
    IF to_regclass('public.business_profiles') IS NULL THEN
        RAISE EXCEPTION
            'Migration 013 aborted: business_profiles not found';
    END IF;

    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION
            'Migration 013 aborted: profiles not found';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_roles
        WHERE rolname = 'service_role'
    ) THEN
        RAISE EXCEPTION
            'Migration 013 aborted: service_role does not exist';
    END IF;

    IF to_regprocedure('private.set_updated_at()') IS NULL THEN
        RAISE EXCEPTION
            'Migration 013 aborted: private.set_updated_at() not found';
    END IF;

    IF to_regclass('public.ai_plans') IS NOT NULL
       OR to_regclass('public.ai_subscriptions') IS NOT NULL
       OR to_regclass('public.ai_business_entitlements') IS NOT NULL
       OR to_regclass('public.ai_payment_records') IS NOT NULL
       OR to_regclass('public.ai_usage_events') IS NOT NULL THEN
        RAISE EXCEPTION
            'Migration 013 aborted: one or more AI tables already exist. Inspect before proceeding.';
    END IF;
END;
$migration_preflight$;


-- ============================================================
-- 1. AI PLAN CATALOGUE
-- ============================================================

CREATE TABLE public.ai_plans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    plan_code text NOT NULL UNIQUE
        CHECK (plan_code ~ '^[a-z0-9][a-z0-9_-]{1,49}$'),

    plan_name text NOT NULL
        CHECK (
            nullif(btrim(plan_name), '') IS NOT NULL
            AND char_length(plan_name) <= 100
        ),

    billing_interval text NOT NULL
        CHECK (billing_interval IN ('monthly', 'yearly')),

    currency text NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),

    price_amount_minor bigint NOT NULL
        CHECK (price_amount_minor > 0),

    monthly_allowance integer NOT NULL
        CHECK (monthly_allowance > 0),

    is_active boolean NOT NULL DEFAULT false,

    display_order integer NOT NULL DEFAULT 0
        CHECK (display_order >= 0),

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.ai_plans IS
'Configurable monthly and yearly AI subscription plans.';

COMMENT ON COLUMN public.ai_plans.price_amount_minor IS
'Plan price in the smallest currency unit. For INR, this is paise.';

COMMENT ON COLUMN public.ai_plans.monthly_allowance IS
'Shared monthly generation allowance for both AI features.';


-- ============================================================
-- 2. HISTORICAL SUBSCRIPTIONS
-- ============================================================

CREATE TABLE public.ai_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    business_profile_id uuid NOT NULL
        REFERENCES public.business_profiles(id)
        ON DELETE RESTRICT,

    plan_id uuid NOT NULL
        REFERENCES public.ai_plans(id)
        ON DELETE RESTRICT,

    subscription_status text NOT NULL DEFAULT 'pending_payment'
        CHECK (
            subscription_status IN (
                'pending_payment',
                'active',
                'past_due',
                'cancelled',
                'expired',
                'suspended'
            )
        ),

    -- Commercial snapshot at subscription creation.
    plan_code_snapshot text NOT NULL
        CHECK (nullif(btrim(plan_code_snapshot), '') IS NOT NULL),

    billing_interval_snapshot text NOT NULL
        CHECK (billing_interval_snapshot IN ('monthly', 'yearly')),

    price_amount_minor_snapshot bigint NOT NULL
        CHECK (price_amount_minor_snapshot > 0),

    currency_snapshot text NOT NULL
        CHECK (currency_snapshot ~ '^[A-Z]{3}$'),

    monthly_allowance_snapshot integer NOT NULL
        CHECK (monthly_allowance_snapshot > 0),

    current_period_start timestamptz,
    current_period_end timestamptz,

    cancel_at_period_end boolean NOT NULL DEFAULT false,
    cancelled_at timestamptz,
    ended_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT ai_subscriptions_period_valid
        CHECK (
            (
                current_period_start IS NULL
                AND current_period_end IS NULL
            )
            OR
            (
                current_period_start IS NOT NULL
                AND current_period_end IS NOT NULL
                AND current_period_end > current_period_start
            )
        ),

    CONSTRAINT ai_subscriptions_active_period_required
        CHECK (
            subscription_status NOT IN ('active', 'past_due')
            OR (
                current_period_start IS NOT NULL
                AND current_period_end IS NOT NULL
            )
        ),

    CONSTRAINT ai_subscriptions_id_business_unique
        UNIQUE (id, business_profile_id)
);

CREATE INDEX ai_subscriptions_business_created_idx
ON public.ai_subscriptions (
    business_profile_id,
    created_at DESC
);

CREATE INDEX ai_subscriptions_status_period_idx
ON public.ai_subscriptions (
    subscription_status,
    current_period_end
);

-- A business cannot have two current active/past-due subscriptions.
-- Historical, cancelled, expired and pending records remain allowed.
CREATE UNIQUE INDEX ai_subscriptions_one_current_per_business_idx
ON public.ai_subscriptions (business_profile_id)
WHERE subscription_status IN ('active', 'past_due');

COMMENT ON TABLE public.ai_subscriptions IS
'Historical subscription instances. Previous subscriptions are retained.';

COMMENT ON COLUMN public.ai_subscriptions.cancel_at_period_end IS
'When true, cancellation is scheduled for the end of the paid period; access must not be removed prematurely.';


-- ============================================================
-- 3. CURRENT BUSINESS ENTITLEMENT
-- ============================================================

CREATE TABLE public.ai_business_entitlements (
    business_profile_id uuid PRIMARY KEY
        REFERENCES public.business_profiles(id)
        ON DELETE RESTRICT,

    subscription_id uuid NOT NULL UNIQUE,

    -- Monthly allowance window, including for yearly subscriptions.
    allowance_period_start timestamptz NOT NULL,
    allowance_period_end timestamptz NOT NULL,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT ai_business_entitlements_period_valid
        CHECK (allowance_period_end > allowance_period_start),

    CONSTRAINT ai_business_entitlements_subscription_business_fk
        FOREIGN KEY (subscription_id, business_profile_id)
        REFERENCES public.ai_subscriptions (id, business_profile_id)
        ON DELETE RESTRICT
);

CREATE INDEX ai_business_entitlements_period_idx
ON public.ai_business_entitlements (
    allowance_period_end
);

COMMENT ON TABLE public.ai_business_entitlements IS
'Current entitlement pointer and monthly allowance window for each business. Subscription status is read from ai_subscriptions.';

COMMENT ON COLUMN public.ai_business_entitlements.allowance_period_start IS
'Start of the current monthly allowance window, including for yearly subscriptions.';

COMMENT ON COLUMN public.ai_business_entitlements.allowance_period_end IS
'End of the current monthly allowance window.';


-- ============================================================
-- 4. PAYMENT RECORDS
-- ============================================================

CREATE TABLE public.ai_payment_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    subscription_id uuid NOT NULL,
    business_profile_id uuid NOT NULL,

    payment_provider text NOT NULL
        CHECK (
            payment_provider IN (
                'manual',
                'razorpay',
                'other_gateway'
            )
        ),

    payment_status text NOT NULL DEFAULT 'pending'
        CHECK (
            payment_status IN (
                'pending',
                'verified',
                'failed',
                'refunded',
                'partially_refunded'
            )
        ),

    amount_minor bigint NOT NULL
        CHECK (amount_minor > 0),

    currency text NOT NULL DEFAULT 'INR'
        CHECK (currency ~ '^[A-Z]{3}$'),

    provider_payment_id text,
    payment_reference text,

    idempotency_key uuid NOT NULL UNIQUE,

    paid_at timestamptz,

    -- Manual verification: administrator identity.
    -- Gateway verification: system/webhook; NULL.
    verified_by uuid
        REFERENCES public.profiles(id)
        ON DELETE RESTRICT,

    verified_at timestamptz,

    internal_notes text
        CHECK (
            internal_notes IS NULL
            OR char_length(internal_notes) <= 2000
        ),

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT ai_payment_records_subscription_business_fk
        FOREIGN KEY (subscription_id, business_profile_id)
        REFERENCES public.ai_subscriptions (id, business_profile_id)
        ON DELETE RESTRICT,

    CONSTRAINT ai_payment_records_verification_valid
        CHECK (
            (
                payment_status = 'verified'
                AND verified_at IS NOT NULL
                AND (
                    (
                        payment_provider = 'manual'
                        AND verified_by IS NOT NULL
                    )
                    OR
                    (
                        payment_provider IN (
                            'razorpay',
                            'other_gateway'
                        )
                        AND verified_by IS NULL
                        AND provider_payment_id IS NOT NULL
                    )
                )
            )
            OR
            (
                payment_status <> 'verified'
                AND verified_by IS NULL
                AND verified_at IS NULL
            )
        )
);

CREATE INDEX ai_payment_records_subscription_created_idx
ON public.ai_payment_records (
    subscription_id,
    created_at DESC
);

CREATE INDEX ai_payment_records_business_created_idx
ON public.ai_payment_records (
    business_profile_id,
    created_at DESC
);

CREATE UNIQUE INDEX ai_payment_records_provider_payment_unique_idx
ON public.ai_payment_records (
    payment_provider,
    provider_payment_id
)
WHERE provider_payment_id IS NOT NULL;

COMMENT ON TABLE public.ai_payment_records IS
'Payment history for AI subscriptions. Supports manual verification and future gateway integration.';

COMMENT ON COLUMN public.ai_payment_records.provider_payment_id IS
'External payment identifier. It must be validated by trusted server-side gateway processing before verification.';


-- ============================================================
-- 5. SHARED AI USAGE EVENTS
-- ============================================================

CREATE TABLE public.ai_usage_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    subscription_id uuid NOT NULL,
    business_profile_id uuid NOT NULL,

    request_key uuid NOT NULL UNIQUE,

    feature_key text NOT NULL
        CHECK (
            feature_key IN (
                'review_assistant',
                'business_profile_assistant'
            )
        ),

    request_status text NOT NULL DEFAULT 'reserved'
        CHECK (
            request_status IN (
                'reserved',
                'succeeded',
                'failed',
                'expired'
            )
        ),

    charged_units smallint NOT NULL DEFAULT 0
        CHECK (charged_units IN (0, 1)),

    provider_name text,
    model_name text,

    input_tokens integer
        CHECK (input_tokens IS NULL OR input_tokens >= 0),

    output_tokens integer
        CHECK (output_tokens IS NULL OR output_tokens >= 0),

    estimated_cost_minor numeric(14, 6)
        CHECK (
            estimated_cost_minor IS NULL
            OR estimated_cost_minor >= 0
        ),

    failure_code text
        CHECK (
            failure_code IS NULL
            OR char_length(failure_code) <= 100
        ),

    reserved_at timestamptz NOT NULL DEFAULT now(),
    reservation_expires_at timestamptz,
    completed_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT ai_usage_events_subscription_business_fk
        FOREIGN KEY (subscription_id, business_profile_id)
        REFERENCES public.ai_subscriptions (id, business_profile_id)
        ON DELETE RESTRICT,

    CONSTRAINT ai_usage_events_charge_status_valid
        CHECK (
            (
                request_status = 'succeeded'
                AND charged_units = 1
                AND completed_at IS NOT NULL
            )
            OR
            (
                request_status IN ('reserved', 'failed', 'expired')
                AND charged_units = 0
            )
        ),

    CONSTRAINT ai_usage_events_reservation_expiry_valid
        CHECK (
            reservation_expires_at IS NULL
            OR reservation_expires_at > reserved_at
        ),

    CONSTRAINT ai_usage_events_completion_valid
        CHECK (
            (
                request_status IN ('succeeded', 'failed', 'expired')
                AND completed_at IS NOT NULL
            )
            OR
            (
                request_status = 'reserved'
                AND completed_at IS NULL
            )
        )
);

CREATE INDEX ai_usage_events_business_created_idx
ON public.ai_usage_events (
    business_profile_id,
    created_at DESC
);

CREATE INDEX ai_usage_events_subscription_status_idx
ON public.ai_usage_events (
    subscription_id,
    request_status,
    reserved_at
);

CREATE INDEX ai_usage_events_successful_usage_idx
ON public.ai_usage_events (
    subscription_id,
    completed_at
)
WHERE request_status = 'succeeded';

COMMENT ON TABLE public.ai_usage_events IS
'Shared usage ledger for customer review assistance and owner business profile assistance.';

COMMENT ON COLUMN public.ai_usage_events.request_key IS
'Unique idempotency key for an AI generation request.';

COMMENT ON COLUMN public.ai_usage_events.charged_units IS
'One unit for a successful generation; zero for failed, expired or pending requests.';


-- ============================================================
-- 6. UPDATED_AT TRIGGERS
-- ============================================================

CREATE TRIGGER ai_plans_updated_at
BEFORE UPDATE ON public.ai_plans
FOR EACH ROW
EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER ai_subscriptions_updated_at
BEFORE UPDATE ON public.ai_subscriptions
FOR EACH ROW
EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER ai_business_entitlements_updated_at
BEFORE UPDATE ON public.ai_business_entitlements
FOR EACH ROW
EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER ai_payment_records_updated_at
BEFORE UPDATE ON public.ai_payment_records
FOR EACH ROW
EXECUTE FUNCTION private.set_updated_at();


-- ============================================================
-- 7. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.ai_plans
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_subscriptions
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_business_entitlements
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_payment_records
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_usage_events
ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 8. TABLE PRIVILEGES
--
-- No direct browser-role table access.
-- Trusted server-side operations will use service_role.
-- ============================================================

REVOKE ALL ON TABLE
    public.ai_plans,
    public.ai_subscriptions,
    public.ai_business_entitlements,
    public.ai_payment_records,
    public.ai_usage_events
FROM PUBLIC, anon, authenticated;

GRANT ALL PRIVILEGES ON TABLE
    public.ai_plans,
    public.ai_subscriptions,
    public.ai_business_entitlements,
    public.ai_payment_records,
    public.ai_usage_events
TO service_role;


-- ============================================================
-- 9. FINAL COMMENTS
-- ============================================================

COMMENT ON TABLE public.ai_business_entitlements IS
'Current entitlement pointer and allowance window. Subscription status remains authoritative in ai_subscriptions.';

COMMIT;

-- ============================================================
-- END OF MIGRATION 013
-- ============================================================
