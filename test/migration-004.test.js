import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { verificationSql } from '../scripts/verify-migration-004.js';

const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8')
  // gen_random_uuid is built into PostgreSQL; PGlite does not need pgcrypto here.
  .replace('create extension if not exists pgcrypto;', '');
const id = '00000000-0000-4000-8000-000000000001';

async function fixture({ legacy = false } = {}) {
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';`);
    await db.exec(schema);
    await db.exec(`INSERT INTO auth.users VALUES ('${id}');
      INSERT INTO public.businesses(id,owner_id,name,origin,hours,zips,rules,notification_email,subscription_id)
      VALUES ('${id}','${id}','Test business','https://example.test','9-5','12345','Test rules','owner@example.test','I-EXISTING');`);
    if (legacy) await db.exec(`CREATE TABLE public.subscriptions (provider_id text, details jsonb);
      INSERT INTO public.subscriptions VALUES ('I-DUPLICATE','{"active":true}'),('I-DUPLICATE','{"active":true}'),('I-OTHER',NULL);`);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

test('Migration 004 verified workflow', async t => {
  const dryRun = await verificationSql();
  const apply = await verificationSql({ apply: true });

  await t.test('default dry run leaves the real application schema and rows unchanged', async () => {
    const db = await fixture();
    try {
      await db.exec(dryRun.before + dryRun.migration + dryRun.after);
      const { rows } = await db.query(`SELECT to_regclass('public.paypal_webhook_events') AS audit,
        subscription_id FROM public.businesses`);
      assert.equal(rows[0].audit, null);
      assert.equal(rows[0].subscription_id, 'I-EXISTING');
    } finally { await db.close(); }
  });

  await t.test('explicit apply commits verified definitions, preserving duplicate legacy rows', async () => {
    const db = await fixture({ legacy: true });
    try {
      await db.exec(apply.before + apply.migration + apply.after);
      assert.equal((await db.query('SELECT * FROM public.subscriptions')).rows.length, 3);
      await db.exec(`SET ROLE service_role;
        SELECT public.record_paypal_event('sandbox','WH-TEST','EV-TEST','TEST.EVENT',repeat('a',64),'received');
        SELECT public.record_paypal_event('sandbox','WH-TEST','EV-TEST','TEST.EVENT',repeat('a',64),'received');`);
      assert.equal((await db.query('SELECT deliveries FROM public.paypal_webhook_events')).rows[0].deliveries, 2);
      assert.equal((await db.query('SELECT * FROM public.paypal_webhook_audit')).rows.length, 2);
      await assert.rejects(db.exec('DELETE FROM public.paypal_webhook_audit'), /permission denied/);
      await db.exec('RESET ROLE; SET ROLE anon;');
      await assert.rejects(db.exec("SELECT public.record_paypal_event('sandbox','WH-TEST','EV-TEST','TEST.EVENT',repeat('a',64),'received')"), /permission denied/);
    } finally { await db.close(); }
  });

  const mutations = [
    ['subscription value update', "UPDATE public.businesses SET subscription_id='I-CHANGED'", /changed rows\/multiplicities/],
    ['one duplicate removed', 'DELETE FROM public.subscriptions WHERE ctid IN (SELECT ctid FROM public.subscriptions WHERE provider_id=\'I-DUPLICATE\' LIMIT 1)', /changed rows\/multiplicities/],
    ['duplicate added', "INSERT INTO public.subscriptions VALUES ('I-DUPLICATE','{\"active\":true}')", /changed rows\/multiplicities/],
    ['column default changed', "ALTER TABLE public.businesses ALTER COLUMN active SET DEFAULT true", /changed schema\/keys\/constraints/],
    ['primary key removed', 'ALTER TABLE public.businesses DROP CONSTRAINT businesses_pkey CASCADE', /changed schema\/keys\/constraints/],
    ['check constraint removed', 'ALTER TABLE public.businesses DROP CONSTRAINT businesses_name_check', /changed schema\/keys\/constraints/],
    ['column added', 'ALTER TABLE public.businesses ADD COLUMN unexpected text', /changed schema\/keys\/constraints/],
    ['legacy table dropped', 'DROP TABLE public.subscriptions', /changed schema\/keys\/constraints/],
    ['audit RLS disabled', 'ALTER TABLE public.paypal_webhook_audit DISABLE ROW LEVEL SECURITY', /Unexpected Migration 004 definition/],
    ['audit column type changed', 'ALTER TABLE public.paypal_webhook_events ALTER COLUMN deliveries TYPE bigint', /Unexpected Migration 004 definition/],
    ['audit check constraint removed', 'ALTER TABLE public.paypal_webhook_events DROP CONSTRAINT paypal_webhook_events_payment_mode_check', /Unexpected Migration 004 definition/],
    ['function body replaced', `CREATE OR REPLACE FUNCTION public.record_paypal_event(p_mode text,p_webhook text,p_event text,p_type text,p_hash text,p_phase text)
      RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS 'BEGIN RETURN true; END'`, /Unexpected Migration 004 function definition/],
    ['unsafe function search path', "ALTER FUNCTION public.record_paypal_event(text,text,text,text,text,text) SET search_path=public", /Unexpected Migration 004 function definition/],
    ['browser function execution granted', 'GRANT EXECUTE ON FUNCTION public.record_paypal_event(text,text,text,text,text,text) TO anon', /Unexpected Migration 004 function privilege/],
    ['application update granted', 'GRANT UPDATE ON public.paypal_webhook_events TO service_role', /Unexpected Migration 004 table privilege/],
    ['column-only grant', 'GRANT UPDATE(deliveries) ON public.paypal_webhook_events TO authenticated', /Unexpected Migration 004 column privilege/],
  ];
  for (const [name, mutation, error] of mutations) {
    await t.test(`rejects ${name} and rolls the transaction back`, async () => {
      const db = await fixture({ legacy: true });
      try {
        await db.exec(apply.before + apply.migration);
        await db.exec(mutation);
        await assert.rejects(db.exec(apply.after), error);
        await db.exec('ROLLBACK');
        assert.equal((await db.query('SELECT subscription_id FROM public.businesses')).rows[0].subscription_id, 'I-EXISTING');
        assert.equal((await db.query('SELECT * FROM public.subscriptions')).rows.length, 3);
        assert.equal((await db.query("SELECT to_regclass('public.paypal_webhook_audit') AS audit")).rows[0].audit, null);
      } finally { await db.close(); }
    });
  }

  await t.test('refuses a missing application table instead of taking a misleading empty snapshot', async () => {
    const db = new PGlite();
    try {
      await assert.rejects(db.exec(dryRun.before), /Missing public.businesses/);
    } finally { await db.close(); }
  });

  await t.test('refuses an already-applied migration without overwriting its audit history', async () => {
    const db = await fixture();
    try {
      await db.exec(apply.before + apply.migration + apply.after);
      await assert.rejects(db.exec(dryRun.before + dryRun.migration), /already exists/);
      await db.exec('ROLLBACK');
      assert.notEqual((await db.query("SELECT to_regclass('public.paypal_webhook_audit') AS audit")).rows[0].audit, null);
    } finally { await db.close(); }
  });
});

test('CLI uses a single fail-fast psql session and does not expose diagnostics', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'migration-004-cli-'));
  const capture = join(directory, 'captured.json');
  const cli = fileURLToPath(new URL('../scripts/verify-migration-004.js', import.meta.url));
  try {
    writeFileSync(join(directory, 'psql'), `#!${process.execPath}
const fs = require('node:fs');
let sql = '';
process.stdin.on('data', chunk => sql += chunk);
process.stdin.on('end', () => {
 fs.writeFileSync(process.env.MIG004_CAPTURE, JSON.stringify({ args: process.argv.slice(2), sql }));
 console.log('SYNTHETIC_PRIVATE_DIAGNOSTIC');
 console.error('SYNTHETIC_PRIVATE_DIAGNOSTIC');
 process.exitCode = Number(process.env.MIG004_EXIT);
});
`, { mode: 0o700 });
    for (const [args, status, suffix] of [[[], 0, 'ROLLBACK;'], [['--apply'], 0, 'COMMIT;'], [['--apply'], 2, 'COMMIT;']]) {
      await t.test(`${args.join(' ') || 'default'} with psql exit ${status}`, () => {
        const result = spawnSync(process.execPath, [cli, ...args], {
          env: { ...process.env, PATH: directory, MIG004_CAPTURE: capture, MIG004_EXIT: String(status) },
          encoding: 'utf8',
        });
        assert.equal(result.status, status === 0 ? 0 : 1);
        assert.doesNotMatch(result.stdout + result.stderr, /SYNTHETIC_PRIVATE_DIAGNOSTIC/);
        const sent = JSON.parse(readFileSync(capture, 'utf8'));
        assert.deepEqual(sent.args, ['-X', '--no-password', '--set', 'ON_ERROR_STOP=1', '--file', '-']);
        assert.ok(sent.sql.trim().endsWith(suffix));
        assert.match(sent.sql, /^BEGIN;/);
        if (status !== 0) assert.match(result.stderr, /inspect database state before retrying/);
      });
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
