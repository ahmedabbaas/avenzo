import { createClient } from "../../lib/supabase/server";
import { studioUuid } from "./contract";

export async function resolveStudioHandle(value: string) {
  const username=value.trim().replace(/^@/,"").toLowerCase();
  if(!/^[a-z0-9_.]{3,30}$/.test(username))return null;
  const db=await createClient();
  const result=await db.rpc("studio_people",{term:username,person:null});
  const records=result.data as {id:string;username:string}[]|null;
  const id=records?.find(p=>p.username.toLowerCase()===username)?.id;
  return studioUuid(id)?id:null;
}
