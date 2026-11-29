
import test from 'node:test'
import assert from 'node:assert/strict'
import {pageCountFromHeight,measurePageLayout} from '../src/utils/minutaPages.mjs'
test('vertical page count includes partially filled last page without spurious extra sheet',()=>{
 assert.equal(pageCountFromHeight(1122.5,1122.5,24),1)
 assert.equal(pageCountFromHeight(1122.5*2+24,1122.5,24),2)
 assert.equal(pageCountFromHeight(1122.5+24+60,1122.5,24),2)
 assert.equal(pageCountFromHeight(0,0,24),1)
})
test('layout uses physical first frame instead of document height and maps notes to correct sheet at zoom',()=>{
 const editor={getBoundingClientRect:()=>({left:100,top:10,width:600,height:1800}),scrollWidth:800,clientWidth:800}
 const frame={getBoundingClientRect:()=>({width:600,height:840})}
 const layout=measurePageLayout(editor,frame,75,true)
 assert.equal(layout.count,3);assert.equal(layout.step,858)
 assert.equal(layout.pageIndex({top:10+858+60,left:120}),1)
 assert.equal(layout.pageIndex({top:10+858*2+30,left:120}),2)
})
