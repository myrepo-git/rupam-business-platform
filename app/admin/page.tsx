
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { connection } from "next/server";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import AdminRequestReview from "./request-review";
import LogoutButton from "@/app/dashboard/logout-button";
import CreateQrBatchForm from "./qr-batches/create-batch-form";
import QrArtworkSection from "./qr-batches/artwork-section";
import QrBatchManagementSection from "./qr-batches/batch-management-section";
import BasicQrOperationsSection from "./qr-batches/basic-qr-operations-section";
import ProQrOperationsSection from "./qr-batches/pro-qr-operations-section";

export const instant = false;

type ProRequest = {
  id: string;
  requester_user_id: string;
  business_name: string;
  contact_name: string | null;
  phone: string;
  related_order_id: string | null;
  request_status: string;
  created_at: string;
  updated_at: string;
};

export default async function AdminPage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, account_status, display_name")
    .eq("id", user.id)
    .single();

  if (
    profileError ||
    !profile ||
    profile.role !== "admin" ||
    profile.account_status !== "active"
  ) {
    redirect("/admin/login?error=unauthorized");
  }

  const { data, error } = await supabase.rpc(
    "admin_list_pro_requests",
    { p_status: "pending" },
  );

  if (error) {
    return (
      <main className="mx-auto max-w-5xl px-5 py-12">
        <h1 className="text-3xl font-semibold">
          Admin panel
        </h1>

        <p className="mt-4 text-sm text-red-600">
          Unable to load registration requests. Please refresh the page.
        </p>

        <div className="mt-6">
          <LogoutButton />
        </div>
      </main>
    );
  }

  const requests = (data ?? []) as ProRequest[];

  return (
    <main className="mx-auto max-w-5xl px-5 py-12">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-gray-500">
            Rupam Barman · Administration
          </p>

          <h1 className="mt-1 text-3xl font-semibold">
            Admin panel
          </h1>

          <p className="mt-2 text-sm text-gray-600">
            Signed in as {profile.display_name || user.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/admin/qr-stock"
            className="rounded-lg border px-4 py-2 text-sm"
          >
            QR stock
          </Link>

          <Link
            href="/admin/orders"
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Orders
          </Link>

          <Link
            href="/business"
            className="rounded-lg border px-4 py-2 text-sm"
          >
            Business portal
          </Link>

          <LogoutButton />
        </div>
      </header>

      <section className="mt-10 rounded-xl border p-5">
        <div>
          <h2 className="text-xl font-semibold">
            QR inventory · Create batch
          </h2>

          <p className="mt-1 text-sm text-gray-600">
            Create permanent QR identities in the database. This step does
            not generate QR artwork or make the batch print-ready.
          </p>
        </div>

        <CreateQrBatchForm
          initialOperationKey={randomUUID()}
        />
      </section>

      <QrArtworkSection />

      <QrBatchManagementSection />

      <BasicQrOperationsSection />

      <ProQrOperationsSection />

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">
            Pending Pro requests
          </h2>

          <span className="rounded-full border px-3 py-1 text-sm">
            {requests.length} pending
          </span>
        </div>

        {requests.length === 0 ? (
          <div className="mt-5 rounded-xl border p-6">
            <p className="font-medium">
              No pending requests
            </p>

            <p className="mt-1 text-sm text-gray-600">
              New customer requests will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {requests.map((request) => (
              <article
                key={request.id}
                className="rounded-xl border p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {request.business_name}
                    </h3>

                    <p className="mt-1 text-sm text-gray-500">
                      Submitted{" "}
                      {new Date(
                        request.created_at,
                      ).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                  </div>

                  <span className="rounded-full border px-3 py-1 text-xs">
                    Pending
                  </span>
                </div>

                <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-gray-500">
                      Contact person
                    </dt>
                    <dd className="mt-1 font-medium">
                      {request.contact_name || "Not provided"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">
                      Business phone
                    </dt>
                    <dd className="mt-1 font-medium">
                      {request.phone}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">
                      Requester user ID
                    </dt>
                    <dd className="mt-1 break-all font-mono text-xs">
                      {request.requester_user_id}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">
                      Related order ID
                    </dt>
                    <dd className="mt-1 break-all font-mono text-xs">
                      {request.related_order_id || "Not provided"}
                    </dd>
                  </div>

                  <div>
                    <dt className="text-gray-500">
                      Request ID
                    </dt>
                    <dd className="mt-1 break-all font-mono text-xs">
                      {request.id}
                    </dd>
                  </div>
                </dl>

                <div className="mt-6 border-t pt-5">
                  <AdminRequestReview
                    requestId={request.id}
                  />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
