import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
test('admin offer entry points require super-admin and never claim owner membership',async()=>{
  const sql=await readFile('supabase/migrations/20261230000500_super_admin_offers.sql','utf8')
  assert.equal((sql.match(/public\.current_user_role\(\) is distinct from 'super_admin'/g)||[]).length,4)
  assert.match(sql,/admin_published_offer_on_behalf/)
  assert.match(sql,/record a business authorisation reference/)
  assert.match(sql,/histreets_post_auto_approval_reason/)
  assert.match(sql,/a matching current offer already exists/)
  assert.doesNotMatch(sql,/insert into public\.business_memberships|set claimed_by\s*=/i)
  assert.equal((sql.match(/from public,anon;/g)||[]).length,4)
  const ui=await readFile('src/components/Profile.tsx','utf8')
  assert.match(ui,/adminSection === 'offers' && role === 'super_admin'/)
});

test('corrective migration derives coordinates from geometry without changing authorisation', async()=>{
  const sql=await readFile('supabase/migrations/20261230001000_fix_generated_offer_coordinates.sql','utf8')
  assert.match(sql,/public\.current_user_role\(\) is distinct from 'super_admin'/)
  assert.match(sql,/geom,verification_status,source/)
  assert.doesNotMatch(sql,/geom,lat,lng,verification_status/)
  assert.doesNotMatch(sql,/set claimed_by\s*=/i)
})
