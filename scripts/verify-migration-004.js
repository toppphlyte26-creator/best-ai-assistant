import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(new URL('../supabase/004_paypal_event_audit.sql', import.meta.url), 'utf8');
const literal = value => `'${value.replaceAll("'", "''")}'`;
const auditTables = ['paypal_webhook_events', 'paypal_webhook_audit'];
const signature = 'public.record_paypal_event(text,text,text,text,text,text)';

// Use the same catalog projection for expected objects and pre/post customer state.
// Explicit schema/column/constraint/index definitions are separate from row equality.
const catalog = `
CREATE FUNCTION pg_temp.mig004_definition(target regclass) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
 SELECT jsonb_build_object(
  'kind', c.relkind, 'persistence', c.relpersistence,
  'rls', c.relrowsecurity, 'force_rls', c.relforcerowsecurity,
  'columns', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
    'not_null', a.attnotnull, 'identity', a.attidentity, 'generated', a.attgenerated,
    'collation', a.attcollation::regcollation::text,
    'default', pg_get_expr(d.adbin, d.adrelid)
   ) ORDER BY a.attnum), '[]'::jsonb)
   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
   WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
  'constraints', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', conname, 'definition', pg_get_constraintdef(oid),
    'validated', convalidated, 'deferrable', condeferrable, 'deferred', condeferred
   ) ORDER BY conname), '[]'::jsonb) FROM pg_constraint WHERE conrelid=c.oid),
  'indexes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', i.relname, 'definition', pg_get_indexdef(x.indexrelid),
    'valid', x.indisvalid, 'ready', x.indisready, 'replica_identity', x.indisreplident
   ) ORDER BY i.relname), '[]'::jsonb)
   FROM pg_index x JOIN pg_class i ON i.oid=x.indexrelid WHERE x.indrelid=c.oid),
  'policies', (SELECT coalesce(jsonb_agg(jsonb_build_object(
    'name', polname, 'command', polcmd, 'permissive', polpermissive,
    'roles', (SELECT array_agg(r ORDER BY r) FROM unnest(polroles) r),
    'using', pg_get_expr(polqual, polrelid), 'check', pg_get_expr(polwithcheck, polrelid)
   ) ORDER BY polname), '[]'::jsonb) FROM pg_policy WHERE polrelid=c.oid)
 ) FROM pg_class c WHERE c.oid=target
$$;
`;

const functionDefinition = `SELECT jsonb_build_object(
 'body', p.prosrc, 'language', l.lanname, 'security_definer', p.prosecdef,
 'config', p.proconfig, 'result', pg_get_function_result(p.oid),
 'arguments', pg_get_function_arguments(p.oid), 'kind', p.prokind,
 'volatility', p.provolatile, 'strict', p.proisstrict, 'parallel', p.proparallel,
 'leakproof', p.proleakproof
) AS definition FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang
WHERE p.oid=to_regprocedure('${signature}')`;

export async function verificationSql({ apply = false } = {}) {
  // Build the exact expected catalog and function body from the checked-in migration,
  // in an isolated PostgreSQL-compatible engine, never from the target database.
  const reference = new PGlite();
  let expectedTables, expectedFunction;
  try {
    await reference.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;');
    await reference.exec(migration);
    await reference.exec(catalog);
    expectedTables = await Promise.all(auditTables.map(async name => {
      const { rows } = await reference.query(`SELECT pg_temp.mig004_definition('public.${name}') AS definition`);
      return [name, rows[0].definition];
    }));
    expectedFunction = (await reference.query(functionDefinition)).rows[0].definition;
  } finally {
    await reference.close();
  }

  // Migration 004 has its own transaction. Strip only that known outer wrapper,
  // so snapshots, migration and assertions share one transaction and one session.
  const match = migration.match(/^([\s\S]*?)\bbegin;([\s\S]*)\bcommit;\s*$/i);
  if (!match || !match[1].split('\n').every(line => !line.trim() || line.trim().startsWith('--')) ||
      /^\s*(?:begin|commit|rollback)\s*;/im.test(match[2])) {
    throw new Error('Migration 004 transaction wrapper changed; review the verifier before running.');
  }

  const before = `BEGIN;
SET LOCAL search_path = pg_catalog, public;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL row_security = off;
${catalog}
CREATE TEMP TABLE mig004_baseline (
 table_name text PRIMARY KEY, relation_oid oid, definition jsonb, owner_oid oid, acl aclitem[]
) ON COMMIT DROP;
CREATE TEMP TABLE mig004_rows (table_name text, row_data jsonb) ON COMMIT DROP;
DO $$
DECLARE name text; relation regclass;
BEGIN
 IF to_regclass('public.businesses') IS NULL THEN
  RAISE EXCEPTION 'Missing public.businesses: this is not the expected application database';
 END IF;
 -- businesses holds this project's subscription state; protect a legacy subscriptions table too.
 FOREACH name IN ARRAY ARRAY['businesses','subscriptions'] LOOP
  relation := to_regclass(format('public.%I', name));
  IF relation IS NOT NULL THEN
   -- Blocks INSERT/UPDATE/DELETE and schema changes through the end of this transaction.
   EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE', name);
   INSERT INTO pg_temp.mig004_baseline
    SELECT name, c.oid, pg_temp.mig004_definition(c.oid), c.relowner, c.relacl
    FROM pg_class c WHERE c.oid=relation;
   EXECUTE format('INSERT INTO pg_temp.mig004_rows SELECT %L, to_jsonb(t) FROM public.%I t', name, name);
  END IF;
 END LOOP;
END $$;
`;

  const after = `
DO $$
DECLARE baseline record; changed boolean; name text; role_name text; privilege_name text;
BEGIN
 FOR baseline IN SELECT * FROM pg_temp.mig004_baseline LOOP
  IF to_regclass(format('public.%I', baseline.table_name)) IS DISTINCT FROM baseline.relation_oid OR
     pg_temp.mig004_definition(baseline.relation_oid) IS DISTINCT FROM baseline.definition OR
     NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=baseline.relation_oid
       AND relowner=baseline.owner_oid AND relacl IS NOT DISTINCT FROM baseline.acl) THEN
   RAISE EXCEPTION 'Migration 004 changed schema/keys/constraints for public.%', baseline.table_name;
  END IF;
  EXECUTE format('SELECT EXISTS (
   (SELECT to_jsonb(t) FROM public.%I t EXCEPT ALL
    SELECT row_data FROM pg_temp.mig004_rows WHERE table_name=%L)
   UNION ALL
   (SELECT row_data FROM pg_temp.mig004_rows WHERE table_name=%L EXCEPT ALL
    SELECT to_jsonb(t) FROM public.%I t)
  )', baseline.table_name, baseline.table_name, baseline.table_name, baseline.table_name) INTO changed;
  IF changed THEN RAISE EXCEPTION 'Migration 004 changed rows/multiplicities for public.%', baseline.table_name; END IF;
 END LOOP;
 IF NOT EXISTS (SELECT 1 FROM pg_temp.mig004_baseline WHERE table_name='subscriptions')
    AND to_regclass('public.subscriptions') IS NOT NULL THEN
  RAISE EXCEPTION 'Migration 004 unexpectedly created public.subscriptions';
 END IF;
 ${expectedTables.map(([name, definition]) => `IF pg_temp.mig004_definition(to_regclass('public.${name}')) IS DISTINCT FROM ${literal(JSON.stringify(definition))}::jsonb THEN
  RAISE EXCEPTION 'Unexpected Migration 004 definition: public.${name}';
 END IF;`).join('\n ')}
 IF (${functionDefinition}) IS DISTINCT FROM ${literal(JSON.stringify(expectedFunction))}::jsonb THEN
  RAISE EXCEPTION 'Unexpected Migration 004 function definition';
 END IF;
 IF (SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid=to_regprocedure('${signature}')) IS DISTINCT FROM current_user THEN
  RAISE EXCEPTION 'Unexpected Migration 004 function owner';
 END IF;
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  FOREACH name IN ARRAY ARRAY['paypal_webhook_events','paypal_webhook_audit'] LOOP
   FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege(role_name, 'public.' || name, privilege_name)
       IS DISTINCT FROM (role_name='service_role' AND privilege_name='SELECT') THEN
     RAISE EXCEPTION 'Unexpected Migration 004 table privilege: % % %', role_name, name, privilege_name;
    END IF;
   END LOOP;
   FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','REFERENCES'] LOOP
    IF has_any_column_privilege(role_name, 'public.' || name, privilege_name)
       IS DISTINCT FROM (role_name='service_role' AND privilege_name='SELECT') THEN
     RAISE EXCEPTION 'Unexpected Migration 004 column privilege: % % %', role_name, name, privilege_name;
    END IF;
   END LOOP;
  END LOOP;
  IF has_function_privilege(role_name, '${signature}', 'EXECUTE') IS DISTINCT FROM (role_name='service_role') THEN
   RAISE EXCEPTION 'Unexpected Migration 004 function privilege: %', role_name;
  END IF;
 END LOOP;
END $$;
-- Remove session helpers too, including when --apply commits.
DROP FUNCTION pg_temp.mig004_definition(regclass);
${apply ? 'COMMIT' : 'ROLLBACK'};
`;
  return { before, migration: match[2], after };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: node scripts/verify-migration-004.js [--apply]\nUses local libpq PG* configuration and psql. Default: verify then ROLLBACK.\n--apply commits Migration 004 only if all checks pass. See SETUP.md.');
    return;
  }
  if (args.some(arg => arg !== '--apply')) throw new Error('Only --apply or --help is supported.');
  const apply = args.includes('--apply');
  const sql = await verificationSql({ apply });
  const result = spawnSync('psql', ['-X', '--no-password', '--set', 'ON_ERROR_STOP=1', '--file', '-'], {
    input: sql.before + sql.migration + sql.after,
    encoding: 'utf8',
    // SQL failures must not echo subscription snapshots, SQL or credentials.
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error('Migration 004 verification did not report success. Disconnect rolls back an open transaction; if the connection failed around COMMIT, inspect database state before retrying. Check local psql availability, connection/owner permissions, lock contention, prior migration state, and isolated-database tests. Database diagnostics are suppressed to avoid exposing data.');
  }
  console.log(`Migration 004 definitions, permissions, and existing subscription rows/schema verified; ${apply ? 'COMMITTED' : 'ROLLED BACK (dry run)'}. No provider-backed payment acceptance is implied.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
