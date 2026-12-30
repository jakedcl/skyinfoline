type Props = {
  className?: string;
};

/** Linked “by DCL Dev” agency mark (shared by the site footer and map home). */
export function DclDevMark({ className }: Props) {
  const classes = className ? `footer-mark ${className}` : "footer-mark";
  return (
    <a
      className={classes}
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