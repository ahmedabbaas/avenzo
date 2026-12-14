import { notFound, redirect } from "next/navigation";
import { resolveStudioHandle } from "../../../features/studio/resolve-handle";
export default async function ProfileAlias({params}:{params:Promise<{username:string}>}){
  const id=await resolveStudioHandle((await params).username);
  if(!id)notFound();
  redirect("/home?view=profile&person="+id);
}
