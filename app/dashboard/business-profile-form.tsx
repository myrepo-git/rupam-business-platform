
"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/utils/supabase/client";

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

type Props = {
  business: BusinessProfile;
};

export default function BusinessProfileForm({ business }: Props) {
  const [businessName, setBusinessName] = useState(business.business_name);
  const [description, setDescription] = useState(business.description ?? "");
  const [logoPath, setLogoPath] = useState(business.logo_path ?? "");
  const [phone, setPhone] = useState(business.phone ?? "");
  const [whatsapp, setWhatsapp] = useState(business.whatsapp_number ?? "");
  const [address, setAddress] = useState(business.address ?? "");
  const [mapsUrl, setMapsUrl] = useState(business.maps_url ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(business.website_url ?? "");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (!businessName.trim()) {
      setMessage("Business name is required.");
      return;
    }

    if (mapsUrl.trim() && !/^https:\/\//i.test(mapsUrl.trim())) {
      setMessage("Google Maps link must begin with https://.");
      return;
    }

    if (websiteUrl.trim() && !/^https:\/\//i.test(websiteUrl.trim())) {
      setMessage("Website link must begin with https://.");
      return;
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
          p_logo_path: logoPath.trim() || null,
          p_phone: phone.trim() || null,
          p_whatsapp_number: whatsapp.trim() || null,
          p_address: address.trim() || null,
          p_maps_url: mapsUrl.trim() || null,
          p_website_url: websiteUrl.trim() || null,
          p_social_links: business.social_links,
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

  const inputClass = "mt-2 w-full rounded-lg border p-3 text-sm";

  return (
    <section className="mt-8 rounded-xl border p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Business profile</h2>
          <p className="mt-1 text-sm text-gray-600">
            Manage the business information associated with your Pro account.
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
            onChange={(e) => setBusinessName(e.target.value)}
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
            onChange={(e) => setDescription(e.target.value)}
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
            onChange={(e) => setPhone(e.target.value)}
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
            onChange={(e) => setWhatsapp(e.target.value)}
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
            onChange={(e) => setAddress(e.target.value)}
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
            onChange={(e) => setMapsUrl(e.target.value)}
            placeholder="https://..."
            className={inputClass}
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
            onChange={(e) => setWebsiteUrl(e.target.value)}
            placeholder="https://..."
            className={inputClass}
          />
        </div>

        <div>
          <label className="text-sm font-medium" htmlFor="logo-path">
            Logo path
          </label>
          <input
            id="logo-path"
            value={logoPath}
            onChange={(e) => setLogoPath(e.target.value)}
            placeholder="Storage path (not a public URL)"
            className={inputClass}
          />
          <p className="mt-1 text-xs text-gray-500">
            Image uploading is not enabled yet. This field accepts a storage
            path only.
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
        Business status, Google Review destination and QR activation are
        controlled by the administrator.
      </p>
    </section>
  );
}
