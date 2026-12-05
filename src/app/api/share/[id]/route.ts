import { NextResponse } from "next/server";
export const runtime="nodejs";
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  const {id}=await params;if(!/^[0-9a-f-]{36}$/i.test(id))return NextResponse.json({error:"찾을 수 없는 공유 결과입니다."},{status:404});
  const url=process.env.SUPABASE_URL;const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)return NextResponse.json({error:"공유 기능이 설정되지 않았어요."},{status:503});
  const res=await fetch(`${url.replace(/\/$/,"")}/rest/v1/wrapped_shares?id=eq.${id}&select=result`,{headers:{apikey:key,Authorization:`Bearer ${key}`},cache:"no-store"});
  if(!res.ok)return NextResponse.json({error:"공유 결과를 불러오지 못했어요."},{status:502});const rows=await res.json() as {result:unknown}[];
  return rows[0]?NextResponse.json(rows[0].result,{headers:{"Cache-Control":"public, max-age=60, stale-while-revalidate=300"}}):NextResponse.json({error:"공유 결과를 찾을 수 없어요."},{status:404});
}
