// Watch time counts elapsed foreground playback. Coverage is the union of
// played media intervals: replays add time, but cannot fake a completion.
export class PlaybackMeter {
  private ranges: [number,number][]=[];
  private elapsed=0;
  private last: {position:number;time:number}|null=null;
  resetClock(){this.last=null;}
  tick(position:number,time:number,rate:number){
    const last=this.last;
    this.last={position,time};
    if(!last)return;
    const media=position-last.position, wall=time-last.time;
    if(wall<=0||wall>2000||media<=0||rate<=0||rate>4||media>wall*rate+100)return;
    this.elapsed+=Math.min(wall,media/rate);
    let start=last.position,end=position;
    const ranges:[number,number][]=[];
    for(const [a,b] of this.ranges){
      if(b<start || a>end)ranges.push([a,b]);
      else {start=Math.min(start,a);end=Math.max(end,b);}
    }
    ranges.push([start,end]);
    this.ranges=ranges.slice(-256);
  }
  snapshot(duration:number,exited:boolean){
    const watched_ms=Math.min(14400000,Math.round(this.elapsed));
    const duration_ms=Math.round(duration);
    if(!Number.isFinite(duration_ms)||duration_ms<300||duration_ms>14400000||watched_ms<300)return null;
    const unique=this.ranges.reduce((sum,[a,b])=>sum+Math.max(0,Math.min(duration_ms,b)-a),0);
    const covered_ms=Math.min(duration_ms,4*watched_ms,Math.round(unique));
    return covered_ms?{watched_ms,duration_ms,covered_ms,exited}:null;
  }
}

// Serialize checkpoints so a stale response cannot replace a newer cookie.
let pending=Promise.resolve();
function submit(payload:object){
  pending=pending.then(async()=>{
    try{
      // Respect opt-out even for queued writes and other open tabs.
      if(localStorage.getItem("avenzo.pauseViewing")==="1")return;
      await fetch("/api/studio",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),keepalive:true,signal:AbortSignal.timeout(6000)});
    }catch{/* Playback remains available offline. */}
  });
}

export function observePlayback(video:HTMLVideoElement,post:string,viewer:string){
  if(!window.IntersectionObserver)return;
  const meter=new PlaybackMeter();
  let visible=false,lastSent=0,exited=false,finished=false;
  const eligible=()=>visible&&!document.hidden&&!video.seeking;
  const flush=(exit:boolean)=>{
    const sample=meter.snapshot(video.duration*1000,exit);
    if(!sample || (sample.watched_ms===lastSent && (!exit||exited||finished)))return;
    lastSent=sample.watched_ms;
    exited=exit;
    finished=sample.covered_ms>=.9*sample.duration_ms;
    submit({action:"watch",post,viewer,...sample});
  };
  const sample=()=>{
    if(!eligible())return meter.resetClock();
    meter.tick(video.currentTime*1000,performance.now(),video.playbackRate);
  };
  const progress=()=>{
    if(video.paused||video.readyState<2)return;
    sample();
    const reading=meter.snapshot(video.duration*1000,false);
    if(reading && (reading.watched_ms-lastSent>=15000 ||
      (!finished&&reading.covered_ms>=.9*reading.duration_ms)))flush(false);
  };
  const interrupt=()=>meter.resetClock();
  const pause=()=>{sample();interrupt();flush(false);};
  const leave=()=>{
    if(!video.paused)sample();
    interrupt();
    // Tab hiding and navigation are not explicit swipes.
    flush(!document.hidden);
    visible=false;
  };
  const background=()=>{interrupt();flush(false);};
  const visibility=()=>{if(document.hidden)background();else if(!video.paused)sample();};
  const observer=new IntersectionObserver(([entry])=>{
    const next=entry.isIntersecting && entry.intersectionRatio>=.5;
    if(visible&&!next)leave();
    if(next&&!visible){visible=true;if(!video.paused)sample();}
  },{threshold:[0,.5]});
  observer.observe(video);
  const handlers:Record<string,()=>void>={
    playing:sample,timeupdate:progress,pause,ended:pause,seeking:interrupt,
    waiting:interrupt,ratechange:interrupt,emptied:interrupt,
  };
  for(const [name,handler] of Object.entries(handlers))video.addEventListener(name,handler);
  document.addEventListener("visibilitychange",visibility);
  window.addEventListener("pagehide",background);
  return ()=>{
    observer.disconnect();
    for(const [name,handler] of Object.entries(handlers))video.removeEventListener(name,handler);
    document.removeEventListener("visibilitychange",visibility);
    window.removeEventListener("pagehide",background);
    background();
  };
}
