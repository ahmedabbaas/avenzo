import { Suspense } from "react";
import AvenzoLoading from "../../components/avenzo-loading";
import StudioApp from "../../features/studio/studio-app";
import "../avenzo-studio.css";

export const dynamic = "force-dynamic";
export const metadata = {title:"Home"};

export default function HomePage() {
  return <Suspense fallback={<AvenzoLoading label="Opening AVENZO"/>}><StudioApp /></Suspense>;
}
