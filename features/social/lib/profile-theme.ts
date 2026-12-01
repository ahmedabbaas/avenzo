export type ThemeColors = {
  mode: "auto" | "custom";
  primary: string;
  dark: string;
  light: string;
  glow: string;
  background: string;
  text: "#111" | "#fff";
  source?: "avatar" | "custom" | "fallback";
  auto?: ThemeColors;
  custom?: ThemeColors;
};

const DEFAULT_GREEN = "#b7ff42";

function hexRgb(hex: string) {
  const clean = hex.replace("#", "").slice(0, 6);
  const n = Number.parseInt(clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}
function rgbHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0, s = 0, l = (max + min) / 2;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s, l };
}
function hslRgb(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  let r=0,g=0,b=0;
  if (h < 60) [r,g,b]=[c,x,0]; else if(h<120)[r,g,b]=[x,c,0]; else if(h<180)[r,g,b]=[0,c,x]; else if(h<240)[r,g,b]=[0,x,c]; else if(h<300)[r,g,b]=[x,0,c]; else [r,g,b]=[c,0,x];
  return {r:(r+m)*255,g:(g+m)*255,b:(b+m)*255};
}
function luminance(hex: string) {
  const {r,g,b}=hexRgb(hex);
  const linear=(v:number)=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)};
  return .2126*linear(r)+.7152*linear(g)+.0722*linear(b);
}
function contrast(a:string,b:string){const l1=luminance(a),l2=luminance(b);return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05)}
function accentFromHex(input: string) {
  const rgb=hexRgb(input), hsl=rgbHsl(rgb.r,rgb.g,rgb.b);
  // Saturation/lightness bounds avoid gray, near-black and neon-white accents.
  const sat=Math.max(.56,Math.min(.86,hsl.s));
  const light=Math.max(.47,Math.min(.62,hsl.l));
  return rgbHex(...Object.values(hslRgb(hsl.h,sat,light)) as [number,number,number]);
}
export function themeFromAccent(input: string, mode: "auto"|"custom" = "custom", source: ThemeColors["source"]="custom"): ThemeColors {
  const primary=accentFromHex(/^#[0-9a-f]{6}$/i.test(input)?input:DEFAULT_GREEN);
  const hsl=rgbHsl(...Object.values(hexRgb(primary)) as [number,number,number]);
  const dark=rgbHex(...Object.values(hslRgb(hsl.h,Math.max(.58,hsl.s),.27)) as [number,number,number]);
  const light=rgbHex(...Object.values(hslRgb(hsl.h,Math.min(.9,hsl.s),.78)) as [number,number,number]);
  const background=rgbHex(...Object.values(hslRgb(hsl.h,Math.min(.45,hsl.s*.48),.055)) as [number,number,number]);
  const text=contrast(primary,"#111111")>=contrast(primary,"#ffffff")?"#111":"#fff";
  return {mode,primary,dark,light,glow:"rgba("+hexRgb(primary).r+","+hexRgb(primary).g+","+hexRgb(primary).b+",.32)",background,text,source};
}
export const DEFAULT_THEME_COLORS=themeFromAccent(DEFAULT_GREEN,"auto","fallback");

/** Canvas palette extractor: Vibrant/DarkVibrant/Muted/LightVibrant-style swatch candidates plus saturated-pixel cluster fallback. */
export async function extractThemeFromImage(imageSource: Blob|string): Promise<ThemeColors> {
  try {
    const image = imageSource instanceof Blob ? await createImageBitmap(imageSource) : await loadCorsImage(imageSource);
    const canvas=document.createElement("canvas"); canvas.width=96; canvas.height=96;
    const ctx=canvas.getContext("2d",{willReadFrequently:true}); if(!ctx) return DEFAULT_THEME_COLORS;
    ctx.drawImage(image,0,0,96,96);
    const data=ctx.getImageData(0,0,96,96).data;
    const bins=Array.from({length:24},()=>({weight:0,sat:0,light:0,count:0}));
    let best={score:0,h:0,s:0,l:0};
    for(let i=0;i<data.length;i+=4*6){
      if(data[i+3]<180) continue;
      const {h,s,l}=rgbHsl(data[i],data[i+1],data[i+2]);
      if(s<.18 || l<.13 || l>.9) continue;
      const score=s*(1-Math.abs(l-.52)*1.15);
      if(score>best.score) best={score,h,s,l};
      const bin=Math.floor(h/15)%24;
      bins[bin].weight+=score; bins[bin].sat+=s*score; bins[bin].light+=l*score; bins[bin].count++;
    }
    const cluster=bins.reduce((a,b)=>b.weight>a.weight?b:a,bins[0]);
    let candidate=DEFAULT_GREEN;
    if(cluster.weight>.16 && cluster.count>0){
      const hue=bins.indexOf(cluster)*15+7.5;
      const saturation=Math.max(.56,Math.min(.86,cluster.sat/cluster.weight));
      const lightness=Math.max(.47,Math.min(.62,cluster.light/cluster.weight));
      candidate=rgbHex(...Object.values(hslRgb(hue,saturation,lightness)) as [number,number,number]);
    } else if(best.score>.24) candidate=rgbHex(...Object.values(hslRgb(best.h,Math.max(.56,Math.min(.86,best.s)),Math.max(.47,Math.min(.62,best.l))) as [number,number,number]));
    if(image instanceof ImageBitmap) image.close();
    return themeFromAccent(candidate,"auto",candidate===DEFAULT_GREEN?"fallback":"avatar");
  } catch { return DEFAULT_THEME_COLORS; }
}
function loadCorsImage(url:string):Promise<HTMLImageElement>{
  return new Promise((resolve,reject)=>{const img=new Image();img.crossOrigin="anonymous";img.onload=()=>resolve(img);img.onerror=()=>reject(new Error("Avatar palette image unavailable/CORS blocked"));img.src=url;});
}

export function resolveProfileTheme(stored?: ThemeColors | null): ThemeColors {
  if (!stored) return DEFAULT_THEME_COLORS;
  if (stored.mode === "custom") return stored.custom?.primary ? themeFromAccent(stored.custom.primary, "custom", "custom") : themeFromAccent(stored.primary, "custom", "custom");
  if (stored.auto?.primary) return { ...stored.auto, mode: "auto" };
  return themeFromAccent(stored.primary || DEFAULT_GREEN, "auto", stored.source || "avatar");
}
