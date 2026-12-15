import Link from "next/link";

function FooterWordmark() {
  return (
    <Link className="site-wordmark" href="/">
      <span className="site-wordmark-mark" aria-hidden="true" />
      <span>SkyInfoLine</span>
    </Link>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <FooterWordmark />
        <p>An independent architectural catalog of New York City.</p>
        <nav aria-label="Site information">
          <Link href="/sources">Sources</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/accessibility">Accessibility</Link>
        </nav>
      </div>
    </footer>
  );
}