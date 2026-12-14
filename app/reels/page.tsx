import { redirect } from "next/navigation";
import { studioUuid } from "../../features/studio/contract";

export default async function ClipsAlias({searchParams}:{searchParams:Promise<{reel?:string}>}){
  const {reel}=await searchParams;
  redirect("/home?view=clips"+(studioUuid(reel)?"&post="+reel:""));
}
