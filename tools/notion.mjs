import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import {writeFile} from 'node:fs/promises'
import slugs from './slugs.json' with {type:'json'}

export const quickId='4469bf1fff958104804ce3595f127168'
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
export async function catalog(report) {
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
  if(report) {
    const excluded=await paginate(start_cursor=>request('data_sources/'+source+'/query',{
      filter:{and:[filter.and[1],{property:'Documentation Status',select:{does_not_equal:'Published'}}]},start_cursor,page_size:100}))
    report.push('Unpublished learner and educator pages excluded: '+excluded.length)
    for(const [id,name] of [[quickId,'Quick answers'],['3739bf1fff958035b4f9c02892a6e45a','Data Sovereignty Statement']]){
      if(pages.some(p=>key(p.id)===id && select(p))) continue
      let reason='outside the published catalogue'
      try { await request('pages/'+id) }
      catch(e){
        if(!/^Notion HTTP (403|404)$/.test(e.message)) throw e
        reason='inaccessible or deleted ('+e.message+'). Check the website connection'
      }
      report.push(name+' omitted: '+reason)
      console.warn('::warning::'+report.at(-1))
    }
  }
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

const withheld=new Set([
  "43b9bf1fff958069824fc6d56023fddc",
  "43b9bf1fff9580cfb1d2c92e1cd25233",
  "43b9bf1fff95804eb5a7c12826726cf1",
  "43b9bf1fff95802ba84adc659f72b5f8",
  "43b9bf1fff9580ea8a19ca3f9754e81a",
  "43b9bf1fff9580e8a3afc844580caa80",
  "43b9bf1fff95806a9851f2dc9e17b730",
  "43b9bf1fff958054be75e3cc95a5c2ab",
  "43b9bf1fff958059b143d231164712e3"
])
// Reviewed uploads only. Author descriptions take precedence.
const descriptions={
  "3739bf1fff9580f79317f637ad835f10": "Byte Size Coder logo.",
  "3739bf1fff95802cb0cbff1cb960c296": "EchoGrounds logo.",
  "43b9bf1fff9580828f05e4c4e862b442": "Create Journey with a 75% pass mark. Use Up and Down in Journey Order to arrange the ten selected words.",
  "43b9bf1fff9580b4b26ec06523695070": "The Draft badge on Count To Ten shows that learners cannot open this journey yet.",
  "43b9bf1fff9580de8c3bee60bb99d3dd": "Publish now is checked. The warning identifies a draft word to publish or remove before updating the journey.",
  "43b9bf1fff958092a7a3e5b0d71f536a": "Categories lists the word count for each category, with a search field and a create button above the list.",
  "43b9bf1fff9580baa01ec146d5aba6b3": "Create New Category asks for a category name and an optional description.",
  "43b9bf1fff95801080d7f6cf428f094e": "An expanded category shows its words and the Edit Category and Add Words buttons.",
  "43b9bf1fff9580b58685e7575af86a73": "Search for words, select the checkboxes beside them, then choose Add Words.",
  "43b9bf1fff9580329fedfdf634908eaa": "Community Actions appears above Recently Added Words. View All opens the complete list.",
  "43b9bf1fff9580cf8685d7cfcf1a7527": "Manage Resource Types lets you enter a type name and optional description, or edit an existing type.",
  "43b9bf1fff95808abbf8de02b16fa179": "Add Expanded Resource shows a song with a title, summary, primary language and primary text. Save as Draft and Publish are at the bottom.",
  "43b9bf1fff9580b88bc7d15780474114": "The English translation has fields for language, translated text and an optional translator name.",
  "43b9bf1fff95809c99b0de2f218b5b67": "Attachments provides a description field for each image and a transcript field for each recording.",
  "43b9bf1fff95807b9b70dc4b454b9a19": "The validation message names the attachments that still need a description or transcript before changes can be saved.",
  "43b9bf1fff9580c2b682c8ae9a346164": "The Expanded Resources list shows a song beneath the title and resource type filters.",
  "43b9bf1fff9580cab62bed5c6d4a69f8": "The song opens with the primary Ojibwe text above the English translation.",
  "43b9bf1fff95809bbb00fe154bb12348": "The Attachments section contains an audio player marked as a version of the written text and an image below it.",
  "43b9bf1fff95802393acc20892cb1dcb": "Audio Pronunciation offers Upload Audio or Record with Microphone and an optional speaker credit.",
  "43b9bf1fff958050a50ac58b071e4707": "Drag the waveform selection to trim a recording, then play the selection or attach the full clip or selected range.",
  "43b9bf1fff9580d399c8dfc863b63cac": "The Words sheet uses one row per word, with columns for spelling, language, translation and other word details.",
  "43b9bf1fff9580699ecac2e60b4ef780": "Import Results shows one successful row and 199 failed rows. The message column explains which words already exist.",
  "43b9bf1fff958017a0a7e8485c305fd9": "The dictionary search and Birds category filter narrow the results to aandeg, meaning crow.",
  "43b9bf1fff9580478a54d00b5926f9c1": "The entry for aandeg shows its pronunciation player, cultural note and related bird names.",
  "43b9bf1fff95802ea5cae5c76e32082e": "Word Details includes spelling, language and translation. Media and category choices are beside the form.",
  "43b9bf1fff95807fa915d479c0d2302a": "An uploaded image appears above the Image description field and the decorative image checkbox.",
  "43b9bf1fff95807fbca1fb1944f8f95b": "Enter the invited email address and choose Send sign-in link.",
  "43b9bf1fff9580fd90b8dd514f4e41b5": "Enter a preferred name and choose Save preferred name, or leave it blank for a general greeting."
}
async function screenshot(image,dir,blockId) {
  const id=key(blockId || '')
  if(withheld.has(id)) {
    console.warn('::warning::Replace personal screenshot with a clean new block '+id)
    return ''
  }
  if(!image.type || (image.type==='file' && !image.file?.url)) {
    console.warn('::warning::Skipped empty image block '+id)
    return ''
  }
  if(image.type!=='file') {
    console.warn('::warning::Skipped non-uploaded image. Upload directly to Notion for block '+id)
    return ''
  }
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
