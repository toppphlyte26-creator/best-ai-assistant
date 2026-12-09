import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const summary=source.slice(source.indexOf('function setupSummary(state)'));
test('partial setup does not falsely describe configured accounts as unavailable',()=>{const c={};vm.createContext(c);vm.runInContext(summary,c);const message=c.setupSummary({accountReady:true,emailReady:false,checkoutReady:false,aiReady:false,mode:'sandbox'});assert.match(message,/Configuration present: Accounts/);assert.match(message,/Setup pending: Email, PayPal checkout/);assert.ok(!message.includes('accounts, AI, email and billing are unavailable'))});
