
"use client";

import { useActionState } from "react";
import {
  activateProQr,
  assignProQr,
  type ProQrOperationState,
} from "./pro-qr-actions";

export type ProQrInventoryOption = {
  qrId: string;
  publicId: string;
  supportReference: string;
  batchCode: string;
};

export type ProBusinessProfileOption = {
  businessProfileId: string;
  businessName: string;
  ownerUserId: string;
};

export type AssignedProQrOption = {
  qrId: string;
  publicId: string;
  supportReference: string;
  batchCode: string;
  businessProfileId: string;
  businessName: string;
  assignmentStatus: "assigned" | "paused";
  businessStatus: "draft" | "paused";
};

const inputClass =
  "w-full rounded-lg border bg-transparent px-3 py-2.5 text-sm";

function OperationFeedback({
  state,
}: {
  state: ProQrOperationState;
}) {
  if (state.status === "idle" || !state.message) {
    return null;
  }

  return (
    <p
      role="status"
      aria-live="polite"
      className={`rounded-lg border p-3 text-sm ${
        state.status === "success"
          ? "border-green-300 bg-green-50 text-green-900"
          : "border-red-300 bg-red-50 text-red-900"
      }`}
    >
      {state.message}
    </p>
  );
}

export function ProQrAssignmentForm({
  availableQrs,
  draftProfiles,
  initialOperationKey,
}: {
  availableQrs: ProQrInventoryOption[];
  draftProfiles: ProBusinessProfileOption[];
  initialOperationKey: string;
}) {
  const initialState: ProQrOperationState = {
    status: "idle",
    message: "",
    nextOperationKey: initialOperationKey,
  };

  const [state, formAction, pending] = useActionState(
    assignProQr,
    initialState,
  );

  const canAssign =
    availableQrs.length > 0 && draftProfiles.length > 0;

  return (
    <form action={formAction} className="mt-5 space-y-4">
      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
      />

      <div>
        <h3 className="font-medium">Assign a printed Pro QR</h3>
        <p className="mt-1 text-sm text-gray-600">
          Assign one eligible physical QR identity to one approved
          customer&apos;s draft business profile. Assignment does not
          activate the QR or public business page.
        </p>
      </div>

      <div className="rounded-lg border p-3 text-sm text-gray-600">
        <p>Eligible printed QR identities: {availableQrs.length}</p>
        <p className="mt-1">
          Draft Pro business profiles: {draftProfiles.length}
        </p>
      </div>

      {!canAssign ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-gray-600">
          Assignment requires both eligible printed commercial QR
          inventory and an approved customer&apos;s draft Pro business profile.
        </p>
      ) : (
        <>
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Printed physical QR</span>
            <select
              name="qrId"
              required
              defaultValue=""
              disabled={pending}
              className={inputClass}
            >
              <option value="" disabled>
                Select a printed Pro QR
              </option>

              {availableQrs.map((qr) => (
                <option key={qr.qrId} value={qr.qrId}>
                  {qr.supportReference} Â· {qr.publicId} Â· {qr.batchCode}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">
              Approved customer&apos;s draft business profile
            </span>
            <select
              name="businessProfileId"
              required
              defaultValue=""
              disabled={pending}
              className={inputClass}
            >
              <option value="" disabled>
                Select a draft Pro profile
              </option>

              {draftProfiles.map((profile) => (
                <option
                  key={profile.businessProfileId}
                  value={profile.businessProfileId}
                >
                  {profile.businessName} Â· Owner{" "}
                  {profile.ownerUserId.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Assigning QR..." : "Assign Pro QR"}
          </button>
        </>
      )}

      <OperationFeedback state={state} />
    </form>
  );
}

export function ProQrActivationForm({
  qr,
  initialOperationKey,
}: {
  qr: AssignedProQrOption;
  initialOperationKey: string;
}) {
  const initialState: ProQrOperationState = {
    status: "idle",
    message: "",
    nextOperationKey: initialOperationKey,
  };

  const [state, formAction, pending] = useActionState(
    activateProQr,
    initialState,
  );

  const eligibleForActivation =
    qr.assignmentStatus === "assigned" &&
    qr.businessStatus === "draft";

  return (
    <form
      action={formAction}
      className="mt-4 space-y-3 border-t pt-4"
    >
      <input
        type="hidden"
        name="operationKey"
        value={state.nextOperationKey}
      />

      <input
        type="hidden"
        name="qrId"
        value={qr.qrId}
      />

      <div className="text-sm">
        <p className="font-medium">{qr.businessName}</p>
        <p className="mt-1 break-all text-xs text-gray-500">
          {qr.supportReference} Â· {qr.publicId}
        </p>
        <p className="mt-1 text-xs text-gray-500">
          Batch: {qr.batchCode}
        </p>
      </div>

      {!eligibleForActivation ? (
        <p className="rounded-lg border p-3 text-sm text-gray-600">
          This QR and business profile are not in the matching
          assigned and draft states required for initial activation.
        </p>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="publicPageVerified"
              required
              disabled={pending}
              className="mt-1"
            />
            <span>
              I have reviewed the business profile details and
              confirmed that the public Pro page is ready for
              activation.
            </span>
          </label>

          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-black px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Activating..." : "Activate Pro QR and page"}
          </button>
        </>
      )}

      <OperationFeedback state={state} />
    </form>
  );
}
