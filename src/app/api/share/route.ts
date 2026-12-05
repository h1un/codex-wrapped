import { NextResponse } from "next/server";
export const runtime="nodejs";
export async function POST(request:Request){
  const url=process.env.SUPABASE_URL; const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)return NextResponse.json({error:"공유 기능을 사용하려면 Supabase 서버 환경 변수를 설정해야 해요."},{status:503});
  try{
    const raw=await request.text(); if(raw.length>16000)return NextResponse.json({error:"공유 요약이 너무 큽니다."},{status:413});
    const body=JSON.parse(raw) as {result?:Record<string,unknown>};const r=body.result;
    if(!r||r.year!==2026||typeof r.requests!=="number"||typeof r.activeDays!=="number")return NextResponse.json({error:"공유할 통계가 올바르지 않습니다."},{status:400});
    const safe={year:2026,sessions:Number(r.sessions)||0,requests:r.requests,activeDays:r.activeDays,nightRequests:Number(r.nightRequests)||0,busiestDay:String(r.busiestDay||"—"),phrases:Array.isArray(r.phrases)?r.phrases.slice(0,5):[],workTypes:Array.isArray(r.workTypes)?r.workTypes.slice(0,5):[],buildTypes:Array.isArray(r.buildTypes)?r.buildTypes.slice(0,5):[],developerType:String(r.developerType||"Codex 사용자"),letter:typeof r.letter==="string"?r.letter.slice(0,1000):null};
    const id=crypto.randomUUID();
    const res=await fetch(`${url.replace(/\/$/,"")}/rest/v1/wrapped_shares`,{method:"POST",headers:{apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({id,result:safe})});
    if(!res.ok)return NextResponse.json({error:"Supabase에 저장하지 못했어요. 테이블 설정을 확인해 주세요."},{status:502});
    return NextResponse.json({id},{headers:{"Cache-Control":"no-store"}});
  }catch{return NextResponse.json({error:"공유 링크를 만들지 못했어요."},{status:400});}
}
