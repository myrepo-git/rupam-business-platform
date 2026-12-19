"use client";

import { FormEvent, useState } from "react";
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
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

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

      // Ignore completely empty rows.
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

      // Keep existing keys stable. New links receive a key from their label.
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

    try {
      const supabase = createClient();

      const { data, error } = await supabase.rpc(
        "customer_update_business_profile",
        {
          p_operation_key: crypto.randomUUID(),
          p_business_profile_id: business.id,
          p_business_name: businessName.trim(),
          p_description: description.trim() || null,
          // Kept for compatibility with the existing database function.
          p_logo_path: business.logo_path,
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

      setMessage("Business profile updated successfully.");
    } catch (error) {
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
          disabled={loading || business.business_status === "retired"}
          className="rounded-lg bg-black px-5 py-3 text-sm text-white disabled:opacity-50"
        >
          {loading ? "Saving..." : "Save business profile"}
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