
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Business Products & Services | Rupam Barman",
  description:
    "Explore Google Review QR stands, Smart QR Pro and custom business websites by Rupam Barman.",
};

const products = [
  {
    number: "01",
    name: "Basic Review QR",
    price: "₹399",
    type: "PHYSICAL QR STAND",
    description:
      "A simple way for customers to reach your Google review page. Place the stand at your counter, reception or table.",
    features: [
      "Unique QR code for your business",
      "Redirects to your Google review page",
      "Acrylic QR stand",
      "No customer account required",
    ],
    action: "Enquire about Basic QR",
    href: "/#contact",
    featured: false,
  },
  {
    number: "02",
    name: "Smart QR Pro",
    price: "₹999",
    type: "QR STAND + DIGITAL PAGE",
    description:
      "A branded digital page where customers can find your business information and important links from one QR scan.",
    features: [
      "Business profile and contact details",
      "Google Reviews and Maps links",
      "WhatsApp and social links",
      "Customer account to edit permitted details after approval",
    ],
    action: "Explore Smart QR Pro",
    href: "/register",
    featured: true,
  },
  {
    number: "03",
    name: "Custom Business Website",
    price: "₹1,800",
    type: "ONE-TIME WEBSITE SETUP",
    description:
      "A clean, mobile-friendly page to present your business, products or services and make it easier for customers to contact you.",
    features: [
      "One scrolling business website",
      "Up to 15 products or services",
      "Up to 15 optimized photos",
      "Contact and enquiry links",
    ],
    action: "Discuss a Website",
    href: "/#contact",
    featured: false,
  },
];

export default function BusinessPage() {
  return (
    <main className="business-portal">
      <header className="bp-header">
        <div className="bp-header-inner">
          <Link href="/" className="bp-brand" aria-label="Rupam Barman home">
            RUPAM<span>.</span>
          </Link>

          <nav className="bp-nav" aria-label="Business navigation">
            <a href="#products">Products</a>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQs</a>
            <Link href="/login" className="bp-login">
              Pro Customer Login <span>↗</span>
            </Link>
          </nav>
        </div>
      </header>

      <section className="bp-hero">
        <div className="bp-container">
          <p className="bp-eyebrow">
            <span className="bp-eyebrow-dot" />
            BUSINESS PRODUCTS &amp; SERVICES
          </p>

          <div className="bp-hero-grid">
            <div className="bp-hero-copy">
              <h1>
                Make it easier
                <br />
                for customers
                <br />
                to <em>find you.</em>
              </h1>

              <p className="bp-hero-description">
                Simple digital tools for local businesses — from Google Review
                QR stands to a website that presents your business clearly.
              </p>

              <div className="bp-hero-actions">
                <a href="#products" className="bp-button bp-button-dark">
                  Explore products <span>↓</span>
                </a>

                <Link href="/#contact" className="bp-text-link">
                  Talk about your business <span>↗</span>
                </Link>
              </div>
            </div>

            <aside className="bp-hero-aside">
              <span className="bp-aside-number">01 — 03</span>
              <div className="bp-aside-line" />
              <p>
                Practical solutions.
                <br />
                Clear pricing.
                <br />
                Direct support.
              </p>
              <span className="bp-aside-caption">
                BY RUPAM BARMAN
              </span>
            </aside>
          </div>

          <div className="bp-hero-bottom">
            <span>FOR LOCAL BUSINESSES</span>
            <span>INDIA · INR</span>
          </div>
        </div>
      </section>

      <section className="bp-products-section" id="products">
        <div className="bp-container">
          <div className="bp-section-heading">
            <div>
              <p className="bp-eyebrow">WHAT YOU CAN GET</p>
              <h2>
                Choose what your
                <br />
                business <em>needs.</em>
              </h2>
            </div>

            <p className="bp-section-intro">
              Start with one solution. You do not need to buy everything.
              Choose the service that solves your current business need.
            </p>
          </div>

          <div className="bp-product-grid">
            {products.map((product) => (
              <article
                className={`bp-product-card ${
                  product.featured ? "bp-product-featured" : ""
                }`}
                key={product.number}
              >
                <div className="bp-product-top">
                  <span className="bp-product-number">{product.number}</span>
                  <span className="bp-product-type">{product.type}</span>
                </div>

                <div className="bp-product-main">
                  <h3>{product.name}</h3>
                  <p className="bp-product-description">
                    {product.description}
                  </p>
                </div>

                <div className="bp-product-price">
                  <strong>{product.price}</strong>
                  <span>
                    {product.number === "03"
                      ? "one-time setup"
                      : "one-time price"}
                  </span>
                </div>

                <div className="bp-product-divider" />

                <p className="bp-includes-label">WHAT&apos;S INCLUDED</p>

                <ul className="bp-feature-list">
                  {product.features.map((feature) => (
                    <li key={feature}>
                      <span className="bp-check">✓</span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href={product.href}
                  className={`bp-product-action ${
                    product.featured ? "bp-action-featured" : ""
                  }`}
                >
                  {product.action} <span>↗</span>
                </Link>
              </article>
            ))}
          </div>

          <p className="bp-pricing-note">
            Prices shown are the current launch prices. Additional work outside
            the stated website scope will be discussed and quoted separately.
          </p>
        </div>
      </section>

      <section className="bp-process-section" id="how-it-works">
        <div className="bp-container bp-process-grid">
          <div>
            <p className="bp-eyebrow">A SIMPLE PROCESS</p>
            <h2>
              From enquiry
              <br />
              to <em>delivery.</em>
            </h2>
            <p className="bp-process-intro">
              No complicated checkout process. Discuss what you need, confirm
              the details and proceed directly.
            </p>
          </div>

          <div className="bp-steps">
            <div className="bp-step">
              <span>01</span>
              <div>
                <h3>Choose a solution</h3>
                <p>Compare the options and decide what suits your business.</p>
              </div>
            </div>

            <div className="bp-step">
              <span>02</span>
              <div>
                <h3>Discuss your requirements</h3>
                <p>Share your business details and confirm the scope.</p>
              </div>
            </div>

            <div className="bp-step">
              <span>03</span>
              <div>
                <h3>Confirm and get started</h3>
                <p>After confirmation, your product or service is prepared.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="bp-account-section">
        <div className="bp-container bp-account-inner">
          <div>
            <p className="bp-eyebrow">ALREADY USING SMART QR PRO?</p>
            <h2>
              Your business
              <br />
              page, <em>in your hands.</em>
            </h2>
            <p>
              Approved Smart QR Pro customers can sign in to manage the
              business information and links permitted for their profile.
            </p>
          </div>

          <div className="bp-account-action">
            <Link href="/login" className="bp-button bp-button-light">
              Pro Customer Login <span>↗</span>
            </Link>

            <Link href="/register" className="bp-account-register">
              New to Smart QR Pro? Submit a registration request.
            </Link>
          </div>
        </div>
      </section>

      <section className="bp-faq-section" id="faq">
        <div className="bp-container bp-faq-grid">
          <div>
            <p className="bp-eyebrow">BEFORE YOU START</p>
            <h2>
              A few useful
              <br />
              <em>answers.</em>
            </h2>
          </div>

          <div className="bp-faq-list">
            <details>
              <summary>Do I need an account to buy Basic QR?</summary>
              <p>
                No. Basic QR is a direct purchase. You do not need a customer
                login or dashboard.
              </p>
            </details>

            <details>
              <summary>Who can use the Smart QR Pro login?</summary>
              <p>
                Smart QR Pro customers whose registration has been reviewed
                and approved by the administrator can access their account.
              </p>
            </details>

            <details>
              <summary>Can I edit my custom business website?</summary>
              <p>
                Custom websites are managed through direct requests, not a
                customer dashboard. A defined update request is ₹500.
                Substantial changes or work outside the agreed scope are
                quoted separately.
              </p>
            </details>

            <details>
              <summary>Is there an online payment or checkout?</summary>
              <p>
                No online checkout is provided in this version. Enquiries,
                order details and payment confirmation are handled directly.
              </p>
            </details>
          </div>
        </div>
      </section>

      <section className="bp-contact-section">
        <div className="bp-container bp-contact-inner">
          <p className="bp-eyebrow">HAVE A BUSINESS REQUIREMENT?</p>
          <h2>
            Let&apos;s find the
            <br />
            <em>right solution.</em>
          </h2>
          <p>
            Tell me what your business does and what you want to improve.
            We can discuss the most suitable option.
          </p>

          <Link href="/#contact" className="bp-button bp-button-dark">
            Contact Rupam <span>↗</span>
          </Link>
        </div>
      </section>

      <footer className="bp-footer">
        <div className="bp-container bp-footer-inner">
          <Link href="/" className="bp-brand">
            RUPAM<span>.</span>
          </Link>
          <span>BUILD THOUGHTFULLY. GROW INTENTIONALLY.</span>
          <Link href="/">PERSONAL WEBSITE ↗</Link>
        </div>
      </footer>
    </main>
  );
}
