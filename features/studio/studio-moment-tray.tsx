"use client";

import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import type { Card, Post } from "./contract";
import { Avatar } from "./studio-parts";

export default function StudioMomentTray({ viewer, moments, onCreate }: {
  viewer: Card;
  moments: Post[];
  onCreate: () => void;
}) {
  return <section className="st-moment-tray" aria-label="Recent moments">
    <header><h2>Moments</h2><Link href="/home?view=moments">View all <ArrowRight size={14} aria-hidden="true"/></Link></header>
    <ul aria-label="Moment tray" role="list">
      <li>
        <button type="button" className="st-tray-item st-tray-own" onClick={onCreate} aria-label="Add your moment">
          <span className="st-tray-ring"><Avatar person={viewer}/><span className="st-tray-plus"><Plus size={13} aria-hidden="true"/></span></span>
          <span>Add moment</span>
        </button>
      </li>
      {moments.map((moment) => {
        const name=moment.author?.display_name||moment.author?.username||"AVENZO member";
        return <li key={moment.id}>
          <Link className="st-tray-item" href={"/home?post="+moment.id} aria-label={"Open moment by "+name}>
            <span className="st-tray-ring"><Avatar person={moment.author}/></span>
            <span title={name}>{name}</span>
          </Link>
        </li>;
      })}
    </ul>
    {!moments.length&&<p>No recent moments. Share one to get things started.</p>}
  </section>;
}
