
import { createHash } from "node:crypto";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import LogoutButton from "@/app/dashboard/logout-button";

export const instant = false;

type SearchParams = Promise<{ q?: string }>;

type QrRecord = {
  id: string;
  public_id: string;
  support_reference: string;
  batch_id: string;
  inventory_status: string;
  assignment_status: string;
  product_mode: string | null;
  asset_path: string | null;
  asset_sha256: string | null;
};

type BatchRecord = {
  id: string;
  batch_code: string;
  status: string;
  hold_level: string;
  is_test: boolean;
  manifest_path: string | null;
  manifest_sha256: string | null;
};

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function isValidPublicId(value: string): boolean {
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
}

function isValidSupportReference(value: string): boolean {
  return /^QR-[0-9A-F]{10}$/.test(value);
}

function isProductionBatch(batch: BatchRecord): boolean {
  return (
    !batch.is_test &&
    !batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
  );
}

function isValidAssetPath(
  path: string,
  batchId: string,
  publicId: string,
): boolean {
  return new RegExp(
    `^batches/${batchId}/[0-9a-f]{12}/${publicId}\\.png$`,
  ).test(path);
}

function isValidManifestPath(
  path: string,
  batchId: string,
): boolean {
  return new RegExp(
    `^batches/${batchId}/[0-9a-f]{12}/manifest\\.csv$`,
  ).test(path);
}

async function verifyStoredFile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  path: string,
  expectedHash: string,
): Promise<boolean> {
  const { data, error } = await supabase.storage
    .from("qr-assets")
    .download(path);

  if (error || !data) {
    return false;
  }

  const buffer = Buffer.from(await data.arrayBuffer());

  return sha256(buffer) === expectedHash;
}

export default async function AdminQrStockPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await connection();

  const params = await searchParams;
  const query = (params.q ?? "").trim().toUpperCase();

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
    .select("role, account_status")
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

  let qr: QrRecord | null = null;
  let batch: BatchRecord | null = null;
  let searchError: string | null = null;
  let pngUrl: string | null = null;
  let manifestUrl: string | null = null;

  if (query) {
    if (
      isValidSupportReference(query) ||
      isValidPublicId(query)
    ) {
      const column = isValidSupportReference(query)
        ? "support_reference"
        : "public_id";

      const { data, error } = await supabase
        .from("qr_codes")
        .select(
          "id, public_id, support_reference, batch_id, inventory_status, assignment_status, product_mode, asset_path, asset_sha256",
        )
        .eq(column, query)
        .maybeSingle();

      if (error) {
        searchError = "Unable to search QR inventory.";
      } else {
        qr = (data as QrRecord | null) ?? null;
      }
    } else {
      searchError =
        "Enter a valid support reference (QR- followed by 10 hexadecimal characters) or a 26-character public ID.";
    }

    if (!searchError && !qr) {
      searchError = "No matching QR identity was found.";
    }
  }

  if (qr) {
    const { data, error } = await supabase
      .from("qr_batches")
      .select(
        "id, batch_code, status, hold_level, is_test, manifest_path, manifest_sha256",
      )
      .eq("id", qr.batch_id)
      .maybeSingle();

    if (error || !data) {
      searchError =
        "The QR was found, but its production batch could not be loaded.";
    } else {
      batch = data as BatchRecord;
    }
  }

  if (qr && batch && !searchError) {
    const batchAvailable =
      isProductionBatch(batch) &&
      batch.hold_level === "none";

    const validQrAsset =
      Boolean(qr.asset_path) &&
      Boolean(qr.asset_sha256) &&
      /^[0-9a-f]{64}$/.test(qr.asset_sha256 ?? "") &&
      isValidAssetPath(
        qr.asset_path ?? "",
        batch.id,
        qr.public_id,
      );

    const canDownloadPng =
      batchAvailable &&
      ["generated", "quality_checked", "print_approved"].includes(
        batch.status,
      ) &&
      qr.inventory_status === "print_ready" &&
      qr.assignment_status === "unassigned" &&
      validQrAsset;

    if (canDownloadPng && qr.asset_path && qr.asset_sha256) {
      const verified = await verifyStoredFile(
        supabase,
        qr.asset_path,
        qr.asset_sha256,
      );

      if (!verified) {
        searchError =
          "PNG integrity verification failed. The file is missing or its SHA-256 does not match the database. Do not use this asset.";
      } else {
        const { data, error } = await supabase.storage
          .from("qr-assets")
          .createSignedUrl(
            qr.asset_path,
            300,
            { download: `${qr.support_reference}.png` },
          );

        if (error || !data?.signedUrl) {
          searchError =
            "The PNG passed integrity verification, but its secure download link could not be created.";
        } else {
          pngUrl = data.signedUrl;
        }
      }
    }

    const validManifest =
      batchAvailable &&
      [
        "generated",
        "quality_checked",
        "print_approved",
        "printed",
        "closed",
      ].includes(batch.status) &&
      Boolean(batch.manifest_path) &&
      Boolean(batch.manifest_sha256) &&
      /^[0-9a-f]{64}$/.test(batch.manifest_sha256 ?? "") &&
      isValidManifestPath(
        batch.manifest_path ?? "",
        batch.id,
      );

    if (
      validManifest &&
      batch.manifest_path &&
      batch.manifest_sha256
    ) {
      const verified = await verifyStoredFile(
        supabase,
        batch.manifest_path,
        batch.manifest_sha256,
      );

      if (!verified) {
        searchError =
          "CSV manifest integrity verification failed. The file is missing or its SHA-256 does not match the database.";
      } else {
        const { data, error } = await supabase.storage
          .from("qr-assets")
          .createSignedUrl(
            batch.manifest_path,
            300,
            { download: `${batch.batch_code}-manifest.csv` },
          );

        if (error || !data?.signedUrl) {
          searchError =
            "The CSV passed integrity verification, but its secure download link could not be created.";
        } else {
          manifestUrl = data.signedUrl;
        }
      }
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-gray-500">
            Rupam Barman · Administration
          </p>

          <h1 className="mt-1 text-3xl font-semibold">
            QR stock lookup
          </h1>

          <p className="mt-2 text-sm text-gray-600">
            Find a production QR identity and retrieve verified QR assets.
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

      <section className="mt-8 rounded-xl border p-5">
        <h2 className="font-semibold">Find a QR identity</h2>

        <form method="GET" className="mt-4 flex flex-wrap gap-2">
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="QR-XXXXXXXXXX or public ID"
            className="min-w-0 flex-1 rounded-lg border px-3 py-3 text-sm"
            autoComplete="off"
            spellCheck={false}
          />

          <button
            type="submit"
            className="rounded-lg bg-black px-5 py-3 text-sm text-white"
          >
            Search
          </button>

          {query && (
            <Link
              href="/admin/qr-stock"
              className="rounded-lg border px-4 py-3 text-sm"
            >
              Clear
            </Link>
          )}
        </form>

        <p className="mt-2 text-xs text-gray-500">
          Search using the support reference or permanent public QR ID.
        </p>
      </section>

      {searchError && (
        <div
          role="status"
          className="mt-5 rounded-xl border border-red-200 p-4 text-sm text-red-700"
        >
          {searchError}
        </div>
      )}

      {qr && batch && (
        <section className="mt-6 rounded-xl border p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-gray-500">
                Support reference
              </p>

              <h2 className="mt-1 text-xl font-semibold">
                {qr.support_reference}
              </h2>
            </div>

            <span className="rounded-full border px-3 py-1 text-xs capitalize">
              {qr.inventory_status.replaceAll("_", " ")}
            </span>
          </div>

          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-gray-500">Permanent public ID</dt>
              <dd className="mt-1 break-all font-mono text-xs">
                {qr.public_id}
              </dd>
            </div>

            <div>
              <dt className="text-gray-500">Batch</dt>
              <dd className="mt-1 font-medium">
                {batch.batch_code}
              </dd>
            </div>

            <div>
              <dt className="text-gray-500">Batch status</dt>
              <dd className="mt-1 capitalize">
                {batch.status.replaceAll("_", " ")}
              </dd>
            </div>

            <div>
              <dt className="text-gray-500">Hold status</dt>
              <dd className="mt-1 capitalize">
                {batch.hold_level === "none"
                  ? "No hold"
                  : `${batch.hold_level} hold`}
              </dd>
            </div>

            <div>
              <dt className="text-gray-500">Assignment</dt>
              <dd className="mt-1 capitalize">
                {qr.assignment_status.replaceAll("_", " ")}
              </dd>
            </div>

            <div>
              <dt className="text-gray-500">Product mode</dt>
              <dd className="mt-1 capitalize">
                {qr.product_mode ?? "Not assigned"}
              </dd>
            </div>
          </dl>

          {batch.is_test && (
            <p className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              This is test inventory. Commercial downloads are disabled.
            </p>
          )}

          <div className="mt-6 space-y-3 border-t pt-5">
            <h3 className="font-semibold">Available downloads</h3>

            {pngUrl ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
                <div>
                  <p className="text-sm font-medium">
                    Verified individual QR PNG
                  </p>

                  <p className="mt-1 text-xs text-gray-500">
                    1024 × 1024 · SHA-256 verified
                  </p>
                </div>

                <a
                  href={pngUrl}
                  className="rounded-lg bg-black px-4 py-2 text-sm text-white"
                >
                  Download PNG
                </a>
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                Individual PNG is unavailable. It may not yet be generated,
                the batch may be held, or the QR may no longer be unassigned.
              </p>
            )}

            {manifestUrl ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
                <div>
                  <p className="text-sm font-medium">
                    Verified batch CSV manifest
                  </p>

                  <p className="mt-1 text-xs text-gray-500">
                    SHA-256 verified · Batch QR identity and asset metadata
                  </p>
                </div>

                <a
                  href={manifestUrl}
                  className="rounded-lg border px-4 py-2 text-sm"
                >
                  Download CSV
                </a>
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                The batch manifest is unavailable or has not yet been generated.
              </p>
            )}
          </div>

          <p className="mt-5 border-t pt-4 text-xs text-gray-500">
            Download links expire after five minutes. Files remain private
            in Supabase Storage. Download access does not change inventory
            or assignment status.
          </p>
        </section>
      )}
    </main>
  );
}
