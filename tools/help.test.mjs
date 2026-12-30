import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from './build.mjs'
import {quickId, select, render, catalog, blocks} from './notion.mjs'

const first='3379bf1fff95800b9835e4ae5b3b6e50'
const second='3379bf1fff95804d924efc7330103f2a'
function page(id=first, audience='Public', status='Published') {
  return {id,last_edited_time:'2026-12-17',properties:{
    Title:{title:[{plain_text:audience==='Public'?'Sign in':'Manage people'}]},
    Audience:{select:{name:audience}},'Documentation Status':{select:{name:status}},
    Category:{select:{name:'Access'}}
  }}
}
const row=(text,type='paragraph',href=null)=>({type,[type]:{rich_text:[{plain_text:text,href}]}})
const image={type:'image',image:{type:'file',caption:[{plain_text:'Sign-in example'}],
  file:{url:'https://example.s3.amazonaws.com/demo.png?secret=temporary'}}}
const samples=[row('Open your email','heading_2'),row('Request a link\n📷 Screenshot to add — editor note'),
  row('See also','paragraph','https://app.notion.com/p/'+second),row('<script>alert(1)</script>','paragraph','javascript:alert(1)'),
  row('Hidden target','paragraph','https://www.notion.so/'+ 'a'.repeat(32)),image]
test('only explicitly published guides for intended audiences',()=>{
  for(const audience of ['Public','Admin','Internal','Unknown']) {
    for(const status of ['Published','In Review','Draft','Needs Update','']) {
      assert.equal(Boolean(select(page(first,audience,status))),['Public','Admin'].includes(audience)&&status==='Published')
    }
  }
  assert.equal(select({...page(),in_trash:true}),null)
  assert.equal(select({...page(),archived:true}),null)
})
test('unsupported media fails before downloading',async()=>{
  const omitted=await render([row('Keep this text'),{type:'image',image:{}},
    {type:'image',image:{type:'external',external:{url:'https://example.org/private'}}},{...image,image:{...image.image,caption:[]}},
    {...image,id:'43b9bf1f-ff95-8059-b143-d231164712e3'}],new Map(),'')
  assert.equal(omitted.html,'<p>Keep this text</p>')
  await assert.rejects(render([{...image,image:{...image.image,file:{url:'https://example.org/abc'}}}],new Map(),''),/host/)
})
test('paginated API, local image, links and clean static output',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'echo-help-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const previous=process.env.NOTION_TOKEN
  process.env.NOTION_TOKEN='test-value'
  t.after(()=>{if(previous) process.env.NOTION_TOKEN=previous; else delete process.env.NOTION_TOKEN})
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if(String(url).startsWith('https://example.s3.')){
      assert.equal(init.headers,undefined)
      return new Response('sample',{headers:{'content-type':'image/png'}})
    }
    assert.equal(init.headers.Authorization,'Bearer test-value')
    if(url.includes('/blocks/')){
      assert.ok(url.includes(first)||url.includes(second))
      return Response.json({results:url.includes(first)?samples:[row('Manage a membership')]})
    }
    if(!url.endsWith('/query')) return Response.json({properties:
      Object.fromEntries(['Audience','Documentation Status','Category'].map(name=>[name,{type:'select'}]))})
    const body=JSON.parse(init.body)
    assert.equal(body.filter.and[0].select.equals,'Published')
    return Response.json(body.start_cursor ? {results:[page(second,'Admin')]} :
      {results:[page(),page('a'.repeat(32),'Internal'),page('b'.repeat(32),'Admin','Draft')],has_more:true,next_cursor:'next'})
  })
  await build(await catalog(),blocks,dir)
  const read=file=>readFile(join(dir,'help',file),'utf8')
  const article=await read('signing-in/index.html')
  assert.match(article,/href="\/help\/users\/"/)
  assert.match(article,/alt="Sign-in example"/)
  assert.match(article,/Request a link/)
  assert.match(article,/&lt;script&gt;/)
  assert.equal((await readdir(join(dir,'help','media'))).length,1)
  const index=await read('index.html')
  const manifest=await read('guides.json')
  assert.equal(JSON.parse(manifest).length,2)
  assert.doesNotMatch(index+article+manifest,/javascript:|temporary|Screenshot to add|editor note|notion\.so|test-value|<script>alert/)
  assert.match(index,/Manage a membership/)
})

test('quick answers stay searchable on the homepage only',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'quick-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const report=[]
  await build([select(page(quickId))],async()=>[row('How & why?','heading_2'),row('Try <this>'),
    row('Next?','heading_2'),row('Second answer')],dir,report)
  const index=await readFile(join(dir,'help/index.html'),'utf8')
  assert.match(index,/<summary>How &amp; why\?<\/summary><p>Try &lt;this&gt;/)
  assert.equal(index.split('<summary>').length-1,2)
  assert.equal(await readFile(join(dir,'help/guides.json'),'utf8'),'[]')
  assert.ok(report.includes('Quick answers: 2'))
  await build([],async()=>[],dir)
  assert.doesNotMatch(await readFile(join(dir,'help/index.html'),'utf8'),/<summary>/)
})
test('private screenshot is skipped even when captioned',async()=>{
  const result=await render([row('Keep'),{...image,id:'43b9bf1fff9580cfb1d2c92e1cd25233'}],new Map(),'')
  assert.equal(result.html,'<p>Keep</p>')
})
