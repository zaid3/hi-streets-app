import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { cloudflareJson } from "./cloudflare.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
function configuredKey(jsonName:string,legacyName:string){
  const legacy=Deno.env.get(legacyName)||""; if(legacy)return legacy;
  try{ const values=JSON.parse(Deno.env.get(jsonName)||"{}"); return String(values?.default||Object.values(values||{})[0]||""); }catch{return "";}
}
const SERVICE_ROLE_KEY = configuredKey("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
const CLOUDFLARE_ACCOUNT_ID = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") || "";
const CLOUDFLARE_AI_TOKEN = Deno.env.get("CLOUDFLARE_AI_TOKEN") || "";
const db = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const ALLOWED_ORIGINS = new Set([
  "https://localhost",
  "capacitor://localhost",
  "https://app.histreets.uk",
  "https://histreets.uk",
  "http://localhost:3000",
  "http://localhost:5173",
]);
const OUTCODE_RE = /\b(E6|E7|E12|E13|E15|E16|E20)\b/i;
const ALLOWED_SIGNAL_CATEGORIES = new Set(["food_drink", "jobs", "retail", "beauty", "local_services", "leisure"]);
const SENSITIVE_TERMS = /\b(immigration|visa|asylum|refugee|debt|benefit|mental health|doctor|medical|health condition|disability|food bank|free meal|homeless|domestic abuse|religion|sexual|pregnan|crime|police)\b/i;

type Mode = "resident" | "business_draft";
type PostType = "offer" | "job" | "free_meal" | "community";
type ResidentIntent = { summary:string; area:string; categories:string[]; post_types:PostType[]; business_terms:string[]; budget_gbp:number|null; time_hint:string; commercial_signal_category:string|null };
type BusinessDraft = { type:PostType; title:string; body:string; category:string; expiry_days:number; recurrence:string; missing_fields:string[]; notes:string };

function cors(origin:string|null){ const allow=origin&&ALLOWED_ORIGINS.has(origin)?origin:"https://app.histreets.uk"; return {"Access-Control-Allow-Origin":allow,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"}; }
function json(body:unknown,status=200,origin:string|null=null){ return new Response(JSON.stringify(body),{status,headers:{...cors(origin),"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}}); }
function cleanText(value:unknown,max=500){ return String(value??"").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,max); }
async function sha256(value:string){ const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)); return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join(""); }
async function providerJson(system:string,user:string){ return cloudflareJson(system,user,CLOUDFLARE_AI_TOKEN,CLOUDFLARE_ACCOUNT_ID); }

function privateIntent(prompt:string):ResidentIntent{
  const lower=prompt.toLowerCase();
  const postTypes:PostType[]=[]; const terms:string[]=[];
  if(/free meal|food bank|free food/.test(lower)){ postTypes.push("free_meal","community"); terms.push("food bank"); }
  else if(/community|support|help/.test(lower)) postTypes.push("community");
  if(/pharmacy|chemist/.test(lower)) terms.push("pharmacy");
  if(/solicitor|legal|immigration|visa/.test(lower)) terms.push("solicitor");
  if(/job|work|employment/.test(lower)) postTypes.push("job");
  if(!terms.length){
    const ignored=new Set(["find","show","need","want","near","nearby","local","newham","please","where","what","with","that","this","from","around"]);
    terms.push(...lower.match(/[a-z0-9£]+/g)?.filter(word=>word.length>2&&!ignored.has(word)).slice(0,6)||[]);
  }
  return {summary:cleanText(prompt,180),area:(prompt.match(OUTCODE_RE)?.[0]||"").toUpperCase(),categories:[],post_types:[...new Set(postTypes)],business_terms:terms,budget_gbp:null,time_hint:"",commercial_signal_category:null};
}

function normaliseResidentIntent(raw:any,prompt:string):ResidentIntent{
  const outcode=(cleanText(raw?.area,16).match(OUTCODE_RE)?.[0]||prompt.match(OUTCODE_RE)?.[0]||"").toUpperCase();
  const categories=Array.isArray(raw?.categories)?raw.categories.map((v:unknown)=>cleanText(v,40).toLowerCase()).filter(Boolean).slice(0,4):[];
  const postTypes=Array.isArray(raw?.post_types)?raw.post_types.filter((v:unknown)=>["offer","job","free_meal","community"].includes(String(v))).slice(0,4):[];
  const terms=Array.isArray(raw?.business_terms)?raw.business_terms.map((v:unknown)=>cleanText(v,60).toLowerCase()).filter(Boolean).slice(0,6):[];
  const signal=cleanText(raw?.commercial_signal_category,30).toLowerCase();
  return {summary:cleanText(raw?.summary||prompt,180),area:outcode,categories,post_types:postTypes as PostType[],business_terms:terms,budget_gbp:Number.isFinite(Number(raw?.budget_gbp))?Math.max(0,Math.min(10000,Number(raw.budget_gbp))):null,time_hint:cleanText(raw?.time_hint,60),commercial_signal_category:ALLOWED_SIGNAL_CATEGORIES.has(signal)&&!SENSITIVE_TERMS.test(prompt)?signal:null};
}
function scoreText(values:Array<string|null|undefined>,terms:string[]){ if(!terms.length)return 1; const haystack=values.filter(Boolean).join(" ").toLowerCase(); let score=0; for(const term of terms)if(haystack.includes(term))score+=3; return score; }

function fallbackBusinessDraft(prompt:string):BusinessDraft{
  const lower=prompt.toLowerCase();
  const type:PostType=/\b(job|hiring|vacancy|recruit|staff|assistant|worker)\b/.test(lower)?"job":/\b(free meal|free food|food bank)\b/.test(lower)?"free_meal":/\b(community|support|workshop|event|class|advice)\b/.test(lower)?"community":"offer";
  const title=cleanText(prompt.split(/[.!?]/)[0],90)||"Local update";
  const missing:string[]=[];
  if(type==="job"){
    if(!/[£$]|\bpay|salary|wage|per hour\b/.test(lower))missing.push("pay");
    if(!/\bhours?|full.?time|part.?time|shift\b/.test(lower))missing.push("hours");
    if(!/\bnewham|e6|e7|e12|e13|e15|e16|e20|location|address|remote|hybrid|on.?site\b/.test(lower))missing.push("location");
  }
  if(type==="offer"&&!/\bdiscount|off|deal|offer|£|free\b/.test(lower))missing.push("offer value");
  return {type,title,body:cleanText(prompt,1200),category:type==="job"?"Local job":type==="offer"?"Local offer":type==="free_meal"?"Free meal":"Community support",expiry_days:type==="job"?30:7,recurrence:"",missing_fields:missing,notes:"External AI was unavailable, so this draft uses only the owner's exact wording."};
}

async function residentMode(prompt:string,req:Request,origin:string|null){
  const fingerprintSource=`${req.headers.get("x-forwarded-for")||req.headers.get("cf-connecting-ip")||"unknown"}|${req.headers.get("user-agent")||"unknown"}`;
  const keyHash=await sha256(`resident|${fingerprintSource}`); const quota=await db.rpc("consume_ai_quota",{p_key_hash:keyHash,p_limit:40});
  if(quota.error||quota.data!==true)return json({error:"Daily AI limit reached. Search and map remain available."},429,origin);
  const isSensitive=SENSITIVE_TERMS.test(prompt); let intent:ResidentIntent; let aiProcessing="local_private_fallback";
  if(isSensitive){ intent=privateIntent(prompt); }
  else{
    try{ const parsed=await providerJson(`You are the intent engine for HiStreets, a Newham-only local discovery platform. Convert the resident request to strict JSON only. Never answer the request. Never invent listings. Allowed post types: offer, job, free_meal, community. Commercial signal categories may only be food_drink, jobs, retail, beauty, local_services, leisure. Extract only an explicit Newham outward postcode (E6,E7,E12,E13,E15,E16,E20), otherwise area="". JSON shape: {"summary":"","area":"","categories":[],"post_types":[],"business_terms":[],"budget_gbp":null,"time_hint":"","commercial_signal_category":null}`,prompt); intent=normaliseResidentIntent(parsed,prompt); aiProcessing="cloudflare_intent"; }
    catch(error){ console.error("resident intent provider fallback",error); intent=privateIntent(prompt); aiProcessing="local_resilient_fallback"; }
  }
  const terms=[...intent.business_terms,...intent.categories].filter(Boolean);
  const safeTerms=terms.map(term=>term.toLowerCase().replace(/[^a-z0-9 £&-]/g," ").replace(/\s+/g," ").trim()).filter(Boolean).slice(0,6);
  let businessQuery=db.from("businesses").select("id,name,category,description,address,lat,lng,opening_hours,verification_status,source,claimed_by").in("verification_status",["unclaimed","verified"]).or("source.in.(osm,overture,owner_registration,admin_registration,admin_manual,manual),claimed_by.not.is.null");
  if(safeTerms.length)businessQuery=businessQuery.or(safeTerms.flatMap(term=>[`name.ilike.%${term}%`,`category.ilike.%${term}%`,`description.ilike.%${term}%`]).join(","));
  if(intent.area)businessQuery=businessQuery.ilike("address",`%${intent.area}%`);
  let postQuery=db.from("posts").select("id,business_id,type,title,body,category,starts_at,expires_at,recurrence,status,source,lat,lng,details,business:businesses(id,name,category,address,lat,lng,source,verification_status,claimed_by)").eq("status","live").gt("expires_at",new Date().toISOString());
  if(safeTerms.length)postQuery=postQuery.or(safeTerms.flatMap(term=>[`title.ilike.%${term}%`,`body.ilike.%${term}%`,`category.ilike.%${term}%`]).join(","));
  const [businessResult,postResult]=await Promise.all([
    businessQuery.limit(120),
    postQuery.limit(120),
  ]);
  if(businessResult.error||postResult.error){ console.error("AI source query failed",businessResult.error,postResult.error); return json({error:"Local data is temporarily unavailable. Please try the map again shortly."},503,origin); }
  const area=intent.area.toLowerCase();
  const approved=(row:any)=>row?.verification_status==="verified"&&(Boolean(row.claimed_by)||["owner_registration","admin_registration","admin_manual","manual"].includes(row.source))&&typeof row.lat==="number"&&typeof row.lng==="number"&&row.lat>=51.490&&row.lat<=51.565&&row.lng>=-0.030&&row.lng<=0.100;
  const publicBusiness=(row:any)=>{if(!row)return null;const {claimed_by,...safe}=row;return {...safe,is_claimed:Boolean(claimed_by)};};
  const publicDirectory=(row:any)=>approved(row)||(row?.verification_status==='unclaimed'&&!row.claimed_by&&['osm','overture'].includes(row.source)&&typeof row.lat==='number'&&typeof row.lng==='number'&&row.lat>=51.490&&row.lat<=51.565&&row.lng>=-0.030&&row.lng<=0.100);
  const businesses=(businessResult.data||[]).filter(publicDirectory).map((row:any)=>({...publicBusiness(row),_score:scoreText([row.name,row.category,row.description,row.address],terms)+(area&&String(row.address||"").toLowerCase().includes(area)?4:0)})).filter((row:any)=>row._score>0).sort((a:any,b:any)=>b._score-a._score).slice(0,6).map(({_score,...row}:any)=>row);
  const desiredTypes=new Set(intent.post_types);
  const posts=(postResult.data||[]).map((row:any)=>{ const business=Array.isArray(row.business)?row.business[0]:row.business; if(row.business_id?!approved(business):!["community","free_meal"].includes(row.type))return null; return {...row,business:publicBusiness(business),lat:row.lat??business?.lat,lng:row.lng??business?.lng}; }).filter((row:any)=>row&&(!desiredTypes.size||desiredTypes.has(row.type))).map((row:any)=>({...row,_score:scoreText([row.title,row.body,row.category,row.business?.name,row.business?.category,row.business?.address],terms)+(area&&String(row.business?.address||"").toLowerCase().includes(area)?4:0)})).filter((row:any)=>row._score>0||desiredTypes.has(row.type)).sort((a:any,b:any)=>b._score-a._score).slice(0,8).map(({_score,...row}:any)=>row);
  if(intent.area&&intent.commercial_signal_category){ try{ await db.rpc("record_ai_opportunity_signal",{p_area:intent.area,p_category:intent.commercial_signal_category}); }catch{} }
  const pieces:string[]=[];
  if(isSensitive)pieces.push("For privacy, I handled this request without sending it to external AI.");
  if(posts.length||businesses.length){ pieces.push(`I found ${posts.length+businesses.length} real HiStreets result${posts.length+businesses.length===1?"":"s"}${intent.area?` around ${intent.area}`:" in Newham"}.`); if(posts.length)pieces.push(`${posts.length} current ${posts.length===1?"post matches":"posts match"} what you asked for.`); if(businesses.length)pieces.push(`${businesses.length} local business ${businesses.length===1?"listing is":"listings are"} also relevant.`); }
  else{ pieces.push(`I couldn't find a HiStreets result for that${intent.area?` around ${intent.area}`:" in Newham"} yet.`); pieces.push("Try a broader category or postcode. I won't invent a local listing."); }
  return json({mode:"resident",answer:pieces.join(" "),intent,businesses,posts,source:"histreets_public_data",ai_processing:aiProcessing,generated_at:new Date().toISOString()},200,origin);
}

async function businessMode(prompt:string,businessId:string,req:Request,origin:string|null){
  const authHeader=req.headers.get("authorization")||""; if(!authHeader.toLowerCase().startsWith("bearer "))return json({error:"Sign in to use Business Copilot."},401,origin);
  const token=authHeader.slice(7).trim(); const userResult=await db.auth.getUser(token); const user=userResult.data.user; if(!user)return json({error:"Your session has expired. Sign in again."},401,origin);
  const roleResult=await db.from("profiles").select("role").eq("id",user.id).maybeSingle(); const role=String(roleResult.data?.role||"");
  let businessQuery=db.from("businesses").select("id,name,category,description,address,opening_hours,verification_status,claimed_by,source").eq("id",businessId).eq("verification_status","verified"); if(!["admin","super_admin"].includes(role))businessQuery=businessQuery.eq("claimed_by",user.id);
  const businessResult=await businessQuery.maybeSingle(); if(businessResult.error||!businessResult.data)return json({error:"This verified business is not available to your account."},403,origin);
  const quotaKey=await sha256(`business|${user.id}`); const quota=await db.rpc("consume_ai_quota",{p_key_hash:quotaKey,p_limit:100}); if(quota.error||quota.data!==true)return json({error:"Daily Business Copilot limit reached. Manual posting remains available."},429,origin);
  const b=businessResult.data as any; let raw:any; let aiProcessing="cloudflare_draft";
  try{ raw=await providerJson(`You are HiStreets Business Copilot. Draft a factual local post for the verified business below. Do not invent prices, pay, dates, opening hours, benefits, certifications or conditions that the owner did not provide. If important information is missing, list it in missing_fields instead of guessing. Keep public copy clear, inclusive and concise. Return JSON only with shape {"type":"offer|job|free_meal|community","title":"","body":"","category":"","expiry_days":7,"recurrence":"","missing_fields":[],"notes":""}. For jobs, if pay/hours are not supplied, mention them in missing_fields. Never auto-publish and never claim official endorsement. Business: ${JSON.stringify({name:b.name,category:b.category,address:b.address,description:b.description,opening_hours:b.opening_hours})}`,prompt); }
  catch(error){ console.error("business draft provider fallback",error); raw=fallbackBusinessDraft(prompt); aiProcessing="local_resilient_fallback"; }
  const type:PostType=["offer","job","free_meal","community"].includes(String(raw?.type))?raw.type:"offer";
  const draft:BusinessDraft={type,title:cleanText(raw?.title,90),body:cleanText(raw?.body,1200),category:cleanText(raw?.category,80)||(type==="job"?"Local job":type==="offer"?"Local offer":type==="free_meal"?"Free meal":"Community support"),expiry_days:Math.max(1,Math.min(type==="job"?60:30,Math.round(Number(raw?.expiry_days)||(type==="job"?30:7)))),recurrence:cleanText(raw?.recurrence,120),missing_fields:Array.isArray(raw?.missing_fields)?raw.missing_fields.map((v:unknown)=>cleanText(v,80)).filter(Boolean).slice(0,8):[],notes:cleanText(raw?.notes,240)};
  if(!draft.title||!draft.body)return json({error:"I couldn't create a reliable draft from that. Add a little more detail and try again."},422,origin);
  return json({mode:"business_draft",business:{id:b.id,name:b.name},draft,ai_processing:aiProcessing,requires_owner_review:true,published:false},200,origin);
}

Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin"); if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(origin)}); if(req.method!=="POST")return json({error:"Method not allowed"},405,origin); if(origin&&!ALLOWED_ORIGINS.has(origin))return json({error:"Origin not allowed"},403,origin);
  let body:any; try{body=await req.json();}catch{return json({error:"Invalid request"},400,origin);} const mode:Mode=body?.mode==="business_draft"?"business_draft":"resident"; const prompt=cleanText(body?.prompt,800); if(prompt.length<2)return json({error:"Tell HiStreets what you need."},400,origin);
  try{ if(mode==="business_draft")return await businessMode(prompt,cleanText(body?.business_id,64),req,origin); return await residentMode(prompt,req,origin); }catch(error){ console.error("Unhandled AI gateway error",error); return json({error:"HiStreets AI is temporarily unavailable. Core map and search features are still available."},500,origin); }
});
