import { Suspense } from "react";
import StudioApp from "../../features/studio/studio-app";
import "../avenzo-studio.css";

export const dynamic = "force-dynamic";
export const metadata = {title:"Home"};

export default function HomePage() {
  return <Suspense fallback={<main className="studio-web"><div className="st-loading" role="status"><span/>Opening AVENZO…</div></main>}><StudioApp /></Suspense>;
}
