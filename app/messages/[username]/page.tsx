import { redirect } from "next/navigation";
import { resolveStudioHandle } from "../../../features/studio/resolve-handle";
export default async function ConversationAlias({params}:{params:Promise<{username:string}>}){
  const {username}=await params;
  const id=await resolveStudioHandle(username);
  redirect("/home?view=messages"+(id?"&person="+id:""));
}
