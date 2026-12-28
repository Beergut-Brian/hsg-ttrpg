import type { Metadata } from "next";
import { Suspense } from "react";
import BuilderRoot from "../../../components/builder/BuilderRoot";
import SiteNav from "../../../components/SiteNav";
import SheetPage from "../../../components/builder/SheetPage";

export const metadata: Metadata = { title: "Shared character sheet | High Sodium Gaming" };

/** A short share link. The page holds only the slug; the browser then asks for the character as it is now (get_shared_character, no session needed). */
export default async function SharedRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <>
      <SiteNav current="builder" />
      <BuilderRoot><Suspense fallback={<p className="hsg-txt">Loading…</p>}><SheetPage slug={slug} /></Suspense></BuilderRoot>
    </>
  );
}
