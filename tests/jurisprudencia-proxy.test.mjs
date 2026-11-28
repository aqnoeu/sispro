import test from 'node:test'
import assert from 'node:assert/strict'
import {createHandler} from '../server/jurisprudencia.mjs'
const uid='12345678-1234-1234-1234-123456789abc'
const key='sb_publishable_fixture'
const token='Bearer '+ 'x'.repeat(30)
const params={core:'pje2g',query:'saúde',page:1}
const make=({active=true,search=async()=>({rows:[],total:0})}={})=>createHandler({key,search,fetcher:async(url,opts)=>{assert.equal(opts.headers.Authorization,token);assert.match(url,/^https:\/\/ntvxipvivhhjaebnnvcq\.supabase\.co\//);return Response.json(url.includes('/auth/')?{id:uid,is_anonymous:false}:[{user_id:uid,role:'user',active}])}})
async function call(handler,{method='POST',auth=token,body=params}={}){const res={setHeader(){},status(s){this.code=s;return this},json(p){this.payload=p;return this}};await handler({method,headers:{authorization:auth},body},res);return res}
test('proxy accepts fixed query only, requires session and active account',async()=>{let hits=0;const h=make({search:async q=>{hits++;assert.deepEqual(q,params);return {rows:[],total:0}}});assert.equal((await call(h,{auth:''})).code,401);assert.equal((await call(h,{method:'GET'})).code,405);assert.equal((await call(h,{body:{...params,url:'https://example.com'}})).code,400);assert.equal((await call(make({active:false}))).code,403);assert.equal(hits,0);assert.equal((await call(h)).code,200);assert.equal(hits,1)})
test('proxy distinguishes blocked upstream from empty results and limits repeated calls',async()=>{const h=make({search:async()=>{throw Error('Consulta TJES indisponível (HTTP 403).')}});const a=await call(h);assert.equal(a.code,502);assert.match(a.payload.error,/403/);for(let i=0;i<7;i++)assert.equal((await call(h)).code,502);assert.equal((await call(h)).code,429)})
