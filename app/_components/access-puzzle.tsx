"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Circle, Diamond, Triangle, Square, Hexagon, Star } from "lucide-react";

const tiles=[
  {name:"Circle",Icon:Circle},{name:"Diamond",Icon:Diamond},{name:"Triangle",Icon:Triangle},
  {name:"Square",Icon:Square},{name:"Hexagon",Icon:Hexagon},{name:"Star",Icon:Star},
] as const;

/** An optional UI interaction only. Account verification stays on the server. */
export default function AccessPuzzle({onBack,onContinue}:{onBack:()=>void;onContinue:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const title=useId();
  const note=useId();
  const [target]=useState(()=>Math.floor(Math.random()*tiles.length));
  const [selected,setSelected]=useState<number|null>(null);
  useEffect(()=>{
    const node=dialog.current;
    node?.showModal();
    return ()=>node?.close();
  },[]);
  const {name,Icon}=tiles[target];
  const matched=selected===target;

  return <dialog className="access-puzzle" ref={dialog} aria-labelledby={title} aria-describedby={note}
    onCancel={onBack}>
    <header>
      <span className="access-puzzle-kicker">AVENZO · PORTAL</span>
      <h2 id={title}>Match the symbol</h2>
      <p id={note}>Find the matching tile, or skip this optional puzzle.</p>
    </header>
    <div className="access-puzzle-target"><Icon size={27} aria-hidden="true"/><span>{name}</span></div>
    <div className="access-puzzle-grid" role="group" aria-label="Puzzle tiles">
      {tiles.map(({name:label,Icon:Tile},i)=><button key={label} type="button" aria-label={label}
        aria-pressed={selected===i} data-match={matched&&selected===i} onClick={()=>setSelected(i)}><Tile size={23} aria-hidden="true"/></button>)}
    </div>
    <p className="access-puzzle-status" role="status">
      {selected!==null&&(matched?"Matched. You can continue.":"Not quite. Try another tile.")}
    </p>
    <button className="studio-access-submit" type="button" disabled={!matched} onClick={onContinue}>Continue to your account</button>
    <div className="access-puzzle-actions">
      <button type="button" onClick={onBack}>Back</button>
      <button type="button" onClick={onContinue}>Skip puzzle</button>
    </div>
  </dialog>;
}
