import { notFound, redirect } from "next/navigation";
import { studioUuid } from "../../../features/studio/contract";
export default async function ClipAlias({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!studioUuid(id))notFound();
  redirect("/home?view=clips&post="+id);
}
