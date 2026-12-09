import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const code = readFileSync(new URL('../public/original.js', import.meta.url), 'utf8');
function landing() {
  const nodes = {};
  function node(id) { return nodes[id] ||= {value:({prevBizName:'Sample Co',prevZips:'80010',prevHours:'9–5'})[id]||'',style:{},classList:{add(){},remove(){}},addEventListener(event,fn){this[event]=fn},appendChild(){},set innerHTML(value){},get innerHTML(){return ''}}; }
  let destination;
  const context = {window:{location:{origin:'https://app.example.test',assign(url){destination=url}}},document:{documentElement:{outerHTML:'<html></html>'},getElementById:node,createElement(){return {style:{}}},addEventListener(){}},navigator:{},setTimeout(){},clearTimeout(){},fetch:async()=>({ok:true,json:async()=>({accountReady:false,checkoutReady:false,emailReady:false})})};
  vm.runInNewContext(code,context);
  return { node, destination:()=>destination };
}
for(const [id,key] of [['buyFoundingBtn','founding'],['buyTier1Btn','starter'],['buyTier2Btn','growth'],['buyTier3Btn','enterprise']]) {
  test(`${key} button carries plan to authenticated automated setup`,()=>{const app=landing();app.node(id).click();assert.equal(app.destination(),`https://app.example.test/dashboard.html?plan=${key}`)});
}
