BEGIN;

ALTER TABLE public.business_profiles
ADD CONSTRAINT business_profiles_guided_requires_private_feedback
CHECK (
    review_experience_mode <> 'guided'
    OR private_feedback_enabled IS TRUE
);

COMMIT;