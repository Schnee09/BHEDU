import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { fetchAllPages } from '@/lib/supabase/paginate';
import {
  BACKUP_TABLES,
  computeSnapshotSha256,
  formatBackupFolderName,
  summarizeBackupSnapshot,
  type BackupSnapshotPayload,
} from '@/lib/maintenance/backupSnapshot';

function loadEnvLocal(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    if (!key) continue;
    let value = (m[2] ?? '').trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function parseOutDirArg(): string {
  const arg = process.argv.find((a) => a.startsWith('--out-dir='));
  if (arg) {
    return path.resolve(arg.slice('--out-dir='.length));
  }
  const base = process.platform === 'win32' ? 'C:\\bh-edu-backups' : '/tmp/bh-edu-backups';
  return path.join(base, formatBackupFolderName());
}

function assertOutsideRepo(outDir: string) {
  const repoRoot = path.resolve(process.cwd(), '..');
  const relative = path.relative(repoRoot, outDir);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    throw new Error(
      `Từ chối lưu bản sao lưu chứa dữ liệu học sinh/phụ huynh bên trong Git repository: ${outDir}`
    );
  }
}

function extractProjectRef(url: string): string {
  try {
    const host = new URL(url).hostname;
    return host.split('.')[0] ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

function isMissingTableError(message: string): boolean {
  return (
    /Could not find the table/i.test(message) ||
    /relation .* does not exist/i.test(message) ||
    /schema cache/i.test(message)
  );
}

function isMissingIdColumnError(message: string): boolean {
  return (
    /column .*\.id does not exist/i.test(message) || /column "?id"? does not exist/i.test(message)
  );
}

async function main() {
  loadEnvLocal(path.resolve(process.cwd(), '.env.local'));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY');
  }

  const outDir = parseOutDirArg();
  assertOutsideRepo(outDir);
  fs.mkdirSync(outDir, { recursive: true });

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const snapshot: BackupSnapshotPayload = {
    createdAt: new Date().toISOString(),
    projectRef: extractProjectRef(supabaseUrl),
    tables: {},
    skippedTables: {},
    errors: {},
  };

  for (const table of BACKUP_TABLES) {
    try {
      const rows = await fetchAllPages<Record<string, unknown>>((from, to) =>
        supabase.from(table).select('*').order('id', { ascending: true }).range(from, to)
      );
      snapshot.tables[table] = rows;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (isMissingTableError(message)) {
        snapshot.skippedTables[table] = message;
        continue;
      }
      if (isMissingIdColumnError(message)) {
        try {
          const rows = await fetchAllPages<Record<string, unknown>>((from, to) =>
            supabase.from(table).select('*').range(from, to)
          );
          snapshot.tables[table] = rows;
          continue;
        } catch (retryErr) {
          const retryMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          snapshot.errors[table] = retryMsg;
          continue;
        }
      }
      snapshot.errors[table] = message;
    }
  }

  const json = JSON.stringify(snapshot, null, 2);
  const sha256 = computeSnapshotSha256(json);

  const snapshotPath = path.join(outDir, 'snapshot.json');
  const checksumPath = path.join(outDir, 'snapshot.json.sha256');
  const manifestPath = path.join(outDir, 'manifest.json');

  fs.writeFileSync(snapshotPath, json, 'utf8');
  fs.writeFileSync(checksumPath, `${sha256}  snapshot.json\n`, 'utf8');

  // Re-read and verify integrity from disk
  const diskContent = fs.readFileSync(snapshotPath, 'utf8');
  const verifiedSha256 = computeSnapshotSha256(diskContent);
  if (verifiedSha256 !== sha256) {
    throw new Error('Kiểm tra SHA-256 sau khi ghi file thất bại!');
  }

  const parsed = JSON.parse(diskContent) as BackupSnapshotPayload;
  const summary = summarizeBackupSnapshot(parsed);
  const manifest = {
    snapshotPath,
    checksumPath,
    bytes: Buffer.byteLength(diskContent, 'utf8'),
    sha256: verifiedSha256,
    integrityVerified: true,
    ...summary,
  };

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(JSON.stringify(manifest, null, 2));

  if (summary.errorTables.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
