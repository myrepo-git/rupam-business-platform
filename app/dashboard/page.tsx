
import { redirect } from "next/navigation";
import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/utils/supabase/server";
import ProRequestForm from "./request-form";
import LogoutButton from "./logout-button";
import BusinessProfileForm from "./business-profile-form";
import ProReviewSettingsForm from "./review-settings-form";

export const instant = false;

type ProRequest = {
  id: string;
  business_name: string;
  request_status: string;
  created_at: string;
};

type BusinessProfile = {
  id: string;
  business_name: string;
  description: string | null;
  logo_path: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  address: string | null;
  maps_url: string | null;
  google_review_url: string | null;
  website_url: string | null;
  social_links: Record<string, unknown> | null;
  business_status: string;
  review_experience_mode: "direct" | "guided";
  private_feedback_enabled: boolean;
};

type PrivateFeedback = {
  id: string;
  rating: number;
  comment: string | null;
  created_at: string;
};

export default async function DashboardPage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("display_name, role, account_status")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-2xl font-semibold">Account unavailable</h1>
        <p className="mt-3 text-sm text-gray-600">
          We could not verify your account profile. Please contact support.
        </p>
        <LogoutButton />
      </main>
    );
  }

  if (profile.role !== "customer" || profile.account_status !== "active") {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-2xl font-semibold">Account access restricted</h1>
        <p className="mt-3 text-sm text-gray-600">
          This account cannot access the customer area.
        </p>
        <LogoutButton />
      </main>
    );
  }

  const [
    { data: requests, error: requestsError },
    { data: business, error: businessError },
  ] = await Promise.all([
    supabase.rpc("customer_get_my_pro_requests"),
    supabase
      .from("business_profiles")
      .select(
        "id, business_name, description, logo_path, phone, whatsapp_number, address, maps_url, google_review_url, website_url, social_links, business_status, review_experience_mode, private_feedback_enabled",
      )
      .eq("owner_user_id", user.id)
      .maybeSingle(),
  ]);

  if (requestsError || businessError) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="text-2xl font-semibold">
          Unable to load your account
        </h1>
        <p className="mt-3 text-sm text-gray-600">
          Please refresh the page. If this continues, contact support.
        </p>
        <LogoutButton />
      </main>
    );
  }

  const requestList = (requests ?? []) as ProRequest[];
  const businessProfile = business as BusinessProfile | null;

  const hasPendingRequest = requestList.some(
    (request) => request.request_status === "pending",
  );

  let feedbackList: PrivateFeedback[] = [];
  let feedbackTotalCount = 0;
  let feedbackLoadError = false;

  if (businessProfile) {
    const {
      data: feedback,
      count,
      error: feedbackError,
    } = await supabase
      .from("pro_private_feedback")
      .select("id, rating, comment, created_at", { count: "exact" })
      .eq("business_profile_id", businessProfile.id)
      .order("created_at", { ascending: false })
      .limit(50);

    if (feedbackError) {
      feedbackLoadError = true;
    } else {
      feedbackList = (feedback ?? []) as PrivateFeedback[];
      feedbackTotalCount = count ?? feedbackList.length;
    }
  }

  const lowRatingCount = feedbackList.filter(
    (feedback) => feedback.rating <= 2,
  ).length;

  const recentAverageRating =
    feedbackList.length > 0
      ? feedbackList.reduce((total, feedback) => total + feedback.rating, 0) /
        feedbackList.length
      : null;

  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-gray-500">Customer account</p>
          <h1 className="mt-1 text-3xl font-semibold">
            Welcome{profile.display_name ? `, ${profile.display_name}` : ""}
          </h1>
        </div>

        <LogoutButton />
      </div>

      <section className="mt-10 rounded-xl border p-6">
        <h2 className="text-xl font-semibold">Smart QR Pro access</h2>

        {businessProfile ? (
          <div className="mt-4">
            <p className="font-medium">{businessProfile.business_name}</p>
            <p className="mt-1 text-sm text-gray-600">
              Business profile status: {businessProfile.business_status}
            </p>
          </div>
        ) : hasPendingRequest ? (
          <p className="mt-3 text-sm text-gray-600">
            Your request is awaiting admin review. You do not need to submit
            it again.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-gray-600">
              Submit your business details to request Pro access. Approval is
              reviewed manually.
            </p>
            <ProRequestForm />
          </>
        )}
      </section>

      {businessProfile && (
        <>
          <BusinessProfileForm business={businessProfile} />

          <ProReviewSettingsForm
            businessProfileId={businessProfile.id}
            businessStatus={businessProfile.business_status}
            reviewExperienceMode={businessProfile.review_experience_mode}
            privateFeedbackEnabled={
              businessProfile.private_feedback_enabled
            }
          />

          <section className="mt-8 rounded-xl border p-6">
            <div>
              <h2 className="text-xl font-semibold">
                Private customer feedback
              </h2>
              <p className="mt-1 text-sm leading-6 text-gray-600">
                Feedback submitted privately by customers through your
                Smart QR Pro page.
              </p>
            </div>

            {feedbackLoadError ? (
              <p role="status" className="mt-5 text-sm text-amber-700">
                Feedback could not be loaded. Please refresh the page or
                contact support if the problem continues.
              </p>
            ) : (
              <>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-gray-50 p-4">
                    <p className="text-xs text-gray-500">
                      Total feedback received
                    </p>
                    <p className="mt-1 text-2xl font-semibold">
                      {feedbackTotalCount}
                    </p>
                  </div>

                  <div className="rounded-lg bg-gray-50 p-4">
                    <p className="text-xs text-gray-500">
                      Low ratings (1–2 stars)
                    </p>
                    <p className="mt-1 text-2xl font-semibold">
                      {lowRatingCount}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Among the latest 50 entries
                    </p>
                  </div>

                  <div className="rounded-lg bg-gray-50 p-4">
                    <p className="text-xs text-gray-500">
                      Recent average rating
                    </p>
                    <p className="mt-1 text-2xl font-semibold">
                      {recentAverageRating === null
                        ? "—"
                        : `${recentAverageRating.toFixed(1)} / 5`}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Among the latest 50 entries
                    </p>
                  </div>
                </div>

                <div className="mt-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-semibold">
                      Recent feedback
                    </h3>
                    <span className="text-xs text-gray-500">
                      Showing up to 50 latest entries
                    </span>
                  </div>

                  {feedbackList.length === 0 ? (
                    <p className="mt-4 rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
                      No private customer feedback has been received yet.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {feedbackList.map((feedback) => (
                        <article
                          key={feedback.id}
                          className="rounded-lg border p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold">
                              <span className="text-amber-600">
                                {"★".repeat(
                                  Math.max(0, Math.min(5, feedback.rating)),
                                )}
                              </span>
                              <span className="ml-2 text-sm text-gray-700">
                                {feedback.rating}/5
                              </span>
                            </p>

                            <time
                              dateTime={feedback.created_at}
                              className="text-xs text-gray-500"
                            >
                              {new Date(
                                feedback.created_at,
                              ).toLocaleString("en-IN", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </time>
                          </div>

                          {feedback.rating <= 2 && (
                            <p className="mt-2 text-xs font-semibold text-amber-700">
                              Low rating — follow-up may be needed
                            </p>
                          )}

                          {feedback.comment ? (
                            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-700">
                              {feedback.comment}
                            </p>
                          ) : (
                            <p className="mt-3 text-sm italic text-gray-400">
                              No written comment provided.
                            </p>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </>
      )}

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Request history</h2>

        {requestList.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            No requests submitted yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {requestList.map((request) => (
              <div key={request.id} className="rounded-lg border p-4">
                <p className="font-medium">{request.business_name}</p>
                <p className="mt-1 text-sm text-gray-600">
                  Status: {request.request_status}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Submitted:{" "}
                  {new Date(request.created_at).toLocaleDateString("en-IN")}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="mt-10 text-sm text-gray-500">
        Need help?{" "}
        <Link href="/#contact" className="underline">
          Contact us
        </Link>
      </p>
    </main>
  );
}
