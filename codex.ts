import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

// Only sync known scalar preferences. Keep projects, MCP servers, credentials,
// permissions and runtime state local, even when reading from the repo.
const preferences = {
    '': ['model', 'model_reasoning_effort', 'personality',
        'plan_mode_reasoning_effort', 'service_tier', 'web_search'],
    agents: ['enabled'],
    features: ['hooks', 'multi_agent', 'apps', 'prevent_idle_sleep', 'js_repl',
        'terminal_resize_reflow', 'memories', 'goals'],
};

type Table = Record<string, unknown>;

function readConfig(path: string): Table {
    return Bun.TOML.parse(readFileSync(path, 'utf8')) as Table;
}

function isTable(value: unknown): value is Table {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function syncPreferences(source: string, target: string, pushing: boolean) {
    const incoming = readConfig(source);
    const config: Table = !pushing && existsSync(target) ? readConfig(target) : {};
    let changed = false;

    for (const [section, keys] of Object.entries(preferences)) {
        const values = section ? incoming[section] : incoming;
        if (!isTable(values)) continue;
        for (const key of keys) {
            const value = values[key];
            if (typeof value !== (section ? 'boolean' : 'string')) continue;
            const dest = section ? (config[section] ??= {}) : config;
            if (!isTable(dest)) throw new Error(`Invalid [${section}] in ${target}`);
            if (dest[key] === value) continue;
            dest[key] = value;
            changed = true;
        }
    }

    if (!pushing && !changed) return;
    const text = Bun.TOML.stringify(config);
    if (!isDeepStrictEqual(Bun.TOML.parse(text), config)) {
        throw new Error(`Cannot safely serialize ${target}`);
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target + '.tmp', text, { mode: 0o600, flag: 'wx' });
    renameSync(target + '.tmp', target);
}
