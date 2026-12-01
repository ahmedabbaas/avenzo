export type AvatarTheme = {
  primary: string;
  dark: string;
  light: string;
  glow: string;
  background: string;
  text: string;
  mode?: "auto" | "custom";
  custom?: string | null;
};

const AVENZO_GREEN = "#c6ff45";
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0, s = 0, l = (max + min) / 2;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: h * 360, s, l };
}
function hslToHex(h: number, s: number, l: number) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r,g,b] = [c,x,0]; else if (h < 120) [r,g,b] = [x,c,0]; else if (h < 180) [r,g,b] = [0,c,x]; else if (h < 240) [r,g,b] = [0,x,c]; else if (h < 300) [r,g,b] = [x,0,c]; else [r,g,b] = [c,0,x];
  return "#" + [r,g,b].map(v => Math.round((v + m) * 255).toString(16).padStart(2,"0")).join("");
}
function hexRgb(hex: string) { const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return [198,255,69]; return [parseInt(m[1].slice(0,2),16),parseInt(m[1].slice(2,4),16),parseInt(m[1].slice(4,6),16)]; }
function luminance(hex: string) { const rgb=hexRgb(hex).map(v=>v/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)); return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]; }
function contrast(a: string,b: string) { const x=luminance(a), y=luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
function readableText(accent: string) { return contrast("#111111",accent)>=4.5 ? "#111111" : "#ffffff"; }
export function themeFromHex(hex: string, mode: "auto"|"custom" = "auto", custom?: string | null): AvatarTheme {
  const rgb=hexRgb(hex); const hsl=rgbToHsl(rgb[0],rgb[1],rgb[2]);
  const hue=hsl.h; const sat=clamp(hsl.s,.52,.88); const light=clamp(hsl.l,.42,.62);
  const primary=hslToHex(hue,sat,light);
  const dark=hslToHex(hue,clamp(sat*.8,.48,.78),.25);
  const lightColor=hslToHex(hue,clamp(sat*.75,.48,.85),.72);
  const glow=hslToHex(hue,clamp(sat,.58,.92),.56);
  const background=hslToHex(hue,clamp(sat*.55,.32,.58),.055);
  return {primary,dark,light:lightColor,glow,background,text:readableText(primary),mode,custom:custom||null};
}
function pickSaturatedCluster(data: Uint8ClampedArray) {
  const bins=new Map<string,{count:number;h:number;s:number;l:number}>();
  for(let i=0;i<data.length;i+=4){
    const alpha=data[i+3]; if(alpha<180) continue;
    const {h,s,l}=rgbToHsl(data[i],data[i+1],data[i+2]);
    if(s<.2 || l<.12 || l>.92) continue;
    const key=Math.round(h/18)+":"+Math.round(s*4)+":"+Math.round(l*4);
    const old=bins.get(key); if(old){old.count++;old.h+=h;old.s+=s;old.l+=l;} else bins.set(key,{count:1,h,s,l});
  }
  let best: {count:number;h:number;s:number;l:number}|null=null;
  for(const cluster of bins.values()) if(!best || cluster.count*cluster.s>best.count*best.s) best=cluster;
  if(!best) return null;
  return hslToHex(best.h/best.count,clamp(best.s/best.count,.52,.88),clamp(best.l/best.count,.42,.62));
}
export async function extractAvatarTheme(source: Blob | string): Promise<AvatarTheme> {
  try {
    const url=typeof source==="string" ? source : URL.createObjectURL(source);
    const img=new Image();
    if(typeof source==="string") img.crossOrigin="anonymous";
    const loaded=await new Promise<boolean>(resolve=>{img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=url;});
    if(!loaded) return themeFromHex(AVENZO_GREEN);
    const canvas=document.createElement("canvas"); canvas.width=64;canvas.height=64;
    const ctx=canvas.getContext("2d",{willReadFrequently:true}); if(!ctx) return themeFromHex(AVENZO_GREEN);
    ctx.drawImage(img,0,0,64,64);
    const color=pickSaturatedCluster(ctx.getImageData(0,0,64,64).data) || AVENZO_GREEN;
    if(typeof source!=="string") URL.revokeObjectURL(url);
    return themeFromHex(color);
  } catch { return themeFromHex(AVENZO_GREEN); }
}
export function resolveAvatarTheme(stored?: Partial<AvatarTheme> | null) {
  if(stored?.mode==="custom" && stored.custom) return themeFromHex(stored.custom,"custom",stored.custom);
  if(stored?.primary) {
    const base=themeFromHex(stored.primary,"auto");
    return {...base,...stored,mode:"auto",custom:stored.custom||null};
  }
  return themeFromHex(AVENZO_GREEN);
}
