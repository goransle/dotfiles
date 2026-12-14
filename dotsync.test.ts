import { afterEach, beforeEach, expect, test } from 'bun:test';
import {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

let scratch: string;
let repo: string;
let remote: string;
let outside: string;
let home: string;

function run(command: string[], cwd: string, userHome = home) {
    return Bun.spawnSync(command, {
        cwd,
        env: {
            PATH: process.env.PATH,
            HOME: userHome,
            GIT_CONFIG_GLOBAL: '/dev/null',
            GIT_CONFIG_NOSYSTEM: '1',
            GIT_TERMINAL_PROMPT: '0',
            GIT_AUTHOR_NAME: 'Dot Sync Test',
            GIT_AUTHOR_EMAIL: 'test@example.invalid',
            GIT_COMMITTER_NAME: 'Dot Sync Test',
            GIT_COMMITTER_EMAIL: 'test@example.invalid'
        }
    });
}

function successful(result: ReturnType<typeof run>) {
    if (result.exitCode !== 0) {
        throw new Error([result.stdout, result.stderr].join('\n'));
    }
    return result.stdout.toString().trim();
}

function git(args: string[], cwd = repo) {
    return successful(run(['git', ...args], cwd));
}

function sync(command: 'pull' | 'push', checkout = repo, userHome = home) {
    return run([process.execPath, join(checkout, 'dotsync.ts'), command], outside, userHome);
}

function write(root: string, path: string, contents: string) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, contents);
}

function read(root: string, path: string) {
    return readFileSync(join(root, path), 'utf8');
}

beforeEach(() => {
    scratch = mkdtempSync(join(tmpdir(), 'dotsync-'));
    repo = join(scratch, 'repo');
    remote = join(scratch, 'remote.git');
    outside = join(scratch, 'outside');
    home = join(scratch, 'home');
    for (const directory of [repo, remote, outside, home]) {
        mkdirSync(directory);
    }

    git(['init', '--bare', '-b', 'main'], remote);
    git(['init', '-b', 'main']);
    for (const file of readdirSync(import.meta.dir)) {
        if (file === '.gitignore' || (file.endsWith('.ts') && !file.endsWith('.test.ts'))) {
            copyFileSync(join(import.meta.dir, file), join(repo, file));
        }
    }
    git(['add', '.']);
    git(['commit', '-m', 'Add sync script']);
    git(['remote', 'add', 'origin', remote]);
    git(['push', '-u', 'origin', 'main']);
});

afterEach(() => {
    rmSync(scratch, { recursive: true, force: true });
});

test('round-trips managed files and portable Codex preferences through Git', () => {
    const consumer = join(scratch, 'consumer');
    const consumerHome = join(scratch, 'consumer-home');
    git(['clone', remote, consumer], outside);
    const managed = [
        '.config/nvim/init.lua',
        '.config/fish/config.fish',
        '.config/opencode/opencode.json',
        '.nvmrc',
        '.agents/skills/example/SKILL.md',
        '.codex/AGENTS.md',
        '.codex/skills/example/SKILL.md'
    ];
    if (process.platform === 'darwin') {
        managed.push('bunches/Work.bunch', '.hammerspoon/init.lua');
    }
    for (const path of managed) {
        write(home, path, `Contents of ${path}\n`);
    }

    const excluded = [
        '.config/fish/private.config.fish',
        '.config/opencode/.git/config',
        '.config/opencode/service.json',
        '.agents/experiments/example/results.md',
        '.agents/skills/example/node_modules/package/index.js',
        '.agents/skills/tests/__pycache__/test.pyc',
        '.codex/skills/.system/example/SKILL.md',
        '.codex/auth.json'
    ];
    for (const path of excluded) {
        write(home, path, 'Source machine only\n');
        write(consumerHome, path, 'Consumer machine only\n');
    }
    write(home, '.codex/config.toml', [
        'model = "portable-model"',
        'sandbox_mode = "workspace-write"',
        '[features]',
        'multi_agent = true',
        'source_only = true',
        '[mcp_servers.source_only]',
        'command = "source-command"'
    ].join('\n'));
    write(consumerHome, '.codex/config.toml', [
        'model = "old-model"',
        'sandbox_mode = "read-only"',
        '[features]',
        'multi_agent = false',
        'consumer_only = true',
        '[mcp_servers.consumer_only]',
        'command = "consumer-command"'
    ].join('\n'));

    successful(sync('push'));
    const head = git(['rev-parse', 'HEAD']);
    expect(git(['rev-parse', 'refs/heads/main'], remote)).toBe(head);
    expect(Bun.TOML.parse(read(repo, '.codex/config.toml'))).toEqual({
        model: 'portable-model',
        features: { multi_agent: true }
    });
    for (const path of excluded) {
        expect(existsSync(join(repo, path))).toBe(false);
    }

    successful(sync('pull', consumer, consumerHome));
    expect(git(['rev-parse', 'HEAD'], consumer)).toBe(head);
    for (const path of managed) {
        expect(read(consumerHome, path)).toBe(read(home, path));
    }
    for (const path of excluded) {
        expect(read(consumerHome, path)).toBe('Consumer machine only\n');
    }
    expect(Bun.TOML.parse(read(consumerHome, '.codex/config.toml'))).toEqual({
        model: 'portable-model',
        sandbox_mode: 'read-only',
        features: { multi_agent: true, consumer_only: true },
        mcp_servers: { consumer_only: { command: 'consumer-command' } }
    });

    successful(sync('push'));
    expect(git(['rev-parse', 'HEAD'])).toBe(head);
    expect(git(['rev-parse', 'refs/heads/main'], remote)).toBe(head);
});

test('mirrors removals and leaves unrelated staged files alone', () => {
    write(home, '.agents/.skill-lock.json', '{}');
    write(home, '.agents/skills/old skill/SKILL.md', 'old');
    write(home, '.codex/skills/.system/example/SKILL.md', 'system');
    write(repo, 'unrelated', 'work in progress');
    git(['add', 'unrelated']);
    successful(sync('push'));
    expect(git(['diff', '--cached', '--name-only'])).toBe('unrelated');
    expect(git(['ls-tree', '--name-only', 'HEAD', 'unrelated'])).toBe('');

    rmSync(join(home, '.agents/skills/old skill'), { recursive: true });
    successful(sync('push'));
    expect(git(['ls-tree', '-r', '--name-only', 'HEAD', '.agents'])).toBe('.agents/.skill-lock.json');
    expect(git(['diff', '--cached', '--name-only'])).toBe('unrelated');
});

test('keeps experiments local even when their removal is staged', () => {
    const path = '.agents/experiments/notes.md';
    write(repo, path, 'checkout only');
    git(['add', '-f', path]);
    git(['commit', '-m', 'Previously tracked experiment']);
    git(['rm', '--cached', path]);
    write(home, path, 'home only');
    write(home, '.agents/skills/example/SKILL.md', 'new skill');

    successful(sync('push'));
    expect(read(repo, path)).toBe('checkout only');
    expect(git(['diff', '--cached', '--diff-filter=D', '--name-only'])).toBe(path);
    expect(git(['show', 'HEAD:.agents/skills/example/SKILL.md'])).toBe('new skill');
    successful(sync('pull'));
    expect(read(home, path)).toBe('home only');
});

test('leaves home untouched when Git pull fails', () => {
    write(repo, '.nvmrc', 'stale-repository-version\n');
    write(repo, '.agents/skills/example/SKILL.md', 'Stale skill\n');
    git(['add', '.']);
    git(['commit', '-m', 'Add stale settings']);
    git(['remote', 'set-url', 'origin', join(scratch, 'missing.git')]);
    write(home, '.nvmrc', 'local-version\n');

    expect(sync('pull').exitCode).toBeGreaterThan(0);
    expect(read(home, '.nvmrc')).toBe('local-version\n');
    expect(existsSync(join(home, '.agents'))).toBe(false);
});
