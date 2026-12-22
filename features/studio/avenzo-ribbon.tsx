// A folded, engraved A motif. The profile seed varies its peak and tension.
export default function AvenzoRibbon({seed=""}:{seed?:string}) {
  const bend=Array.from(seed).reduce((n,c)=>(n+c.charCodeAt(0))%79,0);
  return <svg className="az-ribbon" viewBox="0 0 900 240" preserveAspectRatio="none" fill="none" aria-hidden="true">
    {Array.from({length:42},(_,i)=>
      <path key={i} stroke="currentColor" strokeWidth={i%6===0?1.6:.8} opacity={.24+i/62}
        d={`M -30 ${82+i*4} C 290 ${340-i*4} 375 ${280-i*3} ${554+bend+i*3} ${36+i*3}
          S 814 ${272-i*6} 952 ${136-i*4}`}/>)}
  </svg>;
}
