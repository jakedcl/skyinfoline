"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { backLinkFor, buildingPath } from "@/lib/presentation";

// Building pages are prerendered, so the ?back= value is read in the browser.
// Each Suspense fallback is the same link without it.

function BackAnchor({ back }: { back?: string }) {
  const target = backLinkFor(back);
  return <Link className="back-link" href={target.href}><ChevronLeft size={18} aria-hidden="true" /> {target.label}</Link>;
}

function CurrentBackAnchor() {
  return <BackAnchor back={useSearchParams().get("back") ?? undefined} />;
}

export function BackLink() {
  return <Suspense fallback={<BackAnchor />}><CurrentBackAnchor /></Suspense>;
}

type RelatedProps = { id: string; children: ReactNode };

function CurrentRelatedAnchor({ id, children }: RelatedProps) {
  const back = useSearchParams().get("back");
  return <Link href={buildingPath(id, back ? backLinkFor(back).href : undefined)} prefetch={false}>{children}</Link>;
}

export function RelatedLink({ id, children }: RelatedProps) {
  return (
    <Suspense fallback={<Link href={buildingPath(id)} prefetch={false}>{children}</Link>}>
      <CurrentRelatedAnchor id={id}>{children}</CurrentRelatedAnchor>
    </Suspense>
  );
}
