
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import ReviewExperience from "./review-experience";
import "./qr-page.module.css";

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
    review_experience_mode?: unknown;
    private_feedback_enabled?: unknown;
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
  review_experience_mode: "direct" | "guided";
  private_feedback_enabled: boolean;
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

  return `https://wa.me/${phone.replace(/\D/g, "")}`;
}

function safeLogoPath(value: unknown): string | null {
  const path = textOrNull(value);
  if (!path) return null;

  const pattern =
    /^business-logos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|avif)$/i;

  return pattern.test(path) ? path : null;
}

const SOCIAL_PLATFORMS = [
  { key: "instagram", label: "Instagram", short: "ig" },
  { key: "facebook", label: "Facebook", short: "f" },
  { key: "youtube", label: "YouTube", short: "yt" },
  { key: "linkedin", label: "LinkedIn", short: "in" },
  { key: "x", label: "X", short: "x" },
  { key: "tiktok", label: "TikTok", short: "tk" },
  { key: "telegram", label: "Telegram", short: "tg" },
  { key: "pinterest", label: "Pinterest", short: "p" },
] as const;

type SocialKey = (typeof SOCIAL_PLATFORMS)[number]["key"];

function socialUrl(
  links: Record<string, unknown> | null,
  key: SocialKey,
): string | null {
  if (!links) return null;

  const aliases: Record<SocialKey, string[]> = {
    instagram: ["instagram"],
    facebook: ["facebook"],
    youtube: ["youtube"],
    linkedin: ["linkedin"],
    x: ["x", "twitter"],
    tiktok: ["tiktok"],
    telegram: ["telegram"],
    pinterest: ["pinterest"],
  };

  for (const alias of aliases[key]) {
    const result = safeHttpsUrl(links[alias]);
    if (result) return result;
  }

  return null;
}

function SocialIcon({ platform }: { platform: SocialKey }) {
  const common = {
    viewBox: "0 0 24 24",
    width: 25,
    height: 25,
    fill: "currentColor",
    "aria-hidden": true as const,
  };

  switch (platform) {
    case "instagram":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="17.5" cy="6.7" r="1.2" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...common}>
          <path d="M13.5 21v-8h2.8l.4-3.2h-3.2v-2c0-.9.3-1.5 1.6-1.5h1.7V3.4c-.8-.1-1.6-.2-2.5-.2-2.5 0-4.2 1.5-4.2 4.3v2.3H7.3V13h2.8v8z" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...common}>
          <path d="M23 7.1a3 3 0 0 0-2.1-2.2C19 4.4 12 4.4 12 4.4s-7 0-8.9.5A3 3 0 0 0 1 7.1 31 31 0 0 0 .5 12a31 31 0 0 0 .5 4.9 3 3 0 0 0 2.1 2.2c1.9.5 8.9.5 8.9.5s7 0 8.9-.5a3 3 0 0 0 2.1-2.2 31 31 0 0 0 .5-4.9 31 31 0 0 0-.5-4.9ZM9.7 15.5v-7l6.1 3.5z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...common}>
          <path d="M5.2 8.4a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM3.4 10h3.6v10.5H3.4zm5.7 0h3.4v1.4h.1a3.7 3.7 0 0 1 3.3-1.7c3.5 0 4.1 2.3 4.1 5.2v5.6h-3.6v-5c0-1.2 0-2.8-1.7-2.8s-2 1.3-2 2.7v5.1H9.1z" />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path d="M18.9 3H22l-6.8 7.8L23.2 21h-6.3L12 14.7 6.5 21H3.4l7.3-8.4L2.8 3h6.4l4.4 5.9zm-1.1 16h1.7L8.3 4.9H6.5z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common}>
          <path d="M19.6 7.2a6.1 6.1 0 0 1-4.1-1.5v8.1a5.4 5.4 0 1 1-5.4-5.4c.4 0 .8 0 1.2.1v3a2.5 2.5 0 1 0 1.7 2.4V2h3a6.1 6.1 0 0 0 3.6 3.2z" />
        </svg>
      );
    case "telegram":
      return (
        <svg {...common}>
          <path d="M21.8 4.2 18.5 20c-.2 1.1-.8 1.4-1.7.9l-4.7-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.8 8.7-7.9c.4-.3-.1-.5-.6-.2L6.5 14.1l-4.6-1.4c-1-.3-1-1 .2-1.5L20.1 4c.9-.3 1.9.2 1.7.2Z" />
        </svg>
      );
    case "pinterest":
      return (
        <svg {...common}>
          <path d="M12 2a10 10 0 0 0-3.6 19.3c0-.8 0-1.8.2-2.7l1.3-5.5s-.3-.6-.3-1.5c0-1.4.8-2.5 1.9-2.5.9 0 1.3.7 1.3 1.5 0 .9-.6 2.2-.9 3.4-.3 1 .5 1.8 1.5 1.8 1.8 0 3.2-1.9 3.2-4.6 0-2.4-1.7-4.1-4.2-4.1-2.9 0-4.6 2.2-4.6 4.4 0 .9.3 1.8.8 2.3.2.2.2.3.1.6l-.3 1c-.1.3-.3.4-.6.3-1.3-.6-2.1-2.3-2.1-3.9 0-3.2 2.7-6.2 7.2-6.2 3.8 0 6.7 2.7 6.7 6.3 0 3.8-2.4 6.9-5.8 6.9-1.1 0-2.2-.3-2.6-1.2l-.7 2.7c-.2 1-.9 2-1.3 2.7A10 10 0 1 0 12 2Z" />
        </svg>
      );
  }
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
        <div className="qr-brand-mark" aria-hidden="true">R<span>.</span></div>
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

function BusinessPage({
  business,
  publicId,
}: {
  business: PublicBusiness;
  publicId: string;
}) {
  const phone = safePhone(business.phone);
  const whatsappUrl = safeWhatsAppUrl(business.whatsapp_number);
  const mapsUrl = safeMapsUrl(business.maps_url);
  const reviewUrl = safeGoogleReviewUrl(business.google_review_url);
  const websiteUrl = safeHttpsUrl(business.website_url);

  return (
    <main className="qr-shell">
      <div className="qr-page">
        <section className="qr-business-hero">
          {business.logo_url && (
            <div className="qr-logo-wrap">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={business.logo_url}
                alt={`${business.business_name} logo`}
                width={88}
                height={88}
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
          <p className="qr-hero-caption">WE’RE GLAD YOU’RE HERE</p>
        </section>

        {reviewUrl && (
          <ReviewExperience
            publicId={publicId}
            googleReviewUrl={reviewUrl}
            reviewExperienceMode={business.review_experience_mode}
            privateFeedbackEnabled={business.private_feedback_enabled}
          />
        )}

        <section className="qr-actions" aria-label="Business contact options">
          {whatsappUrl && (
            <a
              className="qr-action"
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="qr-action-icon qr-contact-whatsapp" aria-hidden="true">W</span>
              <span>
                <strong>Chat on WhatsApp</strong>
                <small>Connect with the business</small>
              </span>
              <span className="qr-action-arrow" aria-hidden="true">↗</span>
            </a>
          )}

          {phone && (
            <a className="qr-action" href={`tel:${phone}`}>
              <span className="qr-action-icon" aria-hidden="true">☎</span>
              <span>
                <strong>Call the business</strong>
                <small>{business.phone}</small>
              </span>
              <span className="qr-action-arrow" aria-hidden="true">↗</span>
            </a>
          )}

          {mapsUrl && (
            <a
              className="qr-action"
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="qr-action-icon" aria-hidden="true">⌖</span>
              <span>
                <strong>Find us</strong>
                <small>{business.address || "Open location in Google Maps"}</small>
              </span>
              <span className="qr-action-arrow" aria-hidden="true">↗</span>
            </a>
          )}
        </section>

        {business.address && !mapsUrl && (
          <section className="qr-address-block">
            <p className="qr-eyebrow">OUR LOCATION</p>
            <p>{business.address}</p>
          </section>
        )}

        <section
          className="qr-social-section"
          aria-labelledby="qr-social-heading"
        >
          <div className="qr-social-heading">
            <div>
              <p className="qr-eyebrow">STAY CONNECTED</p>
              <h2 id="qr-social-heading">Find us on social media</h2>
            </div>
            <span className="qr-social-heading-mark" aria-hidden="true">✳</span>
          </div>

          <div className="qr-social-links">
            {SOCIAL_PLATFORMS.map((platform) => {
              const href = socialUrl(business.social_links, platform.key);
              const className = `qr-social-card${href ? " is-available" : " is-unavailable"}`;

              const content = (
                <>
                  <span className={`qr-social-icon qr-social-${platform.key}`}>
                    <SocialIcon platform={platform.key} />
                  </span>
                  <span className="qr-social-name">{platform.label}</span>
                  <span className="qr-social-status" aria-hidden="true">
                    {href ? "↗" : "—"}
                  </span>
                </>
              );

              return href ? (
                <a
                  key={platform.key}
                  className={className}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit ${platform.label}`}
                >
                  {content}
                </a>
              ) : (
                <div
                  key={platform.key}
                  className={className}
                  aria-label={`${platform.label} link not provided`}
                  aria-disabled="true"
                  title={`${platform.label} link not provided`}
                >
                  {content}
                </div>
              );
            })}
          </div>
        </section>

        <section className="qr-website-section">
          {websiteUrl ? (
            <a
              className="qr-website-card"
              href={websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="qr-website-icon" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="25"
                  height="25"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" />
                </svg>
              </span>

              <span className="qr-website-copy">
                <strong>Explore our website</strong>
                <small>{new URL(websiteUrl).hostname}</small>
              </span>

              <span className="qr-website-arrow" aria-hidden="true">↗</span>
            </a>
          ) : (
            <a className="qr-website-card qr-website-promo" href="/business">
              <span className="qr-website-icon" aria-hidden="true">
                <svg
                  viewBox="0 0 24 24"
                  width="25"
                  height="25"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" />
                </svg>
              </span>

              <span className="qr-website-copy">
                <strong>Take your business online</strong>
                <small>
                  Discover a simple website solution for your business.
                </small>
                <span className="qr-website-link-label">
                  Explore business websites
                </span>
              </span>

              <span className="qr-website-arrow" aria-hidden="true">↗</span>
            </a>
          )}
        </section>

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
    ? supabase.storage.from("public-assets").getPublicUrl(logoPath).data.publicUrl
    : null;

  const reviewExperienceMode =
    raw.review_experience_mode === "guided" ? "guided" : "direct";

  const privateFeedbackEnabled =
    raw.private_feedback_enabled === true;

  return (
    <BusinessPage
      publicId={id}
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
        review_experience_mode: reviewExperienceMode,
        private_feedback_enabled: privateFeedbackEnabled,
      }}
    />
  );
}
