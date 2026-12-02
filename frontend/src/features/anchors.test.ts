/// <reference types="node" />
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {expect,test} from 'vitest';
import {parse} from 'wellknown';
import {Spatial} from './spatial';
import type {Position} from '../types/map';

function winding(point:Position,ring:number[][]){let turns=0;for(let index=1;index<ring.length;index++){const prev=ring[index-1],next=ring[index];const left=(next[0]-prev[0])*(point[1]-prev[1])-(point[0]-prev[0])*(next[1]-prev[1]);if(prev[1]<=point[1]&&next[1]>point[1]&&left>0)turns++;if(prev[1]>point[1]&&next[1]<=point[1]&&left<0)turns--}return turns!==0}
function check(code:string,wkt:string){const index=new Spatial();index.add({code,wkt,dataId:1,type:3,level:7,effectTm:'2024-08-12',state:1,isChange:1,znoCode:'ZZ'},'3_7');index.finish();const view=index.query({kind:'view',bounds:index.items.get(1)!,labels:true,selected:1,known:[],zone:''});const shape=parse(wkt);if(shape?.type!=='Polygon'||view.kind!=='view')throw Error('expected polygon');const label=view.shapes[0].label!;expect(winding(label,shape.coordinates[0])).toBe(true);expect(shape.coordinates.slice(1).some(ring=>winding(label,ring))).toBe(false)}
test('concave interior label',()=>check('C','POLYGON((0 0,4 0,4 4,3 4,3 1,1 1,1 4,0 4,0 0))'));
test.skipIf(!existsSync('../data/polygon.db'))('actual HLM-GMB00 and STR-GMB01 labels pass independent winding check',()=>{const rows=JSON.parse(execFileSync('sqlite3',['-readonly','-json','../data/polygon.db',"SELECT code,wkt FROM polygon_all WHERE code IN ('HLM-GMB00','STR-GMB01')"],{encoding:'utf8'})) as {code:string;wkt:string}[];expect(rows.length).toBe(2);for(const row of rows)check(row.code,row.wkt)});