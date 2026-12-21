"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import ThemeSwitch from "../../components/theme-switch";
import "../login/studio-access.css";
import "../login/access-portal.css";

export default function StudioAccessShell({title, description, children, alternate, layout}: {
  title:string; description?:ReactNode; children:ReactNode; alternate?:ReactNode; layout?:"login"|"signup"|"recovery";
}) {
  const isPortal=layout==="login"||layout==="signup";
  return <main className={"studio-access"+(layout?" studio-access-"+layout:"")+(isPortal?" studio-access-portal":"")}>
    {!isPortal&&<header className="studio-access-top"><ThemeSwitch/></header>}
    <div className="studio-access-stage">
      {!isPortal&&<aside className="studio-access-story" aria-label="Welcome to AVENZO">
        <span className="studio-access-wordmark">AVENZO</span>
        <div><span className="studio-access-kicker">YOUR PEOPLE. YOUR PERSPECTIVE.</span><h2>Life happens.<br/>Bring your people.</h2><p>The everyday, the unexpected, and everything worth sharing.</p></div>
        <span className="studio-access-story-foot">CONNECT. SHARE. BELONG.</span>
      </aside>}
    <section className="studio-access-side" aria-labelledby="studio-access-title">
      <div className="studio-access-form-wrap">
        <Image className="studio-access-logo" src="/avenzo-logo-premium.png" alt="AVENZO" width={60} height={60} priority/>
        {isPortal&&<nav className="access-portal-modes" aria-label="Account access">
          <Link href="/signup" aria-current={layout==="signup"?"page":undefined}>Sign up</Link>
          <Link href="/login" aria-current={layout==="login"?"page":undefined}>Log in</Link>
        </nav>}
        <div className="studio-access-heading">
          <h1 id="studio-access-title">{title}</h1>
          {description&&<p>{description}</p>}
          {isPortal&&alternate&&<div className="studio-access-signup">{alternate}</div>}
        </div>
        {children}
      </div>
      {!isPortal&&alternate&&<div className="studio-access-signup">{alternate}</div>}
    </section>
    </div>
    <footer className="studio-access-footer"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></footer>
  </main>;
}
