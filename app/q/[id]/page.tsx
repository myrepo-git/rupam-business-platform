
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";

export const metadata: Metadata = {
  title: "Business QR",
  description: "Business information and useful links.",
  robots: { index: false, follow: false },
};

export const instant = false;

type ResolverResponse = {
  status?: unknown;
  destination?: unknown;
  business?: {
    business_name?: unknown;
    description?: unknown;
    phone?: unknown;
    whatsapp_number?: unknown;
    address?: unknown;
    maps_url?: unknown;
    google_review_url?: unknown;
    website_url?: unknown;
    social_links?: unknown;
    logo_path?: unknown;
  };
};

type PublicBusiness = {
  business_name: string;
  description: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  address: string | null;
  maps_url: string | null;
  google_review_url: string | null;
  website_url: string | null;
  social_links: Record<string, unknown> | null;
  logo_url: string | null;
};

const PUBLIC_ID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

function textOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const cleaned = value.trim();
  return cleaned.length > 0 ? cleaned : null;
}

function parseHttpsUrl(value: unknown): URL | null {
  const candidate = textOrNull(value);
  if (!candidate) return null;

  try {
    const url = new URL(candidate);

    if (url.protocol !== "https:" || url.username || url.password) {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

function safeHttpsUrl(value: unknown): string | null {
  return parseHttpsUrl(value)?.toString() ?? null;
}

function safeGoogleReviewUrl(value: unknown): string | null {
  const url = parseHttpsUrl(value);
  if (!url) return null;

  const allowedHosts = new Set([
    "g.page",
    "maps.app.goo.gl",
    "search.google.com",
    "google.com",
    "www.google.com",
    "maps.google.com",
  ]);

  if (!allowedHosts.has(url.hostname.toLowerCase())) return null;

  if (url.pathname.toLowerCase() === "/url") return null;

  return url.toString();
}

function safeMapsUrl(value: unknown): string | null {
  const url = parseHttpsUrl(value);
  if (!url) return null;

  const allowedHosts = new Set([
    "google.com",
    "www.google.com",
    "maps.google.com",
    "maps.app.goo.gl",
  ]);

  return allowedHosts.has(url.hostname.toLowerCase())
    ? url.toString()
    : null;
}

function safePhone(value: unknown): string | null {
  const candidate = textOrNull(value);
  if (!candidate) return null;

  const normalized = candidate.replace(/[\s().-]/g, "");

  return /^\+?[0-9]{7,15}$/.test(normalized) ? normalized : null;
}

function safeWhatsAppUrl(value: unknown): string | null {
  const phone = safePhone(value);
  if (!phone) return null;

  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits}`;
}

function safeLogoPath(value: unknown): string | null {
  const path = textOrNull(value);
  if (!path) return null;

  // Only accept the expected owner-scoped logo object path.
  const pattern =
    /^business-logos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$/i;

  return pattern.test(path) ? path : null;
}

function socialEntries(
  value: unknown,
): Array<{ key: string; label: string; href: string }> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return [];
  }

  const knownLabels: Record<string, string> = {
    instagram: "Instagram",
    facebook: "Facebook",
    youtube: "YouTube",
    linkedin: "LinkedIn",
    x: "X",
    twitter: "X",
  };

  const seenKeys = new Set<string>();
  const seenUrls = new Set<string>();
  const entries: Array<{ key: string; label: string; href: string }> = [];

  for (const [rawKey, rawValue] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const key = rawKey.trim();
    const normalizedKey = key.toLowerCase();
    const href = safeHttpsUrl(rawValue);

    if (!key || !href || key.length > 50) continue;

    const aliasKey = normalizedKey === "twitter" ? "x" : normalizedKey;

    if (seenKeys.has(aliasKey) || seenUrls.has(href)) continue;

    seenKeys.add(aliasKey);
    seenUrls.add(href);

    const label =
      knownLabels[normalizedKey] ??
      key
        .replace(/[-_]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/\b\w/g, (character) => character.toUpperCase());

    entries.push({ key, label, href });

    if (entries.length >= 20) break;
  }

  return entries;
}

function StatusPage({
  eyebrow,
  title,
  message,
}: {
  eyebrow: string;
  title: string;
  message: string;
}) {
  return (
    <main className="qr-shell qr-status-shell">
      <div className="qr-status-card">
        <div className="qr-brand-mark" aria-hidden="true">
          R<span>.</span>
        </div>

        <p className="qr-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="qr-status-message">{message}</p>

        <div className="qr-status-footer">
          A business QR page by Rupam Barman
        </div>
      </div>
    </main>
  );
}

function BusinessPage({ business }: { business: PublicBusiness }) {
  const phone = safePhone(business.phone);
  const whatsappUrl = safeWhatsAppUrl(business.whatsapp_number);
  const mapsUrl = safeMapsUrl(business.maps_url);
  const reviewUrl = safeGoogleReviewUrl(business.google_review_url);
  const websiteUrl = safeHttpsUrl(business.website_url);
  const socials = socialEntries(business.social_links);

  return (
    <main className="qr-shell">
      <div className="qr-page">
        <header className="qr-topbar">
          <Link
            className="qr-platform-brand"
            href="/"
            aria-label="Rupam Barman home"
          >
            RUPAM<span>.</span>
          </Link>

          <span className="qr-topbar-label">BUSINESS PROFILE</span>
        </header>

        <section className="qr-business-hero">
          {business.logo_url && (
            <div
              style={{
                width: "88px",
                height: "88px",
                margin: "0 auto 24px",
                borderRadius: "18px",
                overflow: "hidden",
                background: "#ffffff",
                border: "1px solid rgba(0,0,0,0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {/* The URL is generated from the validated public-assets object path. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={business.logo_url}
                alt={`${business.business_name} logo`}
                width={88}
                height={88}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                }}
              />
            </div>
          )}

          <p className="qr-eyebrow">WELCOME</p>

          <h1>{business.business_name}</h1>

          {business.description && (
            <p className="qr-business-description">
              {business.description}
            </p>
          )}

          <div className="qr-hero-rule" />

          <p className="qr-hero-caption">THANK YOU FOR SCANNING</p>
        </section>

        <section className="qr-actions" aria-label="Business links">
          {reviewUrl && (
            <a
              className="qr-action qr-action-primary"
              href={reviewUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="qr-review-copy">
                <small className="qr-review-kicker">
                  YOUR FEEDBACK MATTERS
                </small>
                <strong>Share your experience</strong>
                <small>Write a Google review</small>
              </span>

              <span className="qr-action-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          )}

          {whatsappUrl && (
            <a
              className="qr-action"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>
                <strong>Chat on WhatsApp</strong>
                <small>Connect with the business</small>
              </span>
              <span className="qr-action-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          )}

          {phone && (
            <a className="qr-action" href={`tel:${phone}`}>
              <span>
                <strong>Call the business</strong>
                <small>{business.phone}</small>
              </span>
              <span className="qr-action-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          )}

          {mapsUrl && (
            <a
              className="qr-action"
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>
                <strong>Find us</strong>
                <small>
                  {business.address || "Open location in Google Maps"}
                </small>
              </span>
              <span className="qr-action-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          )}

          {websiteUrl && (
            <a
              className="qr-action"
              href={websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>
                <strong>Visit our website</strong>
                <small>{new URL(websiteUrl).hostname}</small>
              </span>
              <span className="qr-action-arrow" aria-hidden="true">
                ↗
              </span>
            </a>
          )}
        </section>

        {business.address && !mapsUrl && (
          <section className="qr-address-block">
            <p className="qr-eyebrow">OUR LOCATION</p>
            <p>{business.address}</p>
          </section>
        )}

        {socials.length > 0 && (
          <section className="qr-social-section">
            <p className="qr-eyebrow">MORE WAYS TO CONNECT</p>

            <div className="qr-social-links">
              {socials.map((social) => (
                <a
                  key={social.key}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {social.label}
                  <span aria-hidden="true">↗</span>
                </a>
              ))}
            </div>
          </section>
        )}

        <footer className="qr-footer">
          <span>Thank you for supporting this business.</span>

          <a
            href="https://rupambarman.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            Powered by Rupam Barman ↗
          </a>
        </footer>
      </div>
    </main>
  );
}

export default async function PublicQrPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();

  const { id } = await params;

  if (!PUBLIC_ID_PATTERN.test(id)) {
    notFound();
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("resolve_public_qr", {
    p_public_id: id,
  });

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    return (
      <StatusPage
        eyebrow="TEMPORARILY UNAVAILABLE"
        title="This page can’t be opened right now."
        message="Please try scanning the QR code again in a little while."
      />
    );
  }

  const result = data as ResolverResponse;

  if (result.status === "not_found") {
    notFound();
  }

  if (result.status === "active_basic") {
    const destination = safeGoogleReviewUrl(result.destination);

    if (!destination) {
      return (
        <StatusPage
          eyebrow="LINK UNAVAILABLE"
          title="This review link is not available."
          message="Please contact the business for assistance."
        />
      );
    }

    redirect(destination);
  }

  if (result.status === "paused") {
    return (
      <StatusPage
        eyebrow="BUSINESS PAGE PAUSED"
        title="This page is temporarily unavailable."
        message="Please contact the business directly if you need assistance."
      />
    );
  }

  if (result.status !== "active_pro" || !result.business) {
    return (
      <StatusPage
        eyebrow="PAGE NOT ACTIVE"
        title="This business page is not available yet."
        message="The QR code may not have been activated. Please check again later."
      />
    );
  }

  const raw = result.business;
  const businessName = textOrNull(raw.business_name);

  if (!businessName) {
    return (
      <StatusPage
        eyebrow="PROFILE UNAVAILABLE"
        title="Business information is being updated."
        message="Please try again later."
      />
    );
  }

  const logoPath = safeLogoPath(raw.logo_path);
  const logoUrl = logoPath
    ? supabase.storage.from("public-assets").getPublicUrl(logoPath).data
        .publicUrl
    : null;

  return (
    <BusinessPage
      business={{
        business_name: businessName,
        description: textOrNull(raw.description),
        phone: textOrNull(raw.phone),
        whatsapp_number: textOrNull(raw.whatsapp_number),
        address: textOrNull(raw.address),
        maps_url: textOrNull(raw.maps_url),
        google_review_url: textOrNull(raw.google_review_url),
        website_url: textOrNull(raw.website_url),
        social_links:
          raw.social_links &&
          typeof raw.social_links === "object" &&
          !Array.isArray(raw.social_links)
            ? (raw.social_links as Record<string, unknown>)
            : null,
        logo_url: logoUrl,
      }}
    />
  );
}
