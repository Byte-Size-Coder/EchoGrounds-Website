import {appendFile, cp, mkdir, readFile, writeFile, rm} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {quickId, catalog, blocks, render, esc} from './notion.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const url=g=>'/help/'+g.slug+'/'
const link=g=>'<a href="'+url(g)+'">'+esc(g.title)+'</a>'
const role=g=>g.audience==='Admin'?'Educators &amp; administrators':'Learners'
function filter(name,title,choices) {
  return '<label>'+title+'<select name="'+name+'"><option value="">All</option>'+
    choices.map(([value,label])=>'<option value="'+esc(value)+'">'+esc(label)+'</option>').join('')+'</select></label>'
}
function imageCount(rows){
  return rows.reduce((n,r)=>n+Number(r.type==='image')+imageCount(r.children||[]),0)
}

export async function build(entries,getBlocks,output,report=[]) {
  const guides=entries.filter(g=>g.id!==quickId)
  if (new Set(guides.map(g=>g.slug)).size!==guides.length ||
      guides.some(g=>!/^[a-z0-9-]+$/.test(g.slug) || g.slug==='media'))
    throw Error('Guide slugs must be unique URL segments')
  const help=output+'/help'
  await mkdir(help+'/media',{recursive:true})
  for(const file of ['about','features','pricing','values','funding','images','styles.css','script.js','index.html','CNAME','help/help.css','help/help.js'])
    await cp(root+file,output+'/'+file,{recursive:true})
  const template=await readFile(root+'help/index.html','utf8')
  const links=new Map(guides.map(g=>[g.id,url(g)]))
  async function content(rows,slug){
    const result=await render(rows,links,help+'/media')
    const included=result.html.split('<figure>').length-1
    const omitted=imageCount(rows)-included
    report.push(slug+' - images included '+included+', omitted '+omitted)
    if(omitted) console.warn('::warning::'+report.at(-1))
    return result
  }
  let answers=''
  if(entries.some(g=>g.id===quickId)){
    links.set(quickId,'/help/#quick-answers')
    const groups=[]
    for(const row of await getBlocks(quickId)){
      if(row.archived || row.in_trash) continue
      if(row.type==='heading_2'){
        const question=row.heading_2.rich_text.map(r=>r.plain_text).join('').trim()
        if(!question) throw Error('Empty quick question')
        groups.push({question,rows:[...(row.children||[])]})
      } else if(groups.length) groups.at(-1).rows.push(row)
      else if(row[row.type]?.rich_text?.length!==0) throw Error('Start Quick answers with Heading 2')
    }
    if(!groups.length) throw Error('No quick questions')
    answers='<h2 id="quick-answers">Quick answers</h2><div class="answers">'
    for(const [i,{question,rows}] of groups.entries()){
      const {html,headings}=await content(rows,'Answer '+(i+1))
      if(headings.length) throw Error('Use only Heading 2 for quick questions')
      answers+='<details><summary>'+esc(question)+'</summary>'+html+'</details>'
    }
    answers+='</div>'
    report.push('Quick answers: '+groups.length)
  }
  const categories=[...new Set(guides.map(g=>g.category))].sort()
  let library=guides.length ? '<div class="filters">'+
    filter('audience','Audience',[['Public','Learners'],['Admin','Educators and administrators']])+
    filter('category','Topic',categories.map(c=>[c,c]))+'</div>' : ''
  const cards=new Map()
  for(const guide of guides) {
    const {html,headings,related,text}=await content(await getBlocks(guide.id),guide.slug)
    cards.set(guide,`<a class="tile" href="${url(guide)}" data-category="${esc(guide.category)}" data-audience="${guide.audience}" data-text="${esc(text)}">
      <span class="eyebrow">${esc(guide.category)}</span><strong>${esc(guide.title)}</strong></a>`)
    const peers=guides.filter(g=>g.audience===guide.audience)
    const index=peers.indexOf(guide)
    const others=guides.filter(g=>g!==guide && (related.has(url(g)) || (g.category===guide.category && g.audience===guide.audience)))
    const toc=headings.map(h=>'<li><a href="#'+h.id+'">'+h.label+'</a></li>').join('')
    const sidebar=peers.filter(g=>g!==guide).map(link).join('')
    const body=`<div class="wrap">
      <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/help/">Help Centre</a> / ${esc(guide.category)}</nav>
      <div class="reading"><article>
      <p class="eyebrow">${role(guide)}</p><h1>${esc(guide.title)}</h1>
      Updated <time datetime="${esc(guide.updated)}">${esc(guide.updated)}</time>
      ${toc?'<nav aria-label="On this page"><strong>On this page</strong><ul>'+toc+'</ul></nav>':''}
      ${html}
      ${others.length?'<h2>Related guides</h2><ul>'+others.map(g=>'<li>'+link(g)+'</li>').join('')+'</ul>':''}
      <nav class="pager" aria-label="More guides">
      ${index?'<div>Previous '+link(peers[index-1])+'</div>':''}
      ${peers[index+1]?'<div>Next '+link(peers[index+1])+'</div>':''}</nav></article>
      <aside>${template.match(/<form[\s\S]*?<\/form>/)[0].replace(/placeholder="[^"]*"/,'placeholder="Search guides"')}
      ${sidebar?'<nav aria-label="Other articles"><h2>'+role(guide)+'</h2>'+sidebar+'</nav>':''}</aside>
      </div></div>`
    const page=template.replace(/<main([^>]*)>[\s\S]*?<\/main>/,(_,attrs)=>'<main'+attrs+'>'+body+'</main>')
      .replace('<title>Help Centre',()=>'<title>'+esc(guide.title)+' | Help Centre')
      .replace('https://www.echogrounds.ca/help/"',()=> 'https://www.echogrounds.ca'+url(guide)+'"')
      .replace(/<meta name="description".*?>/,()=>'<meta name="description" content="'+esc(text.slice(0,155))+'">')
    await mkdir(help+'/'+guide.slug,{recursive:true})
    await writeFile(help+'/'+guide.slug+'/index.html',page)
  }
  for(const audience of ['Public','Admin']){
    const group=guides.filter(g=>g.audience===audience)
    if(group.length) library+='<section><h2>'+role(group[0])+'</h2><div class="grid">'+group.map(g=>cards.get(g)).join('')+'</div></section>'
  }
  await writeFile(help+'/index.html',template.replace(/<h2 id="quick-answers"[\s\S]*?<!-- end library -->/,original=>answers || (report.some(line=>line.startsWith('Quick answers omitted: inaccessible'))?original:'')).replace('<!-- library -->',()=>library))
  await writeFile(help+'/guides.json',JSON.stringify(guides.map(({slug,title,audience})=>({slug,title,audience}))))
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const target=root+'_site'
  const report=[]
  const guides=process.argv.includes('--empty')?[]:await catalog(report)
  await rm(target,{recursive:true,force:true})
  await build(guides,blocks,target,report)
  report.unshift('Published guides: '+guides.filter(g=>g.id!==quickId).length)
  console.log(report.join('\n'))
  if(process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,'## Help Centre sync\n\n- '+report.join('\n- ')+'\n')
}
