"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/utils/supabase/client";

type ReviewExperienceProps = {
  publicId: string;
  googleReviewUrl: string | null;
  reviewExperienceMode: "direct" | "guided";
  privateFeedbackEnabled: boolean;
};

type Language = "en" | "bn";
type ModalView = "choices" | "feedback";

const COPY = {
  en: {
    language: "বাংলা",
    reviewKicker: "YOUR FEEDBACK MATTERS",
    reviewTitle: "We'd love to hear from you.",
    reviewDescription: "Share your honest experience on Google.",
    reviewButton: "Write a Google review",
    modalTitle: "How was your experience?",
    modalDescription: "Tap a face to continue.",
    googleOption: "Share feedback",
    privateOption: "Help us improve",
    privateTitle: "Help us improve",
    privateDescription:
      "Tell us what didn’t go well. We’ll use your feedback to get better.",
    ratingLabel: "Rate your experience",
    commentLabel: "What could we do better? (Optional)",
    commentPlaceholder: "Share a few details...",
    submit: "Send feedback",
    submitting: "Sending...",
    back: "Back",
    close: "Close",
    successTitle: "Thank you for your feedback.",
    successDescription: "Your feedback has been sent.",
    error: "We couldn't send your feedback. Please try again.",
    required: "Please select a rating.",
    stars: ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"],
  },
  bn: {
    language: "English",
    reviewKicker: "আপনার মতামত আমাদের কাছে গুরুত্বপূর্ণ",
    reviewTitle: "আপনার অভিজ্ঞতা জানাতে পারেন।",
    reviewDescription: "Google-এ আপনার সৎ অভিজ্ঞতা শেয়ার করুন।",
    reviewButton: "Google-এ রিভিউ লিখুন",
    modalTitle: "আপনার অভিজ্ঞতা কেমন ছিল?",
    modalDescription: "একটি ইমোজি চাপুন।",
    googleOption: "মতামত শেয়ার করুন",
    privateOption: "আমাদের উন্নত করতে সাহায্য করুন",
    privateTitle: "আমাদের উন্নত করতে সাহায্য করুন",
    privateDescription:
      "কী ভালো হয়নি তা জানান। আপনার মতামত দিয়ে আমরা আরও ভালো হব।",
    ratingLabel: "আপনার অভিজ্ঞতাকে রেটিং দিন",
    commentLabel: "আমরা কী আরও ভালো করতে পারি? (ঐচ্ছিক)",
    commentPlaceholder: "কিছু বিস্তারিত লিখুন...",
    submit: "মতামত পাঠান",
    submitting: "পাঠানো হচ্ছে...",
    back: "ফিরে যান",
    close: "বন্ধ করুন",
    successTitle: "আপনার মতামতের জন্য ধন্যবাদ।",
    successDescription: "আপনার মতামত পাঠানো হয়েছে।",
    error: "মতামত পাঠানো যায়নি। আবার চেষ্টা করুন।",
    required: "অনুগ্রহ করে একটি রেটিং দিন।",
    stars: ["১ স্টার", "২ স্টার", "৩ স্টার", "৪ স্টার", "৫ স্টার"],
  },
} as const;

export default function ReviewExperience({
  publicId,
  googleReviewUrl,
  reviewExperienceMode,
  privateFeedbackEnabled,
}: ReviewExperienceProps) {
  const [language, setLanguage] = useState<Language>("en");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalView, setModalView] = useState<ModalView>("choices");
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const copy = COPY[language];

  // Defensive fallback: Guided is only valid when private feedback is enabled.
  const guidedMode =
    reviewExperienceMode === "guided" && privateFeedbackEnabled;

  useEffect(() => {
    if (!modalOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement;

    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      const firstControl = dialogRef.current?.querySelector<HTMLElement>(
        "button, a[href], textarea",
      );
      firstControl?.focus();
    }, 0);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        setModalOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;

      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [modalOpen, submitting]);

  function openModal(view: ModalView = "choices") {
    setModalView(view);
    setRating(null);
    setComment("");
    setError("");
    setSubmitted(false);
    setModalOpen(true);
  }

  function closeModal() {
    if (submitting) return;
    setModalOpen(false);
  }

  async function submitFeedback() {
    if (!privateFeedbackEnabled || submitting || submitted) return;

    if (rating === null) {
      setError(copy.required);
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const supabase = createClient();

      const { error: rpcError } = await supabase.rpc(
        "submit_pro_private_feedback",
        {
          p_public_id: publicId,
          p_rating: rating,
          p_comment: comment.trim() || null,
        },
      );

      if (rpcError) {
        throw rpcError;
      }

      setSubmitted(true);
    } catch {
      setError(copy.error);
    } finally {
      setSubmitting(false);
    }
  }

  const modal = modalOpen ? (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeModal();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-review-modal-title"
        className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl border border-[#eee5da] bg-[#fffefa] p-5 shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:p-7"
      >
        <button
          type="button"
          onClick={closeModal}
          disabled={submitting}
          aria-label={copy.close}
          className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full text-xl text-[#777068] transition hover:bg-[#f3eee7] disabled:opacity-50"
        >
          ×
        </button>

        {/* ===== CHOICES VIEW ===== */}
        {!submitted && modalView === "choices" && (
          <div className="space-y-6 pt-3">
            <div className="pr-8 text-center">
              <h2
                id="qr-review-modal-title"
                className="text-xl font-semibold text-[#29241f]"
              >
                {copy.modalTitle}
              </h2>
              <p className="mt-2 text-sm leading-6 text-[#777068]">
                {copy.modalDescription}
              </p>
            </div>

            <div className="flex items-center justify-center gap-6">
              {/* Smile → Google */}
              {googleReviewUrl && (
                <a
                  href={googleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setModalOpen(false)}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-[#e8ded3] bg-white px-7 py-5 shadow-sm transition hover:border-[#b94330] hover:bg-[#fff8f6] active:scale-95"
                  aria-label={copy.googleOption}
                >
                  <span className="text-5xl leading-none" aria-hidden="true">
                    😊
                  </span>
                  <span className="text-xs font-semibold text-[#8e4938]">
                    {copy.googleOption}
                  </span>
                </a>
              )}

              {/* Unsmile → Private feedback */}
              {privateFeedbackEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    setModalView("feedback");
                    setError("");
                  }}
                  className="flex flex-col items-center gap-2 rounded-2xl border border-[#e8ded3] bg-white px-7 py-5 shadow-sm transition hover:border-[#b94330] hover:bg-[#fff8f6] active:scale-95"
                  aria-label={copy.privateOption}
                >
                  <span className="text-5xl leading-none" aria-hidden="true">
                    😞
                  </span>
                  <span className="text-xs font-semibold text-[#8e4938]">
                    {copy.privateOption}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* ===== PRIVATE FEEDBACK FORM ===== */}
        {!submitted && modalView === "feedback" && (
          <div className="space-y-4 pt-3">
            <div className="pr-8">
              <h2
                id="qr-review-modal-title"
                className="text-xl font-semibold text-[#29241f]"
              >
                {copy.privateTitle}
              </h2>

              <p className="mt-2 text-sm leading-6 text-[#777068]">
                {copy.privateDescription}
              </p>
            </div>

            <fieldset>
              <legend className="text-sm font-semibold text-[#39342e]">
                {copy.ratingLabel}
              </legend>

              <div className="mt-3 flex flex-wrap gap-2">
                {([1, 2, 3, 4, 5] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setRating(value);
                      setError("");
                    }}
                    aria-label={copy.stars[value - 1]}
                    aria-pressed={rating === value}
                    className={`grid h-11 w-11 place-items-center rounded-lg border text-lg transition ${
                      rating !== null && rating >= value
                        ? "border-[#e8c58a] bg-[#fff5df] text-[#bd8125]"
                        : "border-[#e9e1d7] bg-white text-[#b7afa5]"
                    }`}
                  >
                    ★
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="block text-sm font-semibold text-[#39342e]">
              {copy.commentLabel}

              <textarea
                value={comment}
                onChange={(event) =>
                  setComment(event.target.value.slice(0, 2000))
                }
                maxLength={2000}
                rows={4}
                placeholder={copy.commentPlaceholder}
                className="mt-2 block w-full resize-y rounded-xl border border-[#e5ddd3] bg-white px-3 py-3 text-sm font-normal leading-6 text-[#29241f] outline-none transition placeholder:text-[#aaa198] focus:border-[#c65339] focus:ring-2 focus:ring-[#c65339]/10"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#928a80]">
                {comment.length}/2000
              </span>

              <button
                type="button"
                onClick={submitFeedback}
                disabled={submitting}
                className="rounded-full bg-[#b94330] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#9f3829] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? copy.submitting : copy.submit}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setModalView("choices");
                setError("");
              }}
              disabled={submitting}
              className="text-sm font-semibold text-[#8e4938] underline underline-offset-4 disabled:opacity-50"
            >
              {copy.back}
            </button>

            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
          </div>
        )}

        {/* ===== SUCCESS ===== */}
        {submitted && (
          <div role="status" className="space-y-2 py-5">
            <h2
              id="qr-review-modal-title"
              className="text-lg font-semibold text-[#29241f]"
            >
              {copy.successTitle}
            </h2>

            <p className="text-sm leading-6 text-[#777068]">
              {copy.successDescription}
            </p>

            <button
              type="button"
              onClick={closeModal}
              className="mt-3 rounded-full bg-[#b94330] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#9f3829]"
            >
              {copy.close}
            </button>
          </div>
        )}

        {error && modalView === "choices" && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </div>
  ) : null;

  return (
    <section className="qr-review-section">
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() =>
              setLanguage((current) => (current === "en" ? "bn" : "en"))
            }
            className="rounded-full border border-[#e8ded3] bg-white/80 px-3 py-1.5 text-xs font-semibold text-[#8e4938] transition hover:bg-white"
            aria-label={
              language === "en"
                ? "বাংলা ভাষা নির্বাচন করুন"
                : "Switch to English"
            }
          >
            {copy.language}
          </button>
        </div>

        {googleReviewUrl &&
          (guidedMode ? (
            <button
              type="button"
              onClick={() => openModal("choices")}
              className="qr-action qr-action-primary w-full text-left"
            >
              <span className="qr-review-copy">
                <small className="qr-review-kicker">
                  {copy.reviewKicker}
                </small>

                <strong>{copy.reviewTitle}</strong>

                <small>{copy.reviewDescription}</small>

                <span className="qr-review-button">
                  {copy.reviewButton} <span aria-hidden="true">↗</span>
                </span>
              </span>

              <span className="qr-review-decoration" aria-hidden="true">
                ✳
              </span>
            </button>
          ) : (
            <a
              href={googleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="qr-action qr-action-primary w-full text-left"
            >
              <span className="qr-review-copy">
                <small className="qr-review-kicker">
                  {copy.reviewKicker}
                </small>

                <strong>{copy.reviewTitle}</strong>

                <small>{copy.reviewDescription}</small>

                <span className="qr-review-button">
                  {copy.reviewButton} <span aria-hidden="true">↗</span>
                </span>
              </span>

              <span className="qr-review-decoration" aria-hidden="true">
                ✳
              </span>
            </a>
          ))}

        {!guidedMode && privateFeedbackEnabled && (
          <button
            ref={triggerRef}
            type="button"
            onClick={() => openModal("feedback")}
            className="w-full rounded-xl border border-[#e8ded3] bg-white/85 px-4 py-3 text-sm font-semibold text-[#8e4938] transition hover:bg-white"
          >
            {copy.privateOption}
          </button>
        )}
      </div>

      {modalOpen &&
        typeof document !== "undefined" &&
        createPortal(modal, document.body)}
    </section>
  );
}