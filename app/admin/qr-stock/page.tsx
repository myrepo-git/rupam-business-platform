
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

type QrDownload = QrRecord & {
  pngUrl: string | null;
  downloadError: string | null;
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

function isValidBatchCode(value: string): boolean {
  return /^RBP-[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(value);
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

async function getPngDownload(
  supabase: Awaited<ReturnType<typeof createClient>>,
  qr: QrRecord,
  batch: BatchRecord,
): Promise<{ url: string | null; error: string | null }> {
  const batchAvailable =
    isProductionBatch(batch) &&
    batch.hold_level === "none";

  const validAsset =
    Boolean(qr.asset_path) &&
    Boolean(qr.asset_sha256) &&
    /^[0-9a-f]{64}$/.test(qr.asset_sha256 ?? "") &&
    isValidAssetPath(
      qr.asset_path ?? "",
      batch.id,
      qr.public_id,
    );

  const eligible =
    batchAvailable &&
    ["generated", "quality_checked", "print_approved"].includes(
      batch.status,
    ) &&
    qr.inventory_status === "print_ready" &&
    qr.assignment_status === "unassigned" &&
    validAsset;

  if (!eligible || !qr.asset_path || !qr.asset_sha256) {
    return {
      url: null,
      error:
        "Not currently eligible for download. Check batch status, holds, assignment and asset registration.",
    };
  }

  const verified = await verifyStoredFile(
    supabase,
    qr.asset_path,
    qr.asset_sha256,
  );

  if (!verified) {
    return {
      url: null,
      error: "PNG integrity verification failed. Do not use this asset.",
    };
  }

  const { data, error } = await supabase.storage
    .from("qr-assets")
    .createSignedUrl(
      qr.asset_path,
      300,
      { download: `${qr.support_reference}.png` },
    );

  if (error || !data?.signedUrl) {
    return {
      url: null,
      error: "PNG verified, but a secure download link could not be created.",
    };
  }

  return { url: data.signedUrl, error: null };
}

async function getManifestDownload(
  supabase: Awaited<ReturnType<typeof createClient>>,
  batch: BatchRecord,
): Promise<{ url: string | null; error: string | null }> {
  const eligible =
    isProductionBatch(batch) &&
    batch.hold_level === "none" &&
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
    isValidManifestPath(batch.manifest_path ?? "", batch.id);

  if (!eligible || !batch.manifest_path || !batch.manifest_sha256) {
    return {
      url: null,
      error: "Manifest is unavailable or the batch is not eligible.",
    };
  }

  const verified = await verifyStoredFile(
    supabase,
    batch.manifest_path,
    batch.manifest_sha256,
  );

  if (!verified) {
    return {
      url: null,
      error: "Manifest integrity verification failed. Do not use this file.",
    };
  }

  const { data, error } = await supabase.storage
    .from("qr-assets")
    .createSignedUrl(
      batch.manifest_path,
      300,
      { download: `${batch.batch_code}-manifest.csv` },
    );

  if (error || !data?.signedUrl) {
    return {
      url: null,
      error: "Manifest verified, but a secure download link could not be created.",
    };
  }

  return { url: data.signedUrl, error: null };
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

  let batch: BatchRecord | null = null;
  let qrDownloads: QrDownload[] = [];
  let manifestUrl: string | null = null;
  let manifestError: string | null = null;
  let searchError: string | null = null;

  if (query) {
    const isBatchSearch = isValidBatchCode(query);
    const isIdentitySearch =
      isValidSupportReference(query) ||
      isValidPublicId(query);

    if (isBatchSearch) {
      const { data, error } = await supabase
        .from("qr_batches")
        .select(
          "id, batch_code, status, hold_level, is_test, manifest_path, manifest_sha256",
        )
        .eq("batch_code", query)
        .maybeSingle();

      if (error) {
        searchError = "Unable to search the QR batch.";
      } else if (!data) {
        searchError = "No matching QR batch was found.";
      } else {
        batch = data as BatchRecord;
      }

      if (batch && !isProductionBatch(batch)) {
        searchError = "Test batches are excluded from commercial QR downloads.";
        batch = null;
      }

      if (batch && !searchError) {
        const { data: records, error: qrError } = await supabase
          .from("qr_codes")
          .select(
            "id, public_id, support_reference, batch_id, inventory_status, assignment_status, product_mode, asset_path, asset_sha256",
          )
          .eq("batch_id", batch.id);

        if (qrError) {
          searchError = "The batch was found, but its QR identities could not be loaded.";
        } else {
          const qrRecords = (records ?? []) as QrRecord[];

          qrDownloads = await Promise.all(
            qrRecords.map(async (qr) => {
              const result = await getPngDownload(
                supabase,
                qr,
                batch!,
              );

              return {
                ...qr,
                pngUrl: result.url,
                downloadError: result.error,
              };
            }),
          );

          const manifest = await getManifestDownload(supabase, batch);
          manifestUrl = manifest.url;
          manifestError = manifest.error;
        }
      }
    } else if (isIdentitySearch) {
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
      } else if (!data) {
        searchError = "No matching QR identity was found.";
      } else {
        const qr = data as QrRecord;

        const { data: batchData, error: batchError } = await supabase
          .from("qr_batches")
          .select(
            "id, batch_code, status, hold_level, is_test, manifest_path, manifest_sha256",
          )
          .eq("id", qr.batch_id)
          .maybeSingle();

        if (batchError || !batchData) {
          searchError = "The QR was found, but its batch could not be loaded.";
        } else {
          batch = batchData as BatchRecord;

          if (!isProductionBatch(batch)) {
            searchError = "Test batches are excluded from commercial QR downloads.";
          } else {
            const result = await getPngDownload(supabase, qr, batch);

            qrDownloads = [{
              ...qr,
              pngUrl: result.url,
              downloadError: result.error,
            }];

            const manifest = await getManifestDownload(supabase, batch);
            manifestUrl = manifest.url;
            manifestError = manifest.error;
          }
        }
      }
    } else {
      searchError =
        "Enter a batch code, a QR support reference (QR- followed by 10 hexadecimal characters), or a 26-character public ID.";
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
            Search by batch code or individual QR identity and retrieve verified production assets.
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
        <h2 className="font-semibold">Find production QR stock</h2>

        <form method="GET" className="mt-4 flex flex-wrap gap-2">
          <input
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Batch code, QR-XXXXXXXXXX or public ID"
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
          Batch search displays all QR identities and the batch manifest.
          Individual search displays that QR and its batch manifest.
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

      {batch && !searchError && (
        <section className="mt-6 rounded-xl border p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs text-gray-500">Production batch</p>
              <h2 className="mt-1 text-xl font-semibold">
                {batch.batch_code}
              </h2>
            </div>
            <span className="rounded-full border px-3 py-1 text-xs capitalize">
              {batch.status.replaceAll("_", " ")}
            </span>
          </div>

          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-gray-500">Batch ID</dt>
              <dd className="mt-1 break-all font-mono text-xs">{batch.id}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Hold status</dt>
              <dd className="mt-1 capitalize">
                {batch.hold_level === "none" ? "No hold" : `${batch.hold_level} hold`}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">QR identities found</dt>
              <dd className="mt-1 font-semibold tabular-nums">
                {qrDownloads.length}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Download link expiry</dt>
              <dd className="mt-1">5 minutes</dd>
            </div>
          </dl>

          <div className="mt-6 border-t pt-5">
            <h3 className="font-semibold">Batch CSV manifest</h3>

            {manifestUrl ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
                <div>
                  <p className="text-sm font-medium">Verified batch CSV manifest</p>
                  <p className="mt-1 text-xs text-gray-500">
                    SHA-256 verified · QR identity and asset metadata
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
              <p className="mt-2 text-sm text-red-700">{manifestError}</p>
            )}
          </div>

          <div className="mt-6 border-t pt-5">
            <h3 className="font-semibold">Individual QR assets</h3>
            <p className="mt-1 text-sm text-gray-500">
              Each PNG is independently checked against its stored SHA-256 before a temporary download link is created.
            </p>

            {qrDownloads.length === 0 ? (
              <p className="mt-4 rounded-lg border p-4 text-sm text-gray-600">
                No QR identities were found in this batch.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {qrDownloads.map((qr) => (
                  <article
                    key={qr.id}
                    className="rounded-lg border p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-gray-500">Support reference</p>
                        <p className="font-semibold">{qr.support_reference}</p>

                        <p className="mt-3 text-xs text-gray-500">Permanent public ID</p>
                        <p className="mt-1 break-all font-mono text-xs">
                          {qr.public_id}
                        </p>
                      </div>

                      {qr.pngUrl ? (
                        <a
                          href={qr.pngUrl}
                          className="rounded-lg bg-black px-4 py-2 text-sm text-white"
                        >
                          Download PNG
                        </a>
                      ) : (
                        <span className="text-xs text-red-700">
                          Download unavailable
                        </span>
                      )}
                    </div>

                    <div className="mt-4 grid gap-2 text-xs text-gray-500 sm:grid-cols-2">
                      <p>
                        Inventory: {qr.inventory_status.replaceAll("_", " ")}
                      </p>
                      <p>
                        Assignment: {qr.assignment_status.replaceAll("_", " ")}
                      </p>
                    </div>

                    {qr.downloadError && (
                      <p className="mt-3 text-xs text-red-700">
                        {qr.downloadError}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>

          <p className="mt-5 border-t pt-4 text-xs text-gray-500">
            Download links expire after five minutes. Files remain private in Supabase Storage. Downloading does not change inventory, batch or assignment status.
          </p>
        </section>
      )}
    </main>
  );
}
