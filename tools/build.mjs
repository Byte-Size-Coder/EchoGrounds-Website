import {cp, mkdir, readFile, writeFile, rm} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {catalog, blocks, render, esc} from './notion.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const url=g=>'/help/'+g.slug+'/'
const link=g=>'<a href="'+url(g)+'">'+esc(g.title)+'</a>'
const role=g=>g.audience==='Admin'?'Educators &amp; administrators':'Learners'
function filter(name,title,choices) {
  return '<label>'+title+'<select name="'+name+'"><option value="">All</option>'+
    choices.map(([value,label])=>'<option value="'+esc(value)+'">'+esc(label)+'</option>').join('')+'</select></label>'
}
export async function build(guides,getBlocks,output) {
  if (new Set(guides.map(g=>g.slug)).size!==guides.length ||
      guides.some(g=>!/^[a-z0-9-]+$/.test(g.slug) || g.slug==='media'))
    throw Error('Guide slugs must be unique URL segments')
  const help=output+'/help'
  await mkdir(help+'/media',{recursive:true})
  for(const file of ['about','features','pricing','values','funding','images','styles.css','script.js','index.html','CNAME','help/help.css','help/help.js'])
    await cp(root+file,output+'/'+file,{recursive:true})
  const template=await readFile(root+'help/index.html','utf8')
  const links=new Map(guides.map(g=>[g.id,url(g)]))
  const categories=[...new Set(guides.map(g=>g.category))].sort()
  let library=guides.length ? '<div class="filters">'+
    filter('audience','Audience',[['Public','Learners'],['Admin','Educators and administrators']])+
    filter('category','Topic',categories.map(c=>[c,c]))+'</div>' : ''
  const cards=new Map()
  for(const guide of guides) {
    const {html,headings,related,text}=await render(await getBlocks(guide.id),links,help+'/media')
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
  await writeFile(help+'/index.html',template.replace('<!-- library -->',()=>library))
  await writeFile(help+'/guides.json',JSON.stringify(guides.map(({slug,title,audience})=>({slug,title,audience}))))
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const target=root+'_site'
  const guides=process.argv.includes('--empty')?[]:await catalog()
  await rm(target,{recursive:true,force:true})
  await build(guides,blocks,target)
  console.log('Published guides built:',guides.length)
}
