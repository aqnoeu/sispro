import test from 'node:test'
import assert from 'node:assert/strict'
import {titleName,acronymOf,cabinetName,sortCabinets,filterCabinets} from '../src/utils/ceoOrganization.mjs'
test('institution acronym and cabinet capitalization',()=>{assert.equal(acronymOf({acronym:'PGE'}),'PGE');assert.equal(acronymOf({name:'Procuradoria do Estado'}),'PGE');assert.equal(titleName('  JOÃO pedro DA silva '),'João Pedro Da Silva');assert.equal(cabinetName('joão silva','Procurador',{}),'Dr. João Silva');assert.equal(cabinetName('','Procurador-Geral',{acronym:'PGE'}),'Gabinete PGE')})
test('leadership first, sector filter and all',()=>{const a={name:'Dr. A',sector_id:'s'},b={name:'Gabinete PGE',sector_id:null};assert.deepEqual(sortCabinets([a,b],{acronym:'PGE'}),[b,a]);assert.deepEqual(filterCabinets([b,a],'s'),[a]);assert.deepEqual(filterCabinets([b,a],'all'),[b,a])})
