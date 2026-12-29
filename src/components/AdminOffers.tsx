import { useEffect, useState } from 'react'
import { Tag, Store } from 'lucide-react'
import { loadMyVerifiedBusinesses } from '../lib/data'
import { fullPostcodeIsInNewham, lookupFullPostcode, postcodePoint } from '../lib/postcode'
import { supabase } from '../lib/supabase'
import type { Business } from '../types'

type DirectoryRow = Pick<Business,'id'|'name'|'category'|'address'|'source'>
const emptyRegistration = { name:'', category:'', description:'', address:'', website:'', phone:'', email:'', postcode:'' }
const defaultDate = () => { const d=new Date(); d.setDate(d.getDate()+30); return d.toISOString().slice(0,10) }
const maxDate = () => { const d=new Date(); d.setDate(d.getDate()+89); return d.toISOString().slice(0,10) }

function message(error: unknown) {
  if (error && typeof error === 'object' && 'message' in error) return String(error.message)
  return 'Unable to complete this action. Check the business details and try again.'
}
export default function AdminOffers({ onPublished }: { onPublished: () => void }) {
  const [businesses,setBusinesses]=useState<Business[]>([])
  const [businessId,setBusinessId]=useState('')
  const [mode,setMode]=useState<'existing'|'directory'|'register'>('existing')
  const [query,setQuery]=useState('')
  const [results,setResults]=useState<DirectoryRow[]>([])
  const [selectedDirectory,setSelectedDirectory]=useState('')
  const [registration,setRegistration]=useState(emptyRegistration)
  const [authorisation,setAuthorisation]=useState('')
  const [confirmed,setConfirmed]=useState(false)
  const [title,setTitle]=useState('')
  const [body,setBody]=useState('')
  const [expires,setExpires]=useState(defaultDate)
  const [redemption,setRedemption]=useState('')
  const [terms,setTerms]=useState('')
  const [busy,setBusy]=useState(false)
  const [status,setStatus]=useState('')
  const [failed,setFailed]=useState(false)
  async function refresh(selected?: string) {
    const rows=await loadMyVerifiedBusinesses()
    setBusinesses(rows)
    setBusinessId(current=>selected|| (rows.some(b=>b.id===current)?current:rows[0]?.id||''))
  }
  useEffect(()=>{void refresh().catch(error=>{setFailed(true);setStatus(message(error))})},[])
  async function perform(operation:()=>Promise<void>) {
    if(busy)return
    setBusy(true);setFailed(false);setStatus('')
    try{await operation()}catch(error){setFailed(true);setStatus(message(error))}finally{setBusy(false)}
  }
  function switchMode(next: typeof mode) {
    setMode(next);setConfirmed(false);setAuthorisation('');setStatus('');setFailed(false)
  }
  async function searchDirectory() {
    await perform(async()=>{
      if(!supabase)throw new Error('Supabase unavailable')
      const {data,error}=await supabase.rpc('admin_search_directory_for_offers',{p_query:query.trim()})
      if(error)throw error
      setResults(data||[]);setSelectedDirectory('');setStatus(data?.length?'Choose the matching public listing.':'No matching listing. Register the business if its public details and permission have been confirmed.')
      setConfirmed(false)
    })
  }
  const hasAuthorisation=confirmed&&authorisation.trim().length>=10
  async function approveDirectory() {
    await perform(async()=>{
      if(!supabase||!hasAuthorisation||!selectedDirectory)throw new Error('Select the business and record permission.')
      const {data,error}=await supabase.rpc('admin_approve_directory_for_offers',{p_business_id:selectedDirectory,p_authorisation:authorisation.trim()})
      if(error)throw error
      await refresh(String(data));setMode('existing');setConfirmed(false);setStatus('Approved for publishing on behalf of this business. No ownership was claimed.')
    })
  }
  async function register() {
    await perform(async()=>{
      if(!supabase||!hasAuthorisation)throw new Error('Record the business authorisation first.')
      const lookup=await lookupFullPostcode(registration.postcode)
      const point=postcodePoint(lookup.result)
      if(!lookup.ok||!point||!fullPostcodeIsInNewham(lookup.result))throw new Error('Enter a valid full Newham postcode.')
      const {data,error}=await supabase.rpc('admin_register_business_for_offers',{
        p_name:registration.name.trim(),p_category:registration.category.trim(),p_description:registration.description.trim(),
        p_address:registration.address.trim(),p_website:registration.website.trim(),p_phone:registration.phone.trim(),p_email:registration.email.trim(),
        p_lat:point.lat,p_lng:point.lng,p_authorisation:authorisation.trim(),
      })
      if(error)throw error
      setRegistration(emptyRegistration)
      await refresh(String(data));setMode('existing');setConfirmed(false);setStatus('Business registered for authorised publishing. The map location is postcode-based; no ownership was claimed.')
    })
  }
  async function publish() {
    await perform(async()=>{
      if(!supabase||!hasAuthorisation||!businessId)throw new Error('Choose the approved business and record permission.')
      const {error}=await supabase.rpc('admin_publish_offer_on_behalf',{
        p_business_id:businessId,p_title:title.trim(),p_body:body.trim(),p_expires_at:new Date(expires+'T23:59:59').toISOString(),
        p_redemption:redemption.trim(),p_terms:terms.trim(),p_authorisation:authorisation.trim(),
      })
      if(error)throw error
      setStatus('Offer published with the administrator authorisation record.');setTitle('');setBody('');setRedemption('');setTerms('');setAuthorisation('');setConfirmed(false);onPublished()
    })
  }
  const authority=<div className="workspace-card"><label>Business authorisation reference (private audit record)<textarea required minLength={10} maxLength={500} value={authorisation} onChange={e=>setAuthorisation(e.target.value)} placeholder="Owner's permission and date; do not include personal information or credentials." /></label><label className="checkbox-row"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} /> I confirm the business has authorised these exact details and the proposed offer.</label></div>
  return <section className="workspace-card" aria-labelledby="admin-offers-title">
    <h2 id="admin-offers-title"><Tag size={20}/> Publish authorised offers</h2>
    <p>Publish a real offer on behalf of an approved local business. Permission is recorded privately; no ownership or customer relationship is inferred.</p>
    <div className="workspace-tabs"><button type="button" className={mode==='existing'?'active':''} onClick={()=>switchMode('existing')}>Approved businesses</button><button type="button" className={mode==='directory'?'active':''} onClick={()=>switchMode('directory')}>Find directory business</button><button type="button" className={mode==='register'?'active':''} onClick={()=>switchMode('register')}><Store size={16}/> Register business</button></div>
    {mode==='existing'&&<form onSubmit={e=>{e.preventDefault();void publish()}}>
      <label>Approved business<select required value={businessId} onChange={e=>{setBusinessId(e.target.value);setConfirmed(false);setAuthorisation('')}}><option value="">Select business</option>{businesses.map(b=><option value={b.id} key={b.id}>{b.name}{b.address?' · '+b.address:''}</option>)}</select></label>
      {!businesses.length&&<p>Find an existing directory business or register a real business first.</p>}
      <label>Offer title<input value={title} onChange={e=>setTitle(e.target.value)} required minLength={4} maxLength={90}/></label>
      <label>Offer description<textarea value={body} onChange={e=>setBody(e.target.value)} required minLength={12} maxLength={1200}/></label>
      <label>Expiry date<input type="date" required min={new Date().toISOString().slice(0,10)} max={maxDate()} value={expires} onChange={e=>setExpires(e.target.value)}/></label>
      <label>How to redeem<input required minLength={3} maxLength={300} value={redemption} onChange={e=>setRedemption(e.target.value)}/></label>
      <label>Offer terms<textarea maxLength={600} value={terms} onChange={e=>setTerms(e.target.value)} /></label>
      {authority}
      <button className="primary-button" disabled={busy||!businessId||!hasAuthorisation||!title.trim()||!body.trim()||!redemption.trim()} type="submit">{busy?'Publishing…':'Publish authorised offer'}</button>
    </form>}
    {mode==='directory'&&<div><form onSubmit={e=>{e.preventDefault();void searchDirectory()}}><label>Business name<input required minLength={2} maxLength={100} value={query} onChange={e=>setQuery(e.target.value)}/></label><button type="submit" disabled={busy||query.trim().length<2}>Search directory</button></form>
      {results.length>0&&<><label>Matching business<select value={selectedDirectory} onChange={e=>{setSelectedDirectory(e.target.value);setConfirmed(false);setAuthorisation('')}}><option value="">Select matching business</option>{results.map(row=><option key={row.id} value={row.id}>{row.name} · {row.address||row.category}</option>)}</select></label>{authority}<button type="button" disabled={busy||!selectedDirectory||!hasAuthorisation} onClick={()=>void approveDirectory()}>Approve for authorised offers</button></>}
    </div>}
    {mode==='register'&&<form onSubmit={e=>{e.preventDefault();void register()}}>
      <p>Use the business's published public contact information. The map uses the verified Newham postcode, not a fabricated shopfront location.</p>
      {([['name','Trading name',true],['category','Business category',true],['address','Public business address',true],['postcode','Full Newham postcode',true],['website','Public website',false],['phone','Public telephone',false],['email','Public business email',false]] as const).map(([key,label,required])=><label key={key}>{label}<input type={key==='email'?'email':key==='website'?'url':'text'} required={required} value={registration[key]} onChange={e=>setRegistration(current=>({...current,[key]:e.target.value}))}/></label>)}
      <label>Description<textarea value={registration.description} maxLength={1200} onChange={e=>setRegistration(current=>({...current,description:e.target.value}))}/></label>
      {authority}
      <button type="submit" disabled={busy||!hasAuthorisation}>{busy?'Registering…':'Register authorised business'}</button>
    </form>}
    {status&&<p role={failed?'alert':'status'}>{status}</p>}
  </section>
}
