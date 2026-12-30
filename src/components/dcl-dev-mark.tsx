/** Linked “by DCL Dev” agency mark in the site footer. */
export function DclDevMark() {
  return (
    <a
      className="footer-mark"
      href="https://dcldev.com"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Site by DCL Dev"
    >
      {/* Brand mark stays a plain img so we never opt into Vercel image optimization. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- intentional agency watermark */}
      <img src="/by-dcldev.png" alt="" width={70} height={50} />
    </a>
  );
}