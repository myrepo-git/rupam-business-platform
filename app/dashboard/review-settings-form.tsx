
"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/utils/supabase/client";

type ReviewExperienceMode = "direct" | "guided";

type Props = {
  businessProfileId: string;
  businessStatus: string;
  reviewExperienceMode: ReviewExperienceMode;
  privateFeedbackEnabled: boolean;
};

export default function ProReviewSettingsForm({
  businessProfileId,
  businessStatus,
  reviewExperienceMode: initialMode,
  privateFeedbackEnabled: initialFeedbackEnabled,
}: Props) {
  const [reviewExperienceMode, setReviewExperienceMode] =
    useState<ReviewExperienceMode>(initialMode);

  const [privateFeedbackEnabled, setPrivateFeedbackEnabled] =
    useState(initialFeedbackEnabled);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const isRetired = businessStatus === "retired";
  const disabled = loading || isRetired;

  function handleFeedbackChange(enabled: boolean) {
    setPrivateFeedbackEnabled(enabled);

    if (!enabled && reviewExperienceMode === "guided") {
      setReviewExperienceMode("direct");
      setMessage(
        "Guided experience was changed to Direct because private feedback is now disabled. Save your settings to apply this change.",
      );
      return;
    }

    setMessage("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (isRetired) {
      setMessage("Review settings cannot be changed for a retired business.");
      return;
    }

    if (reviewExperienceMode === "guided" && !privateFeedbackEnabled) {
      setReviewExperienceMode("direct");
      setMessage(
        "Guided experience requires private feedback. Direct mode has been selected; save again to apply it.",
      );
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();

      const { data, error } = await supabase.rpc(
        "customer_update_pro_review_settings",
        {
          p_operation_key: crypto.randomUUID(),
          p_business_profile_id: businessProfileId,
          p_review_experience_mode: reviewExperienceMode,
          p_private_feedback_enabled: privateFeedbackEnabled,
        },
      );

      if (error) throw error;

      if (
        !data ||
        data.business_profile_id !== businessProfileId ||
        data.review_experience_mode !== reviewExperienceMode ||
        data.private_feedback_enabled !== privateFeedbackEnabled ||
        data.updated !== true
      ) {
        throw new Error(
          "The database returned an unexpected review settings result.",
        );
      }

      setMessage("Review settings updated successfully.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to update review settings.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mt-8 rounded-xl border p-6">
      <div>
        <h2 className="text-xl font-semibold">
          Customer review experience
        </h2>

        <p className="mt-1 text-sm leading-6 text-gray-600">
          Choose how customers interact with your Google Review link and
          whether they can also send private feedback to your business.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        <fieldset disabled={disabled}>
          <legend className="text-sm font-semibold">
            Review experience mode
          </legend>

          <div className="mt-3 space-y-3">
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-4">
              <input
                type="radio"
                name={`review-experience-${businessProfileId}`}
                value="direct"
                checked={reviewExperienceMode === "direct"}
                onChange={() => {
                  setReviewExperienceMode("direct");
                  setMessage("");
                }}
                className="mt-1"
              />

              <span>
                <span className="block text-sm font-medium">
                  Direct Google Review
                </span>

                <span className="mt-1 block text-xs leading-5 text-gray-600">
                  Customers can go directly to your Google Review page.
                  Private feedback, if enabled, is offered separately.
                </span>
              </span>
            </label>

            {privateFeedbackEnabled && (
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-4">
                <input
                  type="radio"
                  name={`review-experience-${businessProfileId}`}
                  value="guided"
                  checked={reviewExperienceMode === "guided"}
                  onChange={() => {
                    setReviewExperienceMode("guided");
                    setMessage("");
                  }}
                  className="mt-1"
                />

                <span>
                  <span className="block text-sm font-medium">
                    Guided experience
                  </span>

                  <span className="mt-1 block text-xs leading-5 text-gray-600">
                    Customers can choose between continuing to Google
                    or sending private feedback directly to your business.
                  </span>
                </span>
              </label>
            )}
          </div>
        </fieldset>

        <div className="rounded-lg border p-4">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={privateFeedbackEnabled}
              disabled={disabled}
              onChange={(event) => {
                handleFeedbackChange(event.target.checked);
              }}
              className="mt-1"
            />

            <span>
              <span className="block text-sm font-semibold">
                Enable private customer feedback
              </span>

              <span className="mt-1 block text-xs leading-5 text-gray-600">
                Allow customers to submit a private 1–5 rating and an
                optional comment. Feedback is available to the business
                owner through the authenticated platform.
              </span>
            </span>
          </label>
        </div>

        <p className="text-xs leading-5 text-gray-500">
          Your Google Review link remains available to customers regardless
          of their sentiment or whether they submit private feedback.
          Private feedback does not submit or change a public Google Review.
        </p>

        <button
          type="submit"
          disabled={disabled}
          className="rounded-lg bg-black px-5 py-3 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Saving..." : "Save review settings"}
        </button>

        {isRetired && (
          <p className="text-sm text-amber-700">
            Settings cannot be changed because this business profile is retired.
          </p>
        )}

        {message && (
          <p role="status" className="text-sm text-gray-700">
            {message}
          </p>
        )}
      </form>
    </section>
  );
}
