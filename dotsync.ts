import { $ } from 'bun';
import { cpSync, existsSync, lstatSync, readdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { syncPreferences } from './codex.ts';
import { files } from './files.ts';

const repo = import.meta.dir;
const home = homedir();
if (!home || home === repo) {
    throw new Error('Expected a home directory separate from the dotfiles repo');
}

const excluded = new Set([
    '.git', '.DS_Store', '.venv', '.playwright-mcp', '.ruff_cache',
    'node_modules', '__pycache__', '.system',
]);

function include(source: string) {
    const name = basename(source);
    return !excluded.has(name) && !name.startsWith('private.') &&
        !name.startsWith('.env') && !name.includes('.bak') &&
        !source.endsWith('/.agents/experiments') &&
        !source.endsWith('/.config/opencode/service.json');
}

export function sync(direction: 'push' | 'pull', paths = files) {
    const pushing = direction === 'push';
    const copied: string[] = [];
    for (const path of paths) {
        const source = join(pushing ? home : repo, path);
        const target = join(pushing ? repo : home, path);
        if (!existsSync(source)) {
            console.warn(`Skipping missing ${source}`);
            continue;
        }

        if (path === '.codex/config.toml') {
            syncPreferences(source, target, pushing);
        } else {
            // Mirror deletions in Git, but keep local-only files on pull.
            if (pushing) {
                // Preserve ignored experiments in the checkout, too.
                const targets = path === '.agents' && lstatSync(target, { throwIfNoEntry: false })?.isDirectory()
                    ? readdirSync(target).filter(name => name !== 'experiments').map(name => join(target, name))
                    : [target];
                for (const entry of targets) rmSync(entry, { recursive: true, force: true });
            }
            cpSync(source, target, {
                recursive: true,
                verbatimSymlinks: true,
                filter: include,
            });
        }
        copied.push(path);
    }
    return copied;
}

async function push() {
    const paths = sync('push');
    if (!paths.length) return;
    await $`git add -- ${paths}`;
    await $`git status`;

    // Commit only managed files, even if unrelated edits are already staged.
    paths.push(':(exclude).agents/experiments');
    const changes = await $`git diff --cached --no-renames --name-only -z -- ${paths}`.arrayBuffer();
    if (changes.byteLength) {
        const message = `Update ${new Date().toISOString()}`;
        await $`git --literal-pathspecs commit --only -m ${message} --pathspec-from-file=- --pathspec-file-nul < ${changes}`;
    }
    await $`git push`;
}

if (import.meta.main) {
    $.cwd(repo);
    const args = Bun.argv.slice(2);
    if (!args.length || args.some(arg => arg !== 'push' && arg !== 'pull')) {
        console.error('Usage: bun dotsync.ts <push|pull>');
        process.exit(1);
    }
    if (args.includes('push')) await push();
    if (args.includes('pull')) {
        await $`git pull`;
        sync('pull');
    }
}
