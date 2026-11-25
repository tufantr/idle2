// tools/backup-library.sh expire: the owner's rule (25 November 2026) that a database copy is kept a year, then deleted. Run
// here on a library and a Mac folder of the test's own (FI_DRIVE, FI_MAC_DUMPS), never the real ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'tools/backup-library.sh');
const day = ms => new Date(ms).toISOString().slice(0, 10);

/** A library folder as `make` leaves it: a bundle, a README, the two tars of database copies, and the checksums. */
function entry(lib, name) {
    const dir = join(lib, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'README.txt'), `entry ${name}\n`);
    writeFileSync(join(dir, 'idle2-git-all-branches.bundle'), 'history');
    const work = mkdtempSync(join(tmpdir(), 'lib-tar-'));
    mkdirSync(join(work, 'fantasyidle-backups', 'nightly'), { recursive: true });
    writeFileSync(join(work, 'fantasyidle-backups', 'nightly', 'fantasyidle-2025.dump.age'), 'a database copy');
    execFileSync('tar', ['-C', work, '-cf', join(dir, 'database-copies-from-drive.tar'), 'fantasyidle-backups']);
    const mac = mkdtempSync(join(tmpdir(), 'lib-mac-'));
    mkdirSync(join(mac, 'fantasyidle-backups'));
    writeFileSync(join(mac, 'fantasyidle-backups', 'prepatch.dump.age'), 'a database copy');
    writeFileSync(join(mac, 'fantasyidle-backups', 'itch-page.html'), 'the itch.io page');
    execFileSync('tar', ['-C', mac, '-cf', join(dir, 'fantasyidle-backups-from-mac.tar'), 'fantasyidle-backups']);
    execFileSync('bash', ['-c', 'find . -type f ! -name SHA256SUMS.txt | sed "s|^\\./||" | sort | while IFS= read -r f; do shasum -a 256 "$f"; done > SHA256SUMS.txt'], { cwd: dir });
    return dir;
}

test("a database copy goes a year after it was made: from an old library folder (the rest stays) and from the Mac", () => {
    const drive = mkdtempSync(join(tmpdir(), 'lib-drive-'));
    const lib = join(drive, 'Fantasy Idle backup');
    const old = entry(lib, `${day(Date.now() - 400 * 864e5)}-2`);
    const fresh = entry(lib, day(Date.now() - 30 * 864e5));
    const macDumps = mkdtempSync(join(tmpdir(), 'lib-macdumps-'));
    const ago = (file, days) => { const t = (Date.now() - days * 864e5) / 1000; utimesSync(file, t, t); };
    for (const [file, days] of [['old.dump.age', 400], ['new.dump.age', 10], ['shots.png', 400]]) {
        writeFileSync(join(macDumps, file), file);
        ago(join(macDumps, file), days);
    }
    const run = spawnSync('bash', [SCRIPT, 'expire'], { env: { ...process.env, FI_DRIVE: drive, FI_MAC_DUMPS: macDumps }, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /expired: 2/);

    assert.ok(!existsSync(join(old, 'database-copies-from-drive.tar')), "the old folder's Drive copies are gone");
    const macList = execFileSync('tar', ['-tf', join(old, 'fantasyidle-backups-from-mac.tar')], { encoding: 'utf8' });
    assert.match(macList, /itch-page\.html/, 'its pages and pictures stay');
    assert.doesNotMatch(macList, /\.dump/, 'its database dump goes');
    assert.match(readFileSync(join(old, 'EXPIRED.txt'), 'utf8'), /deleted on \d{4}-\d\d-\d\d, a year after/);
    assert.equal(readFileSync(join(old, 'README.txt'), 'utf8'), `entry ${old.split('/').pop()}\n`, 'the rest as it was');
    execFileSync('shasum', ['-a', '256', '-c', 'SHA256SUMS.txt'], { cwd: old });   // the checksums still prove the folder

    assert.ok(existsSync(join(fresh, 'database-copies-from-drive.tar')) && existsSync(join(fresh, 'fantasyidle-backups-from-mac.tar')), 'a month-old folder is left alone');
    assert.ok(!existsSync(join(fresh, 'EXPIRED.txt')));

    assert.ok(!existsSync(join(macDumps, 'old.dump.age')), "the Mac's year-old copy goes");
    assert.ok(existsSync(join(macDumps, 'new.dump.age')), 'a newer one stays');
    assert.ok(existsSync(join(macDumps, 'shots.png')), 'and anything but a database copy');

    const again = spawnSync('bash', [SCRIPT, 'expire'], { env: { ...process.env, FI_DRIVE: drive, FI_MAC_DUMPS: macDumps }, encoding: 'utf8' });
    assert.match(again.stdout, /expired: 0/, 'a second run finds nothing more');
});

test("the server's backup keeps the Drive's nightly rotation to the nightly copies, and named copies and its own dumps by age", () => {
    const script = readFileSync(join(ROOT, 'deploy/vps/backup.sh'), 'utf8');
    assert.match(script, /lsf "\$REMOTE\/nightly\/" \| grep '\^fantasyidle-' \| sort \| head -n -30/, 'only the nightly copies count toward the 30');
    assert.match(script, /delete "\$REMOTE\/nightly\/" --exclude 'fantasyidle-\*' --min-age 365d/, 'a named copy goes after a year');
    assert.match(script, /find "\$DUMPS" -maxdepth 1 -type f -name '\*\.dump' -mtime \+14 -delete/, 'every dump here after 14 days');
});
