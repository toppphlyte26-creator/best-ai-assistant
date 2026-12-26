import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import { emailConfigured, sendYahooNotification, yahooFailureMessage } from '../lib/email.js';
const originalEnv = { ...process.env };
let options, mail, closed, outcome;
const message = { to: 'owner@example.test', subject: 'New inquiry', text: '<untrusted> plain text', leadId: '33333333-3333-4333-8333-333333333333' };
beforeEach(() => {
  Object.assign(process.env, { EMAIL_PROVIDER: 'yahoo', YAHOO_SMTP_USER: 'sender@yahoo.test', YAHOO_SMTP_APP_PASSWORD: 'test-smtp-placeholder', EMAIL_FROM: 'unverified@example.test' });
  closed = false; outcome = { accepted: ['owner@example.test'], rejected: [] };
  mock.method(nodemailer, 'createTransport', config => {
    options = config;
    return { sendMail: async data => { mail = data; if (outcome instanceof Error) throw outcome; return outcome; }, close: () => { closed = true; } };
  });
});
afterEach(() => {
  mock.restoreAll();
  for (const k of Object.keys(process.env)) if (!(k in originalEnv)) delete process.env[k];
  Object.assign(process.env, originalEnv);
});
test('Yahoo uses TLS, bounded timeouts, no logging and authenticated mailbox as sender', async () => {
  await sendYahooNotification(message);
  assert.equal(options.host, 'smtp.mail.yahoo.com'); assert.equal(options.port, 465); assert.equal(options.secure, true);
  assert.deepEqual(options.auth, { user: 'sender@yahoo.test', pass: 'test-smtp-placeholder' });
  assert.equal(options.debug, false); assert.equal(options.logger, false);
  assert.equal(options.disableFileAccess, true); assert.equal(options.disableUrlAccess, true);
  assert.ok(options.socketTimeout <= 20000); assert.equal(options.tls?.rejectUnauthorized, undefined);
  assert.deepEqual(mail.from, { name: 'BEST AI HELPER', address: 'sender@yahoo.test' });
  assert.deepEqual(mail.to, [{ address: message.to }]); assert.equal(mail.text, message.text); assert.equal(mail.html, undefined);
  assert.equal(mail.messageId, '<lead-'+message.leadId+'@yahoo.test>');
  assert.ok(mail.signal instanceof AbortSignal); assert.equal(closed, true);
});
test('rejected or unaccepted recipients do not claim success and close the transport', async () => {
  for (const result of [{ accepted: [], rejected: [message.to] }, { accepted: ['other@example.test'], rejected: [] }]) {
    outcome = result; closed = false;
    await assert.rejects(sendYahooNotification(message), /not accepted/); assert.equal(closed, true);
  }
});
test('SMTP errors close the connection without retries', async () => {
  outcome = new Error('test-auth-error');
  await assert.rejects(sendYahooNotification(message)); assert.equal(closed, true);
  assert.equal(nodemailer.createTransport.mock.callCount(), 1);
});
test('missing password fails before opening a connection', async () => {
  delete process.env.YAHOO_SMTP_APP_PASSWORD;
  assert.equal(emailConfigured(), false); await assert.rejects(sendYahooNotification(message));
  assert.equal(nodemailer.createTransport.mock.callCount(), 0);
});

test('unknown or absent SMTP codes retain generic guidance without provider details', () => {
  for(const error of [null, undefined, {}, {code:'toString',message:'PRIVATE'}, {code:'__proto__',response:'PRIVATE'}, {code:42}]) {
    const message=yahooFailureMessage(error);
    assert.match(message,/Yahoo did not confirm acceptance/);
    assert.match(message,/check your inbox before retrying/);
    assert.ok(!message.includes('PRIVATE'));
  }
});
