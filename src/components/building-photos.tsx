import Image from "next/image";
import { photoAttribution } from "@/lib/photo-attribution";
import type { BuildingPhoto } from "@/lib/types";

type Props = { photo: BuildingPhoto; eager?: boolean; variant?: "lead" | "inline" };

export function BuildingPhotoFigure({ photo, eager = false, variant = "inline" }: Props) {
  const { author, license, licenseUrl, sourceUrl, processing } = photoAttribution(photo);

  return (
    <figure className={`entry-photo${variant === "lead" ? " entry-photo-lead" : ""}`}>
      <div className="entry-photo-frame">
        <Image
          src={photo.path}
          alt={photo.alt}
          width={photo.width}
          height={photo.height}
          sizes={eager ? "min(100vw - 2rem, 52rem)" : "(max-width: 760px) calc(100vw - 2rem), 44vw"}
          loading={eager ? "eager" : "lazy"}
          unoptimized
        />
      </div>
      <figcaption>
        <p className="photo-credit-line">
          <span>{author}</span>
          {licenseUrl ? (
            <a href={licenseUrl}>{license}</a>
          ) : license ? (
            <span>{license}</span>
          ) : null}
          {sourceUrl && (
            <a href={sourceUrl} className="photo-source-link">Source</a>
          )}
        </p>
        {processing && (
          <details className="photo-processing">
            <summary>Processing note</summary>
            <p>{processing}</p>
          </details>
        )}
      </figcaption>
    </figure>
  );
}