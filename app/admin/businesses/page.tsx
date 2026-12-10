
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import LogoutButton from "@/app/dashboard/logout-button";
import BusinessStatusControl from "./business-status-control";

export const instant = false;

type SearchParams = Promise<{
  q?: string;
}>;

type BusinessProfile = {
  id: string;
  owner_user_id: string;
  business_name: string;
  description: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  address: string | null;
  maps_url: string | null;
  website_url: string | null;
  business_status: string;
  created_at: string;
  updated_at: string;
};

type OwnerProfile = {
  id: string;
  display_name: string | null;
};

export default async function AdminBusinessesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await connection();

  const params = await searchParams;
  const query = (params.q ?? "").trim().toLowerCase();

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin/login");
  }

  const { data: adminProfile, error: adminError } = await supabase
    .from("profiles")
    .select("role, account_status")
    .eq("id", user.id)
    .single();

  if (
    adminError ||
    !adminProfile ||
    adminProfile.role !== "admin" ||
    adminProfile.account_status !== "active"
  ) {
    redirect("/admin/login?error=unauthorized");
  }

  const { data: businessData, error: businessError } = await supabase
    .from("business_profiles")
    .select(
      "id, owner_user_id, business_name, description, phone, whatsapp_number, address, maps_url, website_url, business_status, created_at, updated_at"
    )
    .order("created_at", { ascending: false });

  if (businessError) {
    return (
      <main className="mx-auto max-w-6xl px-5 py-12">
        <h1 className="text-3xl font-semibold">Business management</h1>
        <p className="mt-4 text-sm text-red-600">
          Unable to load business profiles. Please refresh the page.
        </p>
        <Link href="/admin" className="mt-5 inline-block underline">
          Back to admin panel
        </Link>
      </main>
    );
  }

  const businesses = (businessData ?? []) as BusinessProfile[];

  const ownerIds = [
    ...new Set(businesses.map((business) => business.owner_user_id)),
  ];

  let owners: OwnerProfile[] = [];

  if (ownerIds.length > 0) {
    const { data: ownerData, error: ownerError } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", ownerIds);

    if (ownerError) {
      return (
        <main className="mx-auto max-w-6xl px-5 py-12">
          <h1 className="text-3xl font-semibold">Business management</h1>
          <p className="mt-4 text-sm text-red-600">
            Unable to load business owner information.
          </p>
        </main>
      );
    }

    owners = (ownerData ?? []) as OwnerProfile[];
  }

  const ownerMap = new Map(
    owners.map((owner) => [owner.id, owner.display_name])
  );

  const filteredBusinesses = businesses.filter((business) => {
    if (!query) return true;

    const searchableText = [
      business.business_name,
      business.phone,
      business.whatsapp_number,
      business.address,
      ownerMap.get(business.owner_user_id),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return searchableText.includes(query);
  });

  const statusCounts = {
    draft: businesses.filter((b) => b.business_status === "draft").length,
    active: businesses.filter((b) => b.business_status === "active").length,
    paused: businesses.filter((b) => b.business_status === "paused").length,
    retired: businesses.filter((b) => b.business_status === "retired").length,
  };

  return (
    <main className="mx-auto max-w-6xl px-5 py-12">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-gray-500">
            Rupam Barman · Administration
          </p>

          <h1 className="mt-1 text-3xl font-semibold">
            Business management
          </h1>

          <p className="mt-2 text-sm text-gray-600">
            View and manage registered Pro business profiles.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/admin"
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Admin panel
          </Link>

          <LogoutButton />
        </div>
      </header>

      <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.entries(statusCounts).map(([status, count]) => (
          <div key={status} className="rounded-xl border p-4">
            <p className="text-sm capitalize text-gray-500">{status}</p>

            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {count}
            </p>
          </div>
        ))}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">
            Registered businesses
          </h2>

          <span className="text-sm text-gray-500">
            {filteredBusinesses.length} of {businesses.length} businesses
          </span>
        </div>

        <form method="GET" className="mt-5 flex gap-2">
          <input
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            placeholder="Search business, phone, address or owner"
            className="min-w-0 flex-1 rounded-lg border p-3 text-sm"
          />

          <button
            type="submit"
            className="rounded-lg bg-black px-5 py-3 text-sm text-white"
          >
            Search
          </button>

          {query && (
            <Link
              href="/admin/businesses"
              className="rounded-lg border px-4 py-3 text-sm"
            >
              Clear
            </Link>
          )}
        </form>

        {filteredBusinesses.length === 0 ? (
          <div className="mt-5 rounded-xl border p-6">
            <p className="font-medium">No businesses found</p>

            <p className="mt-1 text-sm text-gray-500">
              Try a different search term.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {filteredBusinesses.map((business) => (
              <article
                key={business.id}
                className="rounded-xl border p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {business.business_name}
                    </h3>

                    <p className="mt-1 text-sm text-gray-500">
                      Owner:{" "}
                      {ownerMap.get(business.owner_user_id) ||
                        "Name not available"}
                    </p>
                  </div>

                  <span className="rounded-full border px-3 py-1 text-xs capitalize">
                    {business.business_status}
                  </span>
                </div>

                {business.description && (
                  <p className="mt-4 text-sm text-gray-700">
                    {business.description}
                  </p>
                )}

                <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-gray-500">Business phone</dt>
                    <dd className="mt-1">
                      {business.phone || "Not provided"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">WhatsApp</dt>
                    <dd className="mt-1">
                      {business.whatsapp_number || "Not provided"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">Address</dt>
                    <dd className="mt-1">
                      {business.address || "Not provided"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">Created</dt>
                    <dd className="mt-1">
                      {new Date(business.created_at).toLocaleDateString(
                        "en-IN"
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">Business profile ID</dt>
                    <dd className="mt-1 break-all font-mono text-xs">
                      {business.id}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">Owner user ID</dt>
                    <dd className="mt-1 break-all font-mono text-xs">
                      {business.owner_user_id}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 flex flex-wrap gap-4 border-t pt-4 text-sm">
                  {business.maps_url && (
                    <a
                      href={business.maps_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Google Maps
                    </a>
                  )}

                  {business.website_url && (
                    <a
                      href={business.website_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Website
                    </a>
                  )}
                </div>

                <BusinessStatusControl
                  businessProfileId={business.id}
                  currentStatus={business.business_status}
                />
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
