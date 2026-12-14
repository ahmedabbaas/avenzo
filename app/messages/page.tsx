import { redirect } from "next/navigation";
import { resolveStudioHandle } from "../../features/studio/resolve-handle";

export default async function MessagesAlias({searchParams}:{searchParams:Promise<{user?:string}>}){
  const {user}=await searchParams;
  const id=user?await resolveStudioHandle(user):null;
  redirect("/home?view=messages"+(id?"&person="+id:""));
}
