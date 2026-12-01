import type { CSSProperties } from "react";

export type AvatarTheme = {
  primary: string;
  dark: string;
  light: string;
  glow: string;
  background: string;
  text: "#000000" | "#ffffff";
};

type Swatch = {
  hex: string;
  saturation: number;
  lightness: number;
  hue: number;
  weight: number;
};

const DEFAULT_THEME: AvatarTheme = {
  primary: "#c9f34e", dark: "#769522", light: "#d8f889",
  glow: "rgba(201,243,78,.42)", background: "#111608", text: "#000000",
};
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const hexToRgb = (hex: string) => ({ r: parseInt(hex.slice(1,3),16), g: parseInt(hex.slice(3,5),16), b: parseInt(hex.slice(5,7),16) });
function rgbToHex(r:number,g:number,b:number) { return "#" + [r,g,b].map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,"0")).join(""); }
function rgbToHsl(r:number,g:number,b:number) {
  r/=255;g/=255;b/=255;const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;let h=0,s=0,l=(max+min)/2;
  if(d){s=d/(1-Math.abs(2*l-1));if(max===r)h=((g-b)/d)%6;else if(max===g)h=(b-r)/d+2;else h=(r-g)/d+4;h*=60;if(h<0)h+=360;}
  return {h,s:s*100,l:l*100};
}
function hslToRgb(h:number,s:number,l:number) {
  s/=100;l/=100;const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2)),m=l-c/2;
  const [r,g,b]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return {r:(r+m)*255,g:(g+m)*255,b:(b+m)*255};
}
function luminance(hex:string) { const {r,g,b}=hexToRgb(hex);const f=(v:number)=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(r)+.7152*f(g)+.0722*f(b); }
function contrast(a:string,b:string){const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);}
function normalize(hex:string){const {h,s,l}=rgbToHsl(...Object.values(hexToRgb(hex)) as [number,number,number]);return rgbToHex(...Object.values(hslToRgb(h,clamp(s,48,72),clamp(l,43,58))) as [number,number,number]);}
function derive(hex:string):AvatarTheme {
  const {h,s}=rgbToHsl(...Object.values(hexToRgb(hex)) as [number,number,number]);
  const primary=normalize(hex), dark=rgbToHex(...Object.values(hslToRgb(h,clamp(s,48,72),30)) as [number,number,number]);
  const light=rgbToHex(...Object.values(hslToRgb(h,clamp(s-8,40,64),68)) as [number,number,number]);
  const background=rgbToHex(...Object.values(hslToRgb(h,clamp(s*.45,22,40),7)) as [number,number,number]);
  const text=contrast(primary,"#000000")>=contrast(primary,"#ffffff")?"#000000":"#ffffff";
  const {r,g,b}=hexToRgb(primary);return {primary,dark,light,glow:`rgba(${r},${g},${b},.38)`,background,text};
}
function sampleImage(source:string|Blob):Promise<Swatch[]> {
  return new Promise(resolve=>{
    const img=new Image(), url=typeof source==="string"?source:URL.createObjectURL(source);
    img.crossOrigin="anonymous";
    img.onload=()=>{
      try{
        const canvas=document.createElement("canvas");canvas.width=64;canvas.height=64;
        const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx){resolve([]);return;}
        ctx.drawImage(img,0,0,64,64);const px=ctx.getImageData(0,0,64,64).data;
        const bins=Array.from({length:36},()=>({r:0,g:0,b:0,weight:0,count:0,sat:0,light:0,hue:0}));
        for(let i=0;i<px.length;i+=4){if(px[i+3]<160)continue;const {h,s,l}=rgbToHsl(px[i],px[i+1],px[i+2]);if(s<12||l<5||l>96)continue;
          const bin=bins[Math.floor(h/10)%36],weight=Math.max(1,s)*(1-Math.abs(l-52)/100);
          bin.r+=px[i]*weight;bin.g+=px[i+1]*weight;bin.b+=px[i+2]*weight;bin.weight+=weight;bin.count++;bin.sat+=s;bin.light+=l;bin.hue+=h;
        }
        resolve(bins.filter(x=>x.weight>0).map(x=>({hex:rgbToHex(x.r/x.weight,x.g/x.weight,x.b/x.weight),saturation:x.sat/x.count,lightness:x.light/x.count,hue:x.hue/x.count,weight:x.weight})));
      }catch{resolve([])}finally{if(typeof source!=="string")URL.revokeObjectURL(url);}
    };
    img.onerror=()=>{if(typeof source!=="string")URL.revokeObjectURL(url);resolve([]);};img.src=url;
  });
}
/** Approximate Vibrant/DarkVibrant/Muted/LightVibrant swatch selection using hue clusters. */
export async function extractAvatarTheme(source:string|Blob):Promise<AvatarTheme>{
  const clusters=await sampleImage(source);
  if(!clusters.length)return DEFAULT_THEME;
  const vibrant=clusters.filter(c=>c.saturation>=52&&c.lightness>=34&&c.lightness<=70).sort((a,b)=>(b.saturation*(1-Math.abs(b.lightness-52)/100)*Math.sqrt(b.weight))-(a.saturation*(1-Math.abs(a.lightness-52)/100)*Math.sqrt(a.weight)))[0];
  const darkVibrant=clusters.filter(c=>c.saturation>=48&&c.lightness>=18&&c.lightness<42).sort((a,b)=>b.saturation-a.saturation)[0];
  const lightVibrant=clusters.filter(c=>c.saturation>=40&&c.lightness>62&&c.lightness<=88).sort((a,b)=>b.saturation-a.saturation)[0];
  const muted=clusters.filter(c=>c.saturation>=20&&c.saturation<52&&c.lightness>=24&&c.lightness<=76).sort((a,b)=>b.saturation-a.saturation)[0];
  const selected=vibrant||darkVibrant||lightVibrant||muted||clusters.sort((a,b)=>b.saturation-a.saturation)[0];
  return selected?derive(selected.hex):DEFAULT_THEME;
}
export function cssThemeVariables(theme?:AvatarTheme|null){
  const t=theme||DEFAULT_THEME;
  return {"--theme-primary":t.primary,"--theme-dark":t.dark,"--theme-primary-dark":t.dark,"--theme-light":t.light,"--theme-primary-light":t.light,"--theme-glow":t.glow,"--theme-background":t.background,"--theme-tinted-bg":t.background,"--theme-text":t.text} as CSSProperties;
}
export function isValidAvatarTheme(value:unknown):value is AvatarTheme{
  if(!value||typeof value!=="object")return false;const t=value as AvatarTheme;
  return ["primary","dark","light","glow","background","text"].every(k=>typeof t[k as keyof AvatarTheme]==="string");
}
