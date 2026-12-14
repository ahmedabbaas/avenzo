"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import ThemeSwitch from "../../components/theme-switch";
import "../login/studio-access.css";

export default function StudioAccessShell({title, description, children, alternate, layout}: {
  title:string; description?:ReactNode; children:ReactNode; alternate?:ReactNode; layout?:"login"|"recovery";
}) {
  return <main className={"studio-access"+(layout?" studio-access-"+layout:"")}>
    <header className="studio-access-top"><ThemeSwitch/></header>
    <section className="studio-access-side" aria-labelledby="studio-access-title">
      <div className="studio-access-form-wrap">
        <Image className="studio-access-logo" src="/avenzo-logo-premium.png" alt="AVENZO" width={60} height={60} priority/>
        <div className="studio-access-heading">
          <h1 id="studio-access-title">{title}</h1>
          {description&&<p>{description}</p>}
        </div>
        {children}
      </div>
      {alternate&&<div className="studio-access-signup">{alternate}</div>}
    </section>
    <footer className="studio-access-footer"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></footer>
  </main>;
}
