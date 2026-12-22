import {test} from "node:test";
import assert from "node:assert/strict";
import {PlaybackMeter} from "../features/studio/watch-player.ts";
test("a seek, replay and paused interval cannot fake completion",()=>{
  const m=new PlaybackMeter();
  m.tick(0,0,1);
  m.tick(700,700,1);
  m.tick(9000,800,1);
  m.resetClock();
  m.tick(0,20000,1);
  m.tick(700,20700,1);
  assert.deepEqual(m.snapshot(10000,true),{watched_ms:1400,covered_ms:700,duration_ms:10000,exited:true});
});
test("2x playback covers the whole clip in half the wall time",()=>{
  const m=new PlaybackMeter();
  for(let i=0;i<=10;i++)m.tick(1000*i,500*i,2);
  assert.deepEqual(m.snapshot(10000,false),{watched_ms:5000,covered_ms:10000,duration_ms:10000,exited:false});
});
test("ignore fleeting exposures, stalled playback and missing duration",()=>{
  const m=new PlaybackMeter();
  m.tick(0,0,1);m.tick(100,100,1);m.tick(100,1200,1);
  assert.equal(m.snapshot(5000,true),null);
  m.tick(900,2000,1);
  assert.equal(m.snapshot(Infinity,true),null);
  assert.equal(m.snapshot(5000,true).watched_ms,900);
});
