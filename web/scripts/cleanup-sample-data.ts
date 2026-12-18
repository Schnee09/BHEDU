import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import {
  buildSampleDataCleanupPlan,
  executeSampleDataCleanup,
} from '../lib/maintenance/sampleDataCleanup';

function loadEnvLocal(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1]!;
    let value = m[2]!.trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const confirmed = args.includes('--confirm');
  const keepTeachers = args.includes('--keep-teachers');
  const excludeArg = args.find((a) => a.startsWith('--exclude-emails='));
  const excludeEmails = excludeArg
    ? excludeArg
        .slice('--exclude-emails='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  loadEnvLocal(path.resolve(process.cwd(), '.env.local'));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      'Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong .env.local'
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  const options = { keepTeachers, excludeEmails };
  if (!confirmed) {
    const plan = await buildSampleDataCleanupPlan(supabase, options);
    console.log('=== DRY-RUN CLEANUP PLAN (NO DATA DELETED) ===');
    console.log('Protected / preserved accounts:', plan.preservedProfiles.length);
    console.table(
      plan.preservedProfiles.map((p) => ({ role: p.role, name: p.full_name, email: p.email }))
    );
    console.log('Target sample records to remove if --confirm is passed:', plan.counts);
    console.log('Classes to remove:', plan.classes.map((c) => c.name).join(', ') || '(none)');
    console.log('\nĐể thực thi xóa dữ liệu mẫu, chạy lại với cờ --confirm.');
    return;
  }

  const result = await executeSampleDataCleanup(supabase, options);
  console.log('=== SAMPLE DATA CLEANUP COMPLETED ===');
  console.log({
    deletedProfiles: result.deletedProfiles,
    deletedAuthUsers: result.deletedAuthUsers,
    deletedClasses: result.deletedClasses,
    preservedAccounts: result.plan.preservedProfiles.length,
  });
}

main().catch((err) => {
  console.error('[cleanup-sample-data]', err);
  process.exit(1);
});
