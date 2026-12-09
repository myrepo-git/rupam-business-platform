
import Link from "next/link";

const ventures = [
  {
    number: "01",
    category: "FITNESS TECHNOLOGY",
    name: "GymDesk24",
    description:
      "A gym management platform designed to simplify memberships, receipts, daily operations and member communication.",
    status: "PRODUCT",
    statusClass: "available",
    mark: "G24",
    href: "/business",
  },
];

const principles = [
  {
    number: "01",
    title: "Understand before building",
    description: "Start with the business problem, not the technology trend.",
  },
  {
    number: "02",
    title: "Be clear and honest",
    description: "Communicate scope, risks, progress and limitations without ambiguity.",
  },
  {
    number: "03",
    title: "Build for real use",
    description: "Prioritise usability, reliability, security and maintainability.",
  },
  {
    number: "04",
    title: "Keep learning",
    description: "Stay curious, challenge assumptions and improve the work continuously.",
  },
];

export default function Home() {
  return (
    <main>
      <header className="site-header">
        <nav className="nav-shell" aria-label="Main navigation">
          <Link className="brand" href="/" aria-label="Rupam Barman home">
            RUPAM<span>.</span>
          </Link>

          <div className="desktop-nav">
            <a href="#about">ABOUT</a>
            <a href="#ventures">VENTURES</a>
            <a href="#approach">APPROACH</a>
            <a href="#contact">CONTACT</a>
            <Link className="business-nav" href="/business">
              FOR BUSINESSES <span>↗</span>
            </Link>
          </div>

          <details className="mobile-nav">
            <summary aria-label="Open navigation menu">
              <span className="menu-lines">☰</span>
            </summary>
            <div className="mobile-menu">
              <a href="#about">About</a>
              <a href="#ventures">Ventures</a>
              <a href="#approach">Approach</a>
              <a href="#contact">Contact</a>
              <Link href="/business">For Businesses ↗</Link>
            </div>
          </details>
        </nav>
      </header>

      <section className="hero" id="top">
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="eyebrow-line" />
              INDEPENDENT BUILDER · INDIA
            </p>

            <h1>
              Rupam
              <span>Barman.</span>
            </h1>

            <p className="hero-role">
              Technology Entrepreneur &amp; Software Builder
            </p>

            <p className="hero-description">
              I build software products and practical digital solutions for
              businesses — with a focus on useful technology, thoughtful
              execution and long-term value.
            </p>

            <div className="hero-actions">
              <a className="button button-dark" href="#ventures">
                EXPLORE MY WORK <span>↗</span>
              </a>
              <a className="text-link" href="#contact">
                START A CONVERSATION <span>→</span>
              </a>
            </div>

            <div className="hero-foot">
              <span className="availability-dot" />
              BUILDING IN PUBLIC · LEARNING EVERY DAY
            </div>
          </div>

          <div className="hero-art" aria-label="Rupam Barman monogram">
            <div className="art-noise" />
            <div className="art-circle" />
            <div className="art-cross" />
            <div className="monogram">
              R<span>B</span><i>.</i>
            </div>
            <span className="art-stamp">
              TECHNOLOGY · BUSINESS · CURIOSITY
            </span>
            <div className="art-top">
              <span>PERSONAL IDENTITY / 001</span>
              <span>EST. 2026</span>
            </div>
            <div className="art-bottom">
              <span>THINK CLEARLY</span>
              <span>BUILD USEFULLY</span>
            </div>
          </div>
        </div>
        <span className="hero-index">01 — 05</span>
      </section>

      <div className="ticker" aria-label="Areas of focus">
        <div className="ticker-track">
          <span>BUSINESS TECHNOLOGY <b>✳</b></span>
          <span>SOFTWARE PRODUCTS <b>✳</b></span>
          <span>ENTREPRENEURSHIP <b>✳</b></span>
          <span>MEANINGFUL CONNECTIONS <b>✳</b></span>
        </div>
      </div>

      <section className="section about-section" id="about">
        <div className="content-grid">
          <div>
            <p className="section-label">01 / THE PERSON BEHIND THE WORK</p>
            <h2>
              Curious by nature.
              <br />
              <em>Driven to build.</em>
            </h2>
          </div>

          <div className="about-copy">
            <p className="lead">
              I&apos;m Rupam Barman — a technology entrepreneur and software
              builder from India.
            </p>
            <p>
              I&apos;m interested in how businesses operate, where technology
              can make a real difference, and how thoughtful software can turn
              everyday challenges into better ways of working.
            </p>
            <p>
              My work is centred on building independent software products and
              developing practical digital solutions for businesses. I care
              about understanding the problem, making sound decisions and
              taking responsibility for the result.
            </p>
            <p>
              I&apos;m early in my journey, and intentional about where it
              goes: learning continuously, building useful things and forming
              relationships through good work.
            </p>
            <div className="about-note">
              <span>A WORK IN PROGRESS, BY DESIGN</span>
              <strong>Rupam.</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="section ventures-section" id="ventures">
        <div className="section-heading">
          <div>
            <p className="section-label">02 / PRODUCTS &amp; VENTURES</p>
            <h2>
              Building things
              <br />
              <em>that solve something.</em>
            </h2>
          </div>
          <p className="section-note">
            Independent software products shaped around practical needs in
            everyday businesses.
          </p>
        </div>

        <div className="venture-grid">
          {ventures.map((venture) => (
            <article className="venture-card" key={venture.number}>
              <div className="venture-art">
                <div className="venture-art-meta">
                  <span>VENTURE {venture.number}</span>
                  <span>{venture.category}</span>
                </div>
                <div className="venture-mark">
                  G<span>24</span>
                </div>
                <div className="venture-art-foot">
                  <span>MEMBERSHIP</span>
                  <span>MANAGEMENT</span>
                  <span>OPERATIONS</span>
                </div>
              </div>

              <div className="venture-info">
                <div className="venture-meta">
                  <span>{venture.category}</span>
                  <span className={`product-status ${venture.statusClass}`}>
                    {venture.status}
                  </span>
                </div>
                <h3>{venture.name}</h3>
                <p>{venture.description}</p>
                <Link className="venture-link" href={venture.href}>
                  EXPLORE BUSINESS PRODUCTS <span>↗</span>
                </Link>
              </div>
            </article>
          ))}
        </div>

        <p className="small-note">
          Product descriptions reflect the current direction of each project.
          Features and availability may evolve.
        </p>
      </section>

      <section className="business-banner">
        <div className="business-banner-inner">
          <div>
            <p className="section-label">FOR BUSINESS OWNERS &amp; TEAMS</p>
            <h2>
              Looking for a
              <br />
              <em>practical solution?</em>
            </h2>
            <p>
              Explore software products and digital solutions designed to help
              businesses work better.
            </p>
          </div>
          <Link className="button button-lime" href="/business">
            EXPLORE BUSINESS SOLUTIONS <span>↗</span>
          </Link>
        </div>
      </section>

      <section className="section approach-section" id="approach">
        <div className="approach-grid">
          <div>
            <p className="section-label">03 / WORKING PRINCIPLES</p>
            <h2>
              Trust is not
              <br />
              <em>a tagline.</em>
            </h2>
            <p className="approach-intro">
              It is earned through the small decisions: honest communication,
              careful execution and doing what you said you would do.
            </p>
          </div>

          <div className="principles">
            {principles.map((principle) => (
              <article className="principle" key={principle.number}>
                <span>{principle.number}</span>
                <div>
                  <h3>{principle.title}</h3>
                  <p>{principle.description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section human-section">
        <div className="human-inner">
          <p className="section-label">04 / OUTSIDE THE BUILD</p>
          <h2>
            Ambition needs
            <br />
            <em>curiosity, too.</em>
          </h2>
          <p>
            I enjoy learning how people think, how businesses grow, exploring
            new places and having conversations that challenge my perspective.
            I value genuine relationships, mutual respect and the kind of
            network built by contributing — not collecting contacts.
          </p>
        </div>
      </section>

      <section className="contact-section" id="contact">
        <div className="contact-inner">
          <p className="section-label">LET&apos;S MAKE A CONNECTION</p>
          <h2>
            Good work starts
            <br />
            with a <em>conversation.</em>
          </h2>
          <p>
            Have a business challenge, a software idea or a perspective worth
            exchanging? I&apos;d be glad to connect.
          </p>
          <Link className="button button-lime" href="/business">
            BUSINESS ENQUIRIES <span>↗</span>
          </Link>
          <div className="contact-bottom">
            <div>
              <small>IDENTITY</small>
              <span>Rupam Barman</span>
            </div>
            <div>
              <small>FOCUS</small>
              <span>Technology · Business · Software</span>
            </div>
            <div>
              <small>BASED IN</small>
              <span>India · Open to global connections</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <Link className="brand footer-brand" href="/">
          RUPAM<span>.</span>
        </Link>
        <p>Build thoughtfully. Grow intentionally.</p>
        <a href="#top">BACK TO TOP ↑</a>
        <span>© {new Date().getFullYear()} RUPAM BARMAN</span>
      </footer>
    </main>
  );
}
