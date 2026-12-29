import ContentSafety from './ContentSafety'
import { useEffect } from 'react'
import { BadgeCheck, Clock3, Globe, Mail, MapPin, MessageCircle, Phone, Tag } from 'lucide-react'
import { publicWebsite, websiteLabel } from '../lib/businessContact'
import { directionsUrl } from '../lib/newham'
import { isApprovedBusinessListing } from '../lib/publicDiscovery'
import { trackBusinessEvent } from '../lib/workspaces'
import type { Business, Post, PostType } from '../types'

function whatsappNumber(value?: string | null) {
  let digits = String(value || '').replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = `44${digits.slice(1)}`
  return digits
}

function fsaBadge(business: Business) {
  if (business.fsa_rating == null || Number(business.fsa_match_confidence || 0) < 0.85) return null
  return <span className="listing-chip hygiene">Hygiene {business.fsa_rating}/5</span>
}

function postLabel(type: PostType) {
  if (type === 'offer') return 'Local offer'
  if (type === 'job') return 'Local job'
  if (type === 'free_meal') return 'Free meal'
  return 'Community help'
}

function postEmoji(type: PostType) {
  if (type === 'offer') return '🔥'
  if (type === 'job') return '💼'
  if (type === 'free_meal') return '🍽️'
  return '🤝'
}

function smartCategoryLabel(business: Business) {
  const text = `${business.category || ''} ${business.name || ''}`.toLowerCase()
  if (/mcdonald|kfc|burger king|subway|domino|pizza hut|takeaway|fast.?food|chicken|pizza|kebab|burger/.test(text)) return 'Takeaway / fast food'
  if (/restaurant|grill|diner|bistro/.test(text)) return 'Restaurant'
  if (/cafe|coffee|tea/.test(text)) return 'Cafe'
  if (/pharmacy|chemist|boots/.test(text)) return 'Pharmacy'
  if (/dentist|dental/.test(text)) return 'Dentist'
  if (/optician|optical/.test(text)) return 'Optician'
  if (/solicitor|lawyer|legal|immigration/.test(text)) return 'Solicitor / legal'
  if (/accountant|accounting|tax|book.?keeping/.test(text)) return 'Accountant'
  if (/mechanic|garage|mot|car repair|tyre|motorcycle/.test(text)) return 'Mechanic / vehicle'
  if (/tailor|tailoring|alteration|sewing/.test(text)) return 'Tailoring'
  if (/hair|barber|beauty|nail|salon/.test(text)) return 'Beauty / barber'
  if (/church|mosque|temple|place.?of.?worship|charity|community/.test(text)) return 'Community place'
  if (!business.category) return 'Local business'
  const c = business.category.replace(/_/g, ' ').trim()
  return c ? c.charAt(0).toUpperCase() + c.slice(1) : 'Local business'
}

export default function BusinessDetailSheet({ business, posts }: { business: Business; posts: Post[] }) {
  const website = publicWebsite(business.website)
  const isVerified = isApprovedBusinessListing(business)
  const activePosts = isVerified ? posts.filter(p => p.status === 'live' && Date.parse(p.expires_at) > Date.now() && ['offer', 'job', 'free_meal', 'community'].includes(p.type)) : []
  const isServiceArea = /^Serves Newham\b/i.test(business.address || '')
  const destinationLabel = [business.name, business.address || 'Newham London'].filter(Boolean).join(', ')
  const whatsapp = whatsappNumber(business.whatsapp)

  useEffect(() => {
    trackBusinessEvent(business.id, 'listing_view')
    activePosts.forEach(post => trackBusinessEvent(business.id, 'content_view', post.id))
  }, [business.id, activePosts.map(post => post.id).join(',')])

  return (
    <>
      <div className="sheet-handle" />
      {business.photo_url && <img className="business-photo" src={business.photo_url} alt={business.name} />}

      <header className="business-hero">
        <div>
          <p className="eyebrow">{smartCategoryLabel(business)}</p>
          <h2>{business.name}</h2>
          <div className="listing-meta-row">
            {isVerified
              ? <span className="status-pill verified"><BadgeCheck size={14} /> Approved business</span>
              : <span className="status-pill soft">Public directory</span>}
            {business.wheelchair && <span className="status-pill soft">♿ Wheelchair: {business.wheelchair}</span>}
          </div>
        </div>
      </header>

      {activePosts.length > 0 ? (
        <section className="business-live-posts" aria-label="Live local posts">
          {activePosts.map(post => (
            <article className={`business-live-card ${post.type}`} key={post.id}>
              <div className="live-post-icon">{postEmoji(post.type)}</div>
              <div>
                <strong>{postLabel(post.type)}</strong>
                <h3>{post.title}</h3>
                <p>{post.body}</p><ContentSafety target={{ kind: 'post', id: post.id, label: post.title }} businessId={business.id} />
                {post.type === 'job' && (post.apply_phone || post.apply_url) && <small>Apply by {post.apply_phone ? 'phone/WhatsApp' : 'link'}</small>}
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <section className="business-facts" aria-label="Business information">
        <h3>{isServiceArea ? 'Contact & service area' : 'Contact & visit'}</h3>
        {business.description && <p className="business-description">{business.description}</p>}
        {business.address ? <p><MapPin size={16} /> <span>{business.address}</span></p> : <p><MapPin size={16} /> <span>{isServiceArea ? 'Serves Newham' : 'Address not available yet'}</span></p>}
        {business.opening_hours ? <p><Clock3 size={16} /> <span>Opening hours: {business.opening_hours}</span></p> : null}
        {business.phone ? <p><Phone size={16} /> <a href={`tel:${business.phone}`} onClick={() => trackBusinessEvent(business.id, 'phone_click')}>{business.phone}</a></p> : null}
        {business.email && <p><Mail size={16} /> <a href={`mailto:${business.email}`}>{business.email}</a></p>}
        {website ? <p><Globe size={16} /> <a href={website} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: 'anywhere' }} onClick={() => trackBusinessEvent(business.id, 'website_click')}>{websiteLabel(website)}</a></p> : null}
        {business.operator && business.operator !== business.name && <p>Operated by {business.operator}</p>}
        {!business.phone && !business.email && !website && <p className="trust">Contact details have not yet been published in the directory.</p>}
      </section>

      <div className="sheet-actions primary-actions">
        {!isServiceArea && <a href={directionsUrl(business.lat, business.lng, destinationLabel)} target="_blank" rel="noreferrer" onClick={() => trackBusinessEvent(business.id, 'directions_click')}>Directions</a>}
        {business.phone && <a href={`tel:${business.phone}`} onClick={() => trackBusinessEvent(business.id, 'phone_click')}>Call</a>}
        {whatsapp && <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" onClick={() => trackBusinessEvent(business.id, 'whatsapp_click')}><MessageCircle size={16} /> WhatsApp</a>}
        {website && <a href={website} target="_blank" rel="noreferrer" onClick={() => trackBusinessEvent(business.id, 'website_click')}>Website</a>}
      </div>

      {!business.is_claimed && <div className="claim-listing-action"><strong>Is this your business?</strong><span>Manage the listing and publish local updates.</span><a href="/business">Manage business</a></div>}

      <ContentSafety target={{ kind: 'business', id: business.id, label: business.name }} businessId={business.id} />
      <div className="listing-chip-row">
        {business.cuisine && <span className="listing-chip"><Tag size={12} /> {business.cuisine}</span>}
        {business.brand && <span className="listing-chip">{business.brand}</span>}
        {fsaBadge(business)}
      </div>

      {!isVerified && <p className="trust">Public directory information. Sources include OpenStreetMap, <a href="https://docs.overturemaps.org/attribution/" target="_blank" rel="noopener noreferrer">Overture Maps and its contributors</a>, and official public records. Confirm details with the business.</p>}
      {business.fsa_rating_date && business.fsa_rating != null && Number(business.fsa_match_confidence || 0) >= 0.85 && <p className="trust">Food hygiene source: Food Standards Agency · Rated on {new Date(business.fsa_rating_date).toLocaleDateString()}</p>}
    </>
  )
}
