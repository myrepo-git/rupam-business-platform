
import { redirect } from "next/navigation";
import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/utils/supabase/server";
import ProRequestForm from "./request-form";
import LogoutButton from "./logout-button";
import BusinessProfileForm from "./business-profile-form";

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
  website_url: string | null;
  social_links: Record<string, unknown> | null;
  business_status: string;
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
        "id, business_name, description, logo_path, phone, whatsapp_number, address, maps_url, website_url, social_links, business_status"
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
    (request) => request.request_status === "pending"
  );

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
            <p className="font-medium">
              {businessProfile.business_name}
            </p>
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
              Submit your business details to request Pro access. Approval
              is reviewed manually.
            </p>
            <ProRequestForm />
          </>
        )}
      </section>

      {businessProfile && (
        <BusinessProfileForm business={businessProfile} />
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
