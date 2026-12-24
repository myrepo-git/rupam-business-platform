
"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";

type SocialLink = {
  id: string;
  key: string;
  label: string;
  url: string;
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
};

type Props = {
  business: BusinessProfile;
};

const MAX_LOGO_SIZE = 10 * 1024 * 1024;
const MAX_LOGO_DIMENSION = 800;
const MAX_LOGO_PIXELS = 40_000_000;

const LOGO_TARGET_SIZE = 50 * 1024;
const LOGO_SOFT_MAX_SIZE = 80 * 1024;

const ACCEPTED_LOGO_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const KNOWN_LABELS: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  x: "X",
  twitter: "X",
};

function labelFromKey(key: string): string {
  const normalized = key.trim().toLowerCase();

  if (KNOWN_LABELS[normalized]) return KNOWN_LABELS[normalized];

  return key
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function keyFromLabel(label: string): string {
  const normalized = label.trim().toLowerCase();

  const known = Object.entries(KNOWN_LABELS).find(
    ([, displayLabel]) => displayLabel.toLowerCase() === normalized
  );

  if (known) return known[0];

  return normalized
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

function initialSocialLinks(
  value: Record<string, unknown> | null
): SocialLink[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }

  return Object.entries(value)
    .filter(
      ([key, url]) =>
        key.trim().length > 0 &&
        typeof url === "string" &&
        url.trim().length > 0
    )
    .map(([key, url], index) => ({
      id: `existing-${index}`,
      key,
      label: labelFromKey(key),
      url: (url as string).trim(),
    }));
}

function isValidHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function canvasToWebp(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Unable to process the selected logo."));
          return;
        }

        if (blob.type !== "image/webp") {
          reject(
            new Error(
              "Your browser cannot create WebP images. Please use an updated browser."
            )
          );
          return;
        }

        resolve(blob);
      },
      "image/webp",
      quality
    );
  });
}

function formatImageSize(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function optimizeBusinessLogo(source: File): Promise<File> {
  if (typeof createImageBitmap !== "function") {
    throw new Error(
      "Your browser does not support automatic image optimization. Please use an updated browser."
    );
  }

  let bitmap: ImageBitmap | null = null;

  try {
    bitmap = await createImageBitmap(source);

    const originalWidth = bitmap.width;
    const originalHeight = bitmap.height;

    if (
      originalWidth < 1 ||
      originalHeight < 1 ||
      originalWidth * originalHeight > MAX_LOGO_PIXELS
    ) {
      throw new Error(
        "This image has unusually large dimensions. Please choose a smaller image."
      );
    }

    const longestSide = Math.max(originalWidth, originalHeight);
    const firstDimension = Math.min(longestSide, MAX_LOGO_DIMENSION);

    const dimensionCandidates = [
      ...new Set(
        [1, 0.9, 0.8, 0.7].map((factor) =>
          Math.max(
            Math.min(firstDimension, 160),
            Math.round(firstDimension * factor)
          )
        )
      ),
    ];

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: true });

    if (!context) {
      throw new Error("Unable to initialize image processing.");
    }

    const qualities = [0.92, 0.88, 0.84, 0.8];

    let preferredFallback: Blob | null = null;
    let smallestOutput: Blob | null = null;

    for (const maxDimension of dimensionCandidates) {
      const scale = Math.min(1, maxDimension / longestSide);

      const outputWidth = Math.max(
        1,
        Math.round(originalWidth * scale)
      );

      const outputHeight = Math.max(
        1,
        Math.round(originalHeight * scale)
      );

      canvas.width = outputWidth;
      canvas.height = outputHeight;

      context.clearRect(0, 0, outputWidth, outputHeight);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";

      context.drawImage(
        bitmap,
        0,
        0,
        outputWidth,
        outputHeight
      );

      let dimensionFallback: Blob | null = null;

      for (const quality of qualities) {
        const output = await canvasToWebp(canvas, quality);

        if (!smallestOutput || output.size < smallestOutput.size) {
          smallestOutput = output;
        }

        if (output.size <= LOGO_TARGET_SIZE) {
          const baseName =
            source.name.replace(/\.[^.]+$/, "").replace(
              /[^a-zA-Z0-9_-]/g,
              "-"
            ) || "business-logo";

          return new File(
            [output],
            `${baseName}.webp`,
            {
              type: "image/webp",
              lastModified: Date.now(),
            }
          );
        }

        if (
          output.size <= LOGO_SOFT_MAX_SIZE &&
          !dimensionFallback
        ) {
          dimensionFallback = output;
        }
      }

      if (!preferredFallback && dimensionFallback) {
        preferredFallback = dimensionFallback;
      }
    }

    const finalOutput = preferredFallback ?? smallestOutput;

    if (!finalOutput) {
      throw new Error("Unable to generate the optimized logo.");
    }

    const baseName =
      source.name.replace(/\.[^.]+$/, "").replace(
        /[^a-zA-Z0-9_-]/g,
        "-"
      ) || "business-logo";

    return new File(
      [finalOutput],
      `${baseName}.webp`,
      {
        type: "image/webp",
        lastModified: Date.now(),
      }
    );
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }

    throw new Error("Unable to decode or optimize the selected image.");
  } finally {
    bitmap?.close();
  }
}

export default function BusinessProfileForm({ business }: Props) {
  const [businessName, setBusinessName] = useState(business.business_name);
  const [description, setDescription] = useState(business.description ?? "");
  const [phone, setPhone] = useState(business.phone ?? "");
  const [whatsapp, setWhatsapp] = useState(business.whatsapp_number ?? "");
  const [address, setAddress] = useState(business.address ?? "");
  const [mapsUrl, setMapsUrl] = useState(business.maps_url ?? "");
  const [googleReviewUrl, setGoogleReviewUrl] = useState(
    business.google_review_url ?? ""
  );

  const [websiteUrl, setWebsiteUrl] = useState(business.website_url ?? "");

  const [socialLinks, setSocialLinks] = useState<SocialLink[]>(() =>
    initialSocialLinks(business.social_links)
  );

  const [logoPath, setLogoPath] = useState(business.logo_path);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [processingLogo, setProcessingLogo] = useState(false);
  const [removeLogo, setRemoveLogo] = useState(false);

  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(
    null
  );

  const previewUrlRef = useRef<string | null>(null);

  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const currentLogoUrl = useMemo(() => {
    if (!logoPath) return null;

    return createClient()
      .storage.from("public-assets")
      .getPublicUrl(logoPath).data.publicUrl;
  }, [logoPath]);

  // Revoke the current preview URL when the component unmounts.
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  function clearPreviewUrl() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }

    setSelectedPreviewUrl(null);
  }

  function updateSocialLink(
    id: string,
    field: "label" | "url",
    value: string
  ) {
    setSocialLinks((current) =>
      current.map((link) =>
        link.id === id ? { ...link, [field]: value } : link
      )
    );
  }

  function addSocialLink() {
    if (socialLinks.length >= 20) {
      setMessage("You can add up to 20 profile links.");
      return;
    }

    setSocialLinks((current) => [
      ...current,
      {
        id: `new-${crypto.randomUUID()}`,
        key: "",
        label: "",
        url: "",
      },
    ]);

    setMessage("");
  }

  function removeSocialLink(id: string) {
    setSocialLinks((current) => current.filter((link) => link.id !== id));
  }

  async function handleLogoSelection(file: File | undefined) {
    setMessage("");

    if (!file) return;

    if (!ACCEPTED_LOGO_TYPES.has(file.type)) {
      setMessage("Choose a JPEG, PNG, WebP or AVIF image.");
      return;
    }

    if (file.size === 0) {
      setMessage("The selected logo file is empty.");
      return;
    }

    if (file.size > MAX_LOGO_SIZE) {
      setMessage("Your original logo must be 10 MB or smaller.");
      return;
    }

    setProcessingLogo(true);
    setMessage("Optimizing your logo...");

    try {
      const optimizedFile = await optimizeBusinessLogo(file);

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }

      const objectUrl = URL.createObjectURL(optimizedFile);
      previewUrlRef.current = objectUrl;

      setSelectedPreviewUrl(objectUrl);
      setLogoFile(optimizedFile);
      setRemoveLogo(false);

      setMessage(
        `Logo optimized successfully. Final size: ${formatImageSize(
          optimizedFile.size
        )}.`
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to optimize the selected logo."
      );
    } finally {
      setProcessingLogo(false);
    }
  }

  function clearSelectedLogo() {
    clearPreviewUrl();
    setLogoFile(null);
    setMessage("");
  }

  function requestLogoRemoval() {
    clearPreviewUrl();
    setLogoFile(null);
    setRemoveLogo(true);
    setMessage("Logo removal selected. Save the profile to confirm.");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (!businessName.trim()) {
      setMessage("Business name is required.");
      return;
    }

    const standardUrls = [
      { label: "Google Maps", value: mapsUrl },
      { label: "Google Review", value: googleReviewUrl },
      { label: "Business website", value: websiteUrl },
    ];

    for (const item of standardUrls) {
      if (item.value.trim() && !isValidHttpsUrl(item.value.trim())) {
        setMessage(`${item.label} link must be a valid HTTPS URL.`);
        return;
      }
    }

    const preparedLinks: Record<string, string> = {};

    for (const link of socialLinks) {
      const label = link.label.trim();
      const url = link.url.trim();

      if (!label && !url) continue;

      if (!label || !url) {
        setMessage("Enter both a name and URL for each profile link.");
        return;
      }

      if (label.length > 50) {
        setMessage("Profile link names must be 50 characters or fewer.");
        return;
      }

      if (!isValidHttpsUrl(url)) {
        setMessage(`Enter a valid HTTPS URL for "${label}".`);
        return;
      }

      const originalLabel = link.key ? labelFromKey(link.key) : "";

      const key =
        link.key && label === originalLabel
          ? link.key
          : keyFromLabel(label);

      if (!key) {
        setMessage(`The name "${label}" cannot be used as a link label.`);
        return;
      }

      if (Object.hasOwn(preparedLinks, key)) {
        setMessage(
          `The profile link "${label}" duplicates another link. Use a different name.`
        );
        return;
      }

      preparedLinks[key] = url;
    }

    setLoading(true);

    const supabase = createClient();
    let uploadedLogoPath: string | null = null;

    try {
      const previousLogoPath = logoPath;
      let nextLogoPath = removeLogo ? null : logoPath;

      // Upload the optimized WebP logo first, using a unique object path.
      if (logoFile) {
        if (
          logoFile.type !== "image/webp" ||
          logoFile.size === 0 ||
          logoFile.size > MAX_LOGO_SIZE
        ) {
          throw new Error("The optimized logo file is invalid.");
        }

        const newPath =
          `business-logos/${business.id}/${crypto.randomUUID()}.webp`;

        const { error: uploadError } = await supabase.storage
          .from("public-assets")
          .upload(newPath, logoFile, {
            cacheControl: "31536000",
            contentType: "image/webp",
            upsert: false,
          });

        if (uploadError) throw uploadError;

        uploadedLogoPath = newPath;
        nextLogoPath = newPath;
      }

      const { data, error } = await supabase.rpc(
        "customer_update_business_profile",
        {
          p_operation_key: crypto.randomUUID(),
          p_business_profile_id: business.id,
          p_business_name: businessName.trim(),
          p_description: description.trim() || null,
          p_logo_path: nextLogoPath,
          p_phone: phone.trim() || null,
          p_whatsapp_number: whatsapp.trim() || null,
          p_address: address.trim() || null,
          p_maps_url: mapsUrl.trim() || null,
          p_website_url: websiteUrl.trim() || null,
          p_google_review_url: googleReviewUrl.trim() || null,
          p_social_links: preparedLinks,
        }
      );

      if (error) throw error;

      if (
        !data ||
        data.business_profile_id !== business.id ||
        data.updated !== true
      ) {
        throw new Error("The database returned an unexpected update result.");
      }

      // The profile now references the new path (or no logo).
      setLogoPath(nextLogoPath);
      setLogoFile(null);
      clearPreviewUrl();
      setRemoveLogo(false);

      // Delete the old logo only after the profile update succeeds.
      if (previousLogoPath && previousLogoPath !== nextLogoPath) {
        const { error: removalError } = await supabase.storage
          .from("public-assets")
          .remove([previousLogoPath]);

        if (removalError) {
          setMessage(
            "Profile saved successfully. The previous logo could not be cleaned up and may need admin attention."
          );
        } else {
          setMessage("Business profile updated successfully.");
        }
      } else {
        setMessage("Business profile updated successfully.");
      }
    } catch (error) {
      // Remove a newly uploaded object if the profile update failed.
      if (uploadedLogoPath) {
        await supabase.storage
          .from("public-assets")
          .remove([uploadedLogoPath])
          .catch(() => undefined);
      }

      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to update your business profile."
      );
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "mt-2 w-full rounded-lg border border-gray-300 bg-white p-3 text-sm text-gray-900";

  return (
    <section className="mt-8 rounded-xl border p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Business profile</h2>
          <p className="mt-1 text-sm text-gray-600">
            Manage the information and links displayed on your public QR page.
          </p>
        </div>

        <span className="rounded-full border px-3 py-1 text-xs capitalize">
          {business.business_status}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        <div>
          <label className="text-sm font-medium" htmlFor="business-name">
            Business name *
          </label>
          <input
            id="business-name"
            required
            maxLength={160}
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label className="text-sm font-medium" htmlFor="description">
            Business description
          </label>
          <textarea
            id="description"
            rows={4}
            maxLength={3000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Describe your business and what you offer."
            className={inputClass}
          />
        </div>

        {/* Smart QR Pro business logo */}
        <div className="rounded-xl border border-gray-200 p-4">
          <h3 className="text-sm font-semibold">Business logo</h3>
          <p className="mt-1 text-xs leading-5 text-gray-600">
            Upload your business logo to display it on your public QR page.
            JPEG, PNG, WebP or AVIF. Original file limit: 10 MB.
            Images are automatically optimized to lightweight WebP.
          </p>

          {(selectedPreviewUrl || (!removeLogo && currentLogoUrl)) && (
            <div className="mt-4 flex items-center gap-4">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-gray-50 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedPreviewUrl || currentLogoUrl || ""}
                  alt="Business logo preview"
                  className="h-full w-full object-contain"
                />
              </div>

              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {selectedPreviewUrl ? "New logo preview" : "Current logo"}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {logoFile
                    ? logoFile.name
                    : "Your saved business logo"}
                </p>
              </div>
            </div>
          )}

          {removeLogo && (
            <p className="mt-3 text-sm text-amber-700">
              Logo removal is selected. Save the profile to confirm.
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center rounded-lg border px-4 py-2 text-sm font-medium hover:bg-gray-50">
              {logoFile || (logoPath && !removeLogo)
                ? "Choose another logo"
                : "Upload logo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="sr-only"
                disabled={
                  loading ||
                  processingLogo ||
                  business.business_status === "retired"
                }
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  handleLogoSelection(file);
                }}
              />
            </label>

            {logoFile && (
              <button
                type="button"
                onClick={clearSelectedLogo}
                disabled={loading || processingLogo}
                className="text-sm text-gray-600 underline disabled:opacity-50"
              >
                Cancel selection
              </button>
            )}

            {logoPath && !removeLogo && !logoFile && (
              <button
                type="button"
                onClick={requestLogoRemoval}
                disabled={
                  loading ||
                  processingLogo ||
                  business.business_status === "retired"
                }
                className="text-sm text-red-700 underline disabled:opacity-50"
              >
                Remove logo
              </button>
            )}

            {removeLogo && (
              <button
                type="button"
                onClick={() => setRemoveLogo(false)}
                disabled={loading || processingLogo}
                className="text-sm text-gray-600 underline disabled:opacity-50"
              >
                Keep current logo
              </button>
            )}
          </div>
        </div>

        <div>
          <label className="text-sm font-medium" htmlFor="phone">
            Business phone
          </label>
          <input
            id="phone"
            type="tel"
            maxLength={30}
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label className="text-sm font-medium" htmlFor="whatsapp">
            WhatsApp number
          </label>
          <input
            id="whatsapp"
            type="tel"
            maxLength={30}
            value={whatsapp}
            onChange={(event) => setWhatsapp(event.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label className="text-sm font-medium" htmlFor="address">
            Business address
          </label>
          <textarea
            id="address"
            rows={2}
            maxLength={500}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <label className="text-sm font-medium" htmlFor="maps-url">
            Google Maps URL
          </label>
          <input
            id="maps-url"
            type="url"
            value={mapsUrl}
            onChange={(event) => setMapsUrl(event.target.value)}
            placeholder="https://..."
            className={inputClass}
          />
        </div>

        <div className="rounded-xl border border-green-300 bg-green-50 p-4">
          <label
            className="text-sm font-semibold text-green-950"
            htmlFor="google-review-url"
          >
            Google Review URL
          </label>
          <p className="mt-1 text-xs leading-5 text-green-900">
            Add the direct Google link customers should use to review your
            business. The administrator verifies this link before QR
            activation.
          </p>
          <input
            id="google-review-url"
            type="url"
            value={googleReviewUrl}
            onChange={(event) => setGoogleReviewUrl(event.target.value)}
            placeholder="https://g.page/r/..."
            className="mt-3 w-full rounded-lg border border-green-300 bg-white p-3 text-sm text-gray-900"
          />
        </div>

        <div>
          <label className="text-sm font-medium" htmlFor="website-url">
            Business website
          </label>
          <input
            id="website-url"
            type="url"
            value={websiteUrl}
            onChange={(event) => setWebsiteUrl(event.target.value)}
            placeholder="https://..."
            className={inputClass}
          />
        </div>

        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold">Social and other links</h3>
            <p className="mt-1 text-xs leading-5 text-gray-600">
              Add Instagram, Facebook, YouTube, LinkedIn, booking pages,
              online stores, or any other public profile. Give each link a
              name customers will understand.
            </p>
          </div>

          {socialLinks.length === 0 && (
            <p className="rounded-lg border border-dashed p-4 text-sm text-gray-500">
              No additional links added yet.
            </p>
          )}

          {socialLinks.map((link, index) => (
            <div
              key={link.id}
              className="rounded-lg border border-gray-200 p-3"
            >
              <div className="grid gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                <div>
                  <label
                    className="text-xs font-medium text-gray-600"
                    htmlFor={`social-label-${link.id}`}
                  >
                    Link name
                  </label>
                  <input
                    id={`social-label-${link.id}`}
                    value={link.label}
                    maxLength={50}
                    onChange={(event) =>
                      updateSocialLink(link.id, "label", event.target.value)
                    }
                    placeholder="e.g. Instagram or Book a table"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label
                    className="text-xs font-medium text-gray-600"
                    htmlFor={`social-url-${link.id}`}
                  >
                    Profile URL
                  </label>
                  <input
                    id={`social-url-${link.id}`}
                    type="url"
                    value={link.url}
                    onChange={(event) =>
                      updateSocialLink(link.id, "url", event.target.value)
                    }
                    placeholder="https://..."
                    className={inputClass}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => removeSocialLink(link.id)}
                className="mt-3 text-xs font-medium text-red-700 underline"
              >
                Remove link {index + 1}
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={addSocialLink}
            disabled={socialLinks.length >= 20}
            className="rounded-lg border px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            + Add another link
          </button>

          <p className="text-xs text-gray-500">
            Up to 20 additional links. Use complete HTTPS URLs.
          </p>
        </div>

        <button
          type="submit"
          disabled={
            loading ||
            processingLogo ||
            business.business_status === "retired"
          }
          className="rounded-lg bg-black px-5 py-3 text-sm text-white disabled:opacity-50"
        >
          {processingLogo
            ? "Optimizing image..."
            : loading
              ? "Saving..."
              : "Save business profile"}
        </button>

        {message && (
          <p role="status" className="text-sm text-gray-700">
            {message}
          </p>
        )}
      </form>

      <p className="mt-5 text-xs text-gray-500">
        Business status, final Google Review verification, QR assignment and
        QR activation remain controlled by the administrator.
      </p>
    </section>
  );
}
