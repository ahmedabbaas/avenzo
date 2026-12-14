import { notFound, redirect } from "next/navigation";
import { studioUuid } from "../../../features/studio/contract";
export default async function PostAlias({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!studioUuid(id))notFound();
  redirect("/home?post="+id);
}
