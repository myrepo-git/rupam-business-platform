
import { randomUUID } from "node:crypto";
import { createClient } from "@/utils/supabase/server";
import {
  ProQrAssignmentForm,
  ProQrActivationForm,
  type ProQrInventoryOption,
  type ProBusinessProfileOption,
  type AssignedProQrOption,
} from "./pro-qr-controls";

type QrRow = {
  id: string;
  public_id: string;
  support_reference: string;
  batch_id: string;
  business_profile_id: string | null;
  assignment_status: "assigned" | "paused";
};

type InventoryRow = {
  id: string;
  public_id: string;
  support_reference: string;
  batch_id: string;
};

type BatchRow = {
  id: string;
  batch_code: string;
  status: string;
  hold_level: string;
  is_test: boolean;
};

type BusinessProfileRow = {
  id: string;
  owner_user_id: string;
  business_name: string;
  business_status: "draft" | "paused";
};

type ApprovedRequestRow = {
  requester_user_id: string;
};

function isTestBatch(batch: BatchRow): boolean {
  return (
    batch.is_test === true ||
    batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
  );
}

function LoadError({ message }: { message: string }) {
  return (
    <section className="mt-10 rounded-xl border p-5">
      <h2 className="text-xl font-semibold">
        Pro QR assignment and activation
      </h2>

      <p className="mt-2 text-sm text-red-700">
        Pro QR operations could not be loaded. No changes were made.
      </p>

      <p className="mt-2 break-words text-xs text-gray-500">
        {message}
      </p>
    </section>
  );
}

export default async function ProQrOperationsSection() {
  const supabase = await createClient();

  const [
    { data: inventoryData, error: inventoryError },
    { data: approvedRequestData, error: requestError },
    { data: assignedData, error: assignedError },
  ] = await Promise.all([
    supabase
      .from("qr_codes")
      .select("id, public_id, support_reference, batch_id")
      .eq("inventory_status", "printed")
      .eq("assignment_status", "unassigned")
      .is("product_mode", null)
      .limit(1000),

    supabase.rpc("admin_list_pro_requests", {
      p_status: "approved",
    }),

    supabase
      .from("qr_codes")
      .select(
        "id, public_id, support_reference, batch_id, business_profile_id, assignment_status",
      )
      .eq("product_mode", "pro")
      .in("assignment_status", ["assigned", "paused"])
      .eq("inventory_status", "printed")
      .order("updated_at", { ascending: false })
      .limit(500),
  ]);

  const initialErrors = [
    inventoryError?.message,
    requestError?.message,
    assignedError?.message,
  ].filter((message): message is string => Boolean(message));

  if (initialErrors.length > 0) {
    return <LoadError message={initialErrors.join(" | ")} />;
  }

  const inventoryRows =
    (inventoryData ?? []) as InventoryRow[];

  const approvedRequests =
    (approvedRequestData ?? []) as ApprovedRequestRow[];

  const assignedRows =
    (assignedData ?? []) as QrRow[];

  const approvedOwnerIds = Array.from(
    new Set(
      approvedRequests
        .map((request) => request.requester_user_id)
        .filter(
          (id): id is string =>
            typeof id === "string" && id.length > 0,
        ),
    ),
  );

  const assignedProfileIds = Array.from(
    new Set(
      assignedRows
        .map((qr) => qr.business_profile_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [draftProfilesResult, assignedProfilesResult] =
    await Promise.all([
      approvedOwnerIds.length > 0
        ? supabase
            .from("business_profiles")
            .select(
              "id, owner_user_id, business_name, business_status",
            )
            .in("owner_user_id", approvedOwnerIds)
            .eq("business_status", "draft")
            .limit(1000)
        : Promise.resolve({ data: [], error: null }),

      assignedProfileIds.length > 0
        ? supabase
            .from("business_profiles")
            .select(
              "id, owner_user_id, business_name, business_status",
            )
            .in("id", assignedProfileIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

  if (
    draftProfilesResult.error ||
    assignedProfilesResult.error
  ) {
    return (
      <LoadError
        message={[
          draftProfilesResult.error?.message,
          assignedProfilesResult.error?.message,
        ]
          .filter(Boolean)
          .join(" | ")}
      />
    );
  }

  const draftProfiles =
    (draftProfilesResult.data ?? []) as BusinessProfileRow[];

  const assignedProfiles =
    (assignedProfilesResult.data ?? []) as BusinessProfileRow[];

  const assignedProfileIdsSet = new Set(
    assignedRows
      .map((qr) => qr.business_profile_id)
      .filter((id): id is string => Boolean(id)),
  );

  const eligibleDraftProfiles = draftProfiles.filter(
    (profile) => !assignedProfileIdsSet.has(profile.id),
  );

  const profileById = new Map(
    assignedProfiles.map((profile) => [profile.id, profile]),
  );

  const batchIds = Array.from(
    new Set([
      ...inventoryRows.map((qr) => qr.batch_id),
      ...assignedRows.map((qr) => qr.batch_id),
    ]),
  );

  const { data: batchData, error: batchError } =
    batchIds.length > 0
      ? await supabase
          .from("qr_batches")
          .select(
            "id, batch_code, status, hold_level, is_test",
          )
          .in("id", batchIds)
      : { data: [], error: null };

  if (batchError) {
    return <LoadError message={batchError.message} />;
  }

  const batchById = new Map(
    ((batchData ?? []) as BatchRow[]).map(
      (batch) => [batch.id, batch],
    ),
  );

  const eligibleBatchStatuses = [
    "print_approved",
    "printed",
    "closed",
  ];

  // Basic and Pro use the same physical inventory.
  // Only printed, unassigned, unallocated identities from
  // non-test, unheld, eligible batches appear here.
  const availableQrs: ProQrInventoryOption[] =
    inventoryRows.flatMap((qr) => {
      const batch = batchById.get(qr.batch_id);

      if (
        !batch ||
        isTestBatch(batch) ||
        batch.hold_level !== "none" ||
        !eligibleBatchStatuses.includes(batch.status)
      ) {
        return [];
      }

      return [
        {
          qrId: qr.id,
          publicId: qr.public_id,
          supportReference: qr.support_reference,
          batchCode: batch.batch_code,
        },
      ];
    });

  const profiles: ProBusinessProfileOption[] =
    eligibleDraftProfiles.map((profile) => ({
      businessProfileId: profile.id,
      businessName: profile.business_name,
      ownerUserId: profile.owner_user_id,
    }));

  // Only assigned/paused Pro identities with their matching
  // draft/paused profile are shown for initial activation.
  const assignedQrs: AssignedProQrOption[] =
    assignedRows.flatMap((qr) => {
      const batch = batchById.get(qr.batch_id);

      const profile = qr.business_profile_id
        ? profileById.get(qr.business_profile_id)
        : undefined;

      if (
        !batch ||
        !profile ||
        isTestBatch(batch) ||
        batch.hold_level !== "none" ||
        !eligibleBatchStatuses.includes(batch.status)
      ) {
        return [];
      }

      if (
        !(
          (qr.assignment_status === "assigned" &&
            profile.business_status === "draft") ||
          (qr.assignment_status === "paused" &&
            profile.business_status === "paused")
        )
      ) {
        return [];
      }

      return [
        {
          qrId: qr.id,
          publicId: qr.public_id,
          supportReference: qr.support_reference,
          batchCode: batch.batch_code,
          businessProfileId: profile.id,
          businessName: profile.business_name,
          assignmentStatus: qr.assignment_status,
          businessStatus: profile.business_status,
        },
      ];
    });

  return (
    <section className="mt-10 rounded-xl border p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">
          Pro QR assignment and activation
        </h2>

        <p className="mt-1 text-sm text-gray-600">
          Assign printed commercial stock to an approved customer&apos;s
          draft Pro profile. Activate the profile and QR separately
          after verifying the public page.
        </p>

        <p className="mt-2 text-xs text-gray-500">
          Test batches and held inventory are excluded. Basic and
          Pro share the same printed QR stock. The database performs
          the authoritative checks when an operation runs.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">
            1. Assign a printed Pro QR
          </h3>

          <p className="mt-1 text-sm text-gray-600">
            Eligible printed QR stock: {availableQrs.length}
            {" · "}
            Approved draft profiles: {profiles.length}
          </p>

          <ProQrAssignmentForm
            availableQrs={availableQrs}
            draftProfiles={profiles}
            initialOperationKey={randomUUID()}
          />
        </div>

        <div className="rounded-lg border p-4">
          <h3 className="font-semibold">
            2. Activate an assigned Pro QR
          </h3>

          <p className="mt-1 text-sm text-gray-600">
            Assigned Pro QR identities: {assignedQrs.length}
          </p>

          {assignedQrs.length === 0 ? (
            <p className="mt-4 rounded-lg border p-3 text-sm text-gray-600">
              No eligible assigned Pro QR identities are currently
              available for activation.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {assignedQrs.map((qr) => (
                <article
                  key={qr.qrId}
                  className="rounded-lg border p-3"
                >
                  <p className="font-medium">
                    {qr.businessName}
                  </p>

                  <p className="mt-1 break-all text-xs text-gray-500">
                    {qr.supportReference} · {qr.publicId}
                  </p>

                  <p className="mt-1 text-xs text-gray-500">
                    Batch: {qr.batchCode}
                  </p>

                  <p className="mt-1 text-xs text-gray-500">
                    Assignment: {qr.assignmentStatus}
                    {" · "}
                    Profile: {qr.businessStatus}
                  </p>

                  <ProQrActivationForm
                    qr={qr}
                    initialOperationKey={randomUUID()}
                  />
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
