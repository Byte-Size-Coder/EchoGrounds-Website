import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {writeFile} from 'node:fs/promises'
import slugs from './slugs.json' with {type:'json'}

const source = '3379bf1f-ff95-80da-895b-000ba28f8802'
const audiences = ['Public','Admin']
const plain = rich => rich.map(r => r.plain_text).join('')
export const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const key = id => id.replaceAll('-','').toLowerCase()
export function select(page) {
  const p = page.properties
  const audience = p.Audience?.select?.name
  if (page.archived || page.in_trash || page.is_archived || !audiences.includes(audience) ||
      p['Documentation Status']?.select?.name !== 'Published') return null
  const title = plain(p.Title.title).trim()
  const id = key(page.id)
  if (!title || !/^[a-f0-9]{32}$/.test(id)) throw Error('Invalid article identity')
  return {id, slug:slugs[id] || 'guide-'+id, title, audience,
    category:p.Category?.select?.name || 'General',
    updated:p['Last Updated']?.date?.start?.slice(0,10) || page.last_edited_time.slice(0,10)}
}

async function request(path, body) {
  for (let attempt=0; attempt<5; attempt++) {
    await wait(350)
    const res = await fetch('https://api.notion.com/v1/'+path, {
      method:body ? 'POST':'GET', redirect:'error', signal:AbortSignal.timeout(30000),
      headers:{Authorization:'Bearer '+process.env.NOTION_TOKEN,'Notion-Version':'2025-09-03','Content-Type':'application/json'},
      body:body && JSON.stringify(body)
    })
    if (res.ok) return res.json()
    if (res.status!==429 && res.status<500) throw Error('Notion HTTP '+res.status)
    await wait(1000*(Number(res.headers.get('retry-after')) || 2**attempt))
  }
  throw Error('Notion unavailable')
}
async function paginate(get) {
  const rows=[]
  let cursor
  do {
    const data=await get(cursor)
    if (!Array.isArray(data.results) || (data.has_more && !data.next_cursor)) throw Error('Incomplete Notion response')
    rows.push(...data.results)
    cursor=data.has_more ? data.next_cursor : null
  } while(cursor)
  return rows
}
export async function catalog() {
  if (!process.env.NOTION_TOKEN) throw Error('Set NOTION_TOKEN or build with --empty for local preview')
  const schema=await request('data_sources/'+source)
  for (const name of ['Audience','Documentation Status','Category']) {
    if (schema.properties[name]?.type!=='select') throw Error('Unexpected Notion schema: '+name)
  }
  const filter={and:[
    {property:'Documentation Status',select:{equals:'Published'}},
    {or:audiences.map(equals=>({property:'Audience',select:{equals}}))}
  ]}
  const pages=await paginate(start_cursor=>request('data_sources/'+source+'/query',{filter,start_cursor,page_size:100}))
  return pages.map(select).filter(Boolean).sort((a,b)=>a.title.localeCompare(b.title,'en'))
}

export async function blocks(id) {
  const rows=await paginate(cursor=>request('blocks/'+id+'/children?page_size=100'+(cursor?'&start_cursor='+encodeURIComponent(cursor):'')))
  for(const row of rows) {
    if (row.has_children && !['child_page','child_database','synced_block','link_to_page'].includes(row.type))
      row.children=await blocks(row.id)
  }
  return rows
}

// These two existing, reviewed uploads predate the caption convention.
const descriptions = {
  '43b9bf1fff95807fbca1fb1944f8f95b':'Sign in with your invited email address and choose Send sign-in link.',
  '43b9bf1fff9580fd90b8dd514f4e41b5':'Settings shows a Preferred name field and Save preferred name button.'
}
async function screenshot(image,dir,blockId) {
  const id=key(blockId || '')
  // The original dashboard capture contains a personal email. Replace the block with a clean upload.
  if(id==='43b9bf1fff958059b143d231164712e3') {
    console.warn('::warning::Omitted original sign-in dashboard screenshot. Replace with a redacted upload.')
    return ''
  }
  if(image.type!=='file') throw Error('Upload screenshots directly to Notion')
  const url=new URL(image.file.url)
  const host=url.hostname
  if(url.protocol!=='https:' || !(host.endsWith('.amazonaws.com') || host.endsWith('.notion.so') || host.endsWith('.notionusercontent.com')))
    throw Error('Unsupported screenshot host')
  const alt=(image.alt_text || plain(image.caption || []) || descriptions[id] || '').trim()
  if(!alt || /screenshot to add/i.test(alt)) {
    console.warn('::warning::Omitted screenshot without a descriptive caption. Check block '+id)
    return ''
  }
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)})
  const type=response.headers.get('content-type')?.split(';')[0]
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[type]
  if(!response.ok || !ext) throw Error('Use PNG, JPEG or WebP screenshots')
  const bytes=Buffer.from(await response.arrayBuffer())
  if(bytes.length>12*1024*1024) throw Error('Screenshot over 12 MB')
  const file=createHash('sha256').update(bytes).digest('hex')+'.'+ext
  await writeFile(dir+'/'+file,bytes)
  return '<figure><img loading="lazy" src="/help/media/'+file+'" alt="'+esc(alt)+'"></figure>'
}

function destination(href,links) {
  try {
    const url=new URL(href)
    if (/(^|\.)notion\.(so|com|site)$/.test(url.hostname)) {
      const id=key(url.pathname).match(/[a-f0-9]{32}\/?$/i)?.[0].slice(0,32)
      return links.get(id)
    }
    if(['https:','mailto:'].includes(url.protocol) && !url.username && !url.password) return url.href
  } catch { return null }
}

export async function render(rows,links,dir) {
  const headings=[], related=new Set(), words=[]
  function inline(rich) {
    // Notion sometimes stores a screenshot instruction in the same paragraph as a step.
    const raw=plain(rich)
    const visible=raw.split(/(?:📷\s*)?Screenshot to add/i)[0].trimEnd()
    if(!visible.trim()) return ''
    words.push(visible)
    let remaining=visible.length
    return rich.map(r=>{
      if(remaining<=0) return ''
      let value=esc(r.plain_text.slice(0,remaining)).replaceAll('\n','<br>')
      remaining-=r.plain_text.length
      if(r.annotations?.code) value='<code>'+value+'</code>'
      if(r.annotations?.italic) value='<em>'+value+'</em>'
      if(r.annotations?.bold) value='<strong>'+value+'</strong>'
      const href=destination(r.href,links)
      if(href?.startsWith('/help/')) related.add(href)
      return href ? '<a href="'+esc(href)+'">'+value+'</a>' : value
    }).join('')
  }
  async function group(items) {
    let html='', list=''
    for (const row of items) {
      const type=row.type, block=row[type]
      if(row.archived || row.in_trash || ['child_page','child_database','synced_block','link_to_page','table_of_contents','breadcrumb'].includes(type)) continue
      const body=inline(block?.rich_text || [])
      if(!body && block?.rich_text && !row.children) continue
      const tag=type==='numbered_list_item'?'ol':type==='bulleted_list_item'?'ul':''
      if(list!==tag) {
        if(list) html+='</'+list+'>'
        if(tag) html+='<'+tag+'>'
        list=tag
      }
      const children=row.children ? await group(row.children) : ''
      if(tag) html+='<li>'+body+children+'</li>'
      else if(type.startsWith('heading_')) {
        const id='section-'+(headings.length+1)
        headings.push({id,label:body.replace(/<[^>]*>/g,'')})
        html+='<h2 id="'+id+'">'+body+'</h2>'+children
      } else if(type==='image') html+=await screenshot(block,dir,row.id)
      else if(type==='divider') html+='<hr>'
      else if(type==='code') html+='<pre>'+body+'</pre>'
      else if(type==='toggle') html+='<details><summary>'+body+'</summary>'+children+'</details>'
      else if(['column','column_list'].includes(type)) html+=children
      else if(['paragraph','quote','callout','to_do'].includes(type)) html+='<p>'+body+'</p>'+children
      else throw Error('Unsupported published block: '+type)
    }
    return html+(list?'</'+list+'>':'')
  }
  const html=await group(rows)
  if(!html.trim()) throw Error('Published guide has no readable content')
  return {html,headings,related,text:words.join(' ')}
}
