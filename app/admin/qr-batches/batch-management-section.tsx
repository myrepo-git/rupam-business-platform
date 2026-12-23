
import { randomUUID } from "node:crypto";
import { createClient } from "@/utils/supabase/server";
import QrBatchTransitionForm from "./batch-transition-form";
import IndividualPrintForm from "./individual-print-form";

type Batch = {
  id: string;
  batch_code: string;
  status: string;
  hold_level: string;
  planned_count: number;
  created_at: string;
  is_test: boolean;
};

type QrState = {
  id: string;
  batch_id: string;
  public_id: string;
  support_reference: string;
  inventory_status: string;
  assignment_status: string;
  asset_path: string | null;
  asset_sha256: string | null;
};

type BatchCounts = {
  generated: number;
  printReady: number;
  printed: number;
  voided: number;
  assigned: number;
};

type BatchActionOption = {
  value: string;
  label: string;
};

function isTestBatch(batch: Batch): boolean {
  return (
    batch.is_test === true ||
    batch.batch_code.toUpperCase().startsWith("RBP-TEST-")
  );
}

function emptyCounts(): BatchCounts {
  return {
    generated: 0,
    printReady: 0,
    printed: 0,
    voided: 0,
    assigned: 0,
  };
}

function actionOptions(
  batch: Batch,
  counts: BatchCounts,
): BatchActionOption[] {
  if (batch.hold_level !== "none") {
    return [
      {
        value: "release_hold",
        label: "Release current hold",
      },
    ];
  }

  if (
    batch.status === "closed" ||
    batch.status === "quarantined"
  ) {
    return [];
  }

  const holdOptions: BatchActionOption[] = [
    {
      value: "set_inventory_hold",
      label: "Apply inventory hold",
    },
    {
      value: "set_security_hold",
      label: "Apply security hold",
    },
  ];

  if (isTestBatch(batch)) {
    return holdOptions;
  }

  const options: BatchActionOption[] = [];

  if (batch.status === "generated") {
    options.push({
      value: "quality_check",
      label: "Run quality check",
    });
  } else if (batch.status === "quality_checked") {
    options.push({
      value: "approve_print",
      label: "Approve for printing",
    });
  } else if (batch.status === "print_approved") {
    if (counts.printReady > 0) {
      options.push({
        value: "mark_printed",
        label: "Confirm remaining batch printing",
      });
    } else if (
      counts.printed + counts.voided === batch.planned_count
    ) {
      options.push({
        value: "close",
        label: "Close reconciled batch",
      });
    }
  } else if (batch.status === "printed") {
    options.push({
      value: "close",
      label: "Close batch",
    });
  }

  options.push(...holdOptions);

  return options;
}

function Count({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">
        {value}
      </p>
    </div>
  );
}

export default async function QrBatchManagementSection() {
  const supabase = await createClient();

  const { data: batchData, error: batchError } = await supabase
    .from("qr_batches")
    .select(
      "id, batch_code, status, hold_level, planned_count, created_at, is_test",
    )
    .order("created_at", { ascending: false })
    .limit(30);

  if (batchError) {
    return (
      <section className="mt-10 rounded-xl border p-5">
        <h2 className="text-xl font-semibold">
          QR batch management
        </h2>
        <p className="mt-2 text-sm text-red-700">
          Unable to load batches: {batchError.message}
        </p>
      </section>
    );
  }

  const batches = (batchData ?? []) as Batch[];

  let qrStates: QrState[] = [];
  let qrError: string | null = null;

  if (batches.length > 0) {
    const inventoryResults = await Promise.all(
      batches.map(async (batch) => {
        const { data, error } = await supabase
          .from("qr_codes")
          .select(
            "id, batch_id, public_id, support_reference, inventory_status, assignment_status, asset_path, asset_sha256",
          )
          .eq("batch_id", batch.id)
          .order("created_at", { ascending: true })
          .limit(500);

        return { data, error };
      }),
    );

    const failed = inventoryResults.find(
      (result) => result.error,
    );

    if (failed?.error) {
      qrError = failed.error.message;
    } else {
      qrStates = inventoryResults.flatMap(
        (result) => (result.data ?? []) as QrState[],
      );
    }
  }

  const counts = new Map<string, BatchCounts>();

  for (const batch of batches) {
    counts.set(batch.id, emptyCounts());
  }

  for (const qr of qrStates) {
    const current = counts.get(qr.batch_id);

    if (!current) {
      continue;
    }

    if (qr.inventory_status === "generated") {
      current.generated += 1;
    } else if (qr.inventory_status === "print_ready") {
      current.printReady += 1;
    } else if (qr.inventory_status === "printed") {
      current.printed += 1;
    } else if (qr.inventory_status === "voided") {
      current.voided += 1;
    }

    if (qr.assignment_status !== "unassigned") {
      current.assigned += 1;
    }
  }

  return (
    <section className="mt-10 rounded-xl border p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">
          QR batch management
        </h2>

        <p className="mt-1 text-sm text-gray-600">
          Track digital QR generation, physical printing and
          commercial inventory readiness.
        </p>
      </div>

      {qrError && (
        <p className="mt-4 rounded-lg border border-red-200 p-3 text-sm text-red-700">
          Inventory counts could not be loaded. Batch actions are
          disabled until the inventory can be checked: {qrError}
        </p>
      )}

      {batches.length === 0 ? (
        <p className="mt-5 text-sm text-gray-500">
          No QR batches have been created.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          {batches.map((batch) => {
            const batchCounts =
              counts.get(batch.id) ?? emptyCounts();

            const testBatch = isTestBatch(batch);

            const options = actionOptions(
              batch,
              batchCounts,
            );

            const batchQrs = qrStates.filter(
              (qr) => qr.batch_id === batch.id,
            );

            const individuallyPrintable =
              !testBatch &&
              !qrError &&
              batch.status === "print_approved" &&
              batch.hold_level === "none"
                ? batchQrs.filter(
                    (qr) =>
                      qr.inventory_status === "print_ready" &&
                      qr.assignment_status === "unassigned" &&
                      Boolean(qr.asset_path) &&
                      Boolean(qr.asset_sha256),
                  )
                : [];

            const inventoryReconciled =
              batchCounts.generated +
                batchCounts.printReady +
                batchCounts.printed +
                batchCounts.voided ===
              batch.planned_count;

            return (
              <article
                key={batch.id}
                className="rounded-xl border p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">
                      {batch.batch_code}
                    </h3>

                    <p className="mt-1 text-xs text-gray-500">
                      Created{" "}
                      {new Date(
                        batch.created_at,
                      ).toLocaleString("en-IN")}
                    </p>

                    {testBatch && (
                      <p className="mt-2 text-xs font-medium text-amber-800">
                        Test batch — permanently excluded from
                        commercial inventory.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full border px-3 py-1 capitalize">
                      {batch.status.replaceAll("_", " ")}
                    </span>

                    <span
                      className={`rounded-full border px-3 py-1 capitalize ${
                        batch.hold_level !== "none"
                          ? "border-amber-400 text-amber-800"
                          : ""
                      }`}
                    >
                      {batch.hold_level === "none"
                        ? "No hold"
                        : `${batch.hold_level} hold`}
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <Count
                    label="Planned"
                    value={batch.planned_count}
                  />

                  <Count
                    label="Generated"
                    value={batchCounts.generated}
                  />

                  <Count
                    label="Print-ready"
                    value={batchCounts.printReady}
                  />

                  <Count
                    label="Printed"
                    value={batchCounts.printed}
                  />

                  <Count
                    label="Voided"
                    value={batchCounts.voided}
                  />
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
                  <span>
                    Assigned identities: {batchCounts.assigned}
                  </span>

                  <span>
                    {inventoryReconciled
                      ? "Inventory quantity reconciled"
                      : "Inventory quantity not yet reconciled"}
                  </span>
                </div>

                {individuallyPrintable.length > 0 && (
                  <div className="mt-5 border-t pt-4">
                    <h4 className="font-medium">
                      Confirm individual physical printing
                    </h4>

                    <p className="mt-1 text-xs text-gray-500">
                      Confirm an identity only after its exact
                      physical stand has been printed and checked.
                    </p>

                    <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
                      {individuallyPrintable.map((qr) => (
                        <IndividualPrintForm
                          key={qr.id}
                          qrId={qr.id}
                          supportReference={qr.support_reference}
                          operationKey={randomUUID()}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {!testBatch &&
                  !qrError &&
                  batch.status === "print_approved" &&
                  batchCounts.printReady > 0 && (
                    <p className="mt-3 text-xs text-gray-600">
                      You may confirm stands individually above.
                      Use the batch confirmation only after all
                      remaining print-ready stands have actually
                      been printed and checked.
                    </p>
                  )}

                {!qrError && (
                  <QrBatchTransitionForm
                    batchId={batch.id}
                    operationKey={randomUUID()}
                    options={options}
                  />
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
