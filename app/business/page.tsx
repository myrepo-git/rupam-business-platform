
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Business Solutions",
  description:
    "Explore software products and business technology solutions from Rupam Barman.",
};

export default function BusinessPage() {
  return (
    <main className="business-page">
      <header className="business-header">
        <Link href="/" className="brand">
          RUPAM<span>.</span>
        </Link>

        <Link href="/" className="business-back">
          ← PERSONAL WEBSITE
        </Link>
      </header>

      <section className="business-hero">
        <p className="section-label">BUSINESS PRODUCTS &amp; SOLUTIONS</p>

        <h1>
          Better tools.
          <br />
          <em>Better business.</em>
        </h1>

        <p>
          Explore practical software products designed to help businesses
          manage their operations, organise their work and serve their
          customers.
        </p>
      </section>

      <section className="business-products">
        <div className="business-section-heading">
          <div>
            <p className="section-label">OUR PRODUCT</p>
            <h2>Built around real needs.</h2>
          </div>
          <span>01 PRODUCT</span>
        </div>

        <article className="business-product-card">
          <div className="business-product-art">
            <span>FITNESS TECHNOLOGY</span>
            <strong>
              G<span>24</span>
            </strong>
            <small>MEMBERSHIP · MANAGEMENT · OPERATIONS</small>
          </div>

          <div className="business-product-info">
            <p className="section-label">GYM MANAGEMENT SOFTWARE</p>
            <h2>GymDesk24</h2>

            <p>
              A gym management platform focused on helping fitness businesses
              manage memberships, receipts, daily operations and member
              communication.
            </p>

            <div className="business-product-status">
              INDEPENDENT SOFTWARE PRODUCT
            </div>

            <p className="business-login-note">
              Customer account access will be provided through the secure
              customer login once authentication is implemented.
            </p>
          </div>
        </article>
      </section>

      <section className="business-help">
        <p className="section-label">NEED SOMETHING DIFFERENT?</p>
        <h2>
          Let&apos;s understand
          <br />
          <em>your business.</em>
        </h2>
        <p>
          For business enquiries and custom software discussions, get in touch.
        </p>
        <Link href="/#contact" className="button button-dark">
          CONTACT RUPAM <span>↗</span>
        </Link>
      </section>

      <footer className="business-footer">
        <Link href="/" className="brand">
          RUPAM<span>.</span>
        </Link>
        <span>BUILD THOUGHTFULLY. GROW INTENTIONALLY.</span>
        <Link href="/">PERSONAL WEBSITE ↗</Link>
      </footer>
    </main>
  );
}
