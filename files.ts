export const agentFiles = [
    '.agents',
    '.codex/AGENTS.md',
    '.codex/skills',
    '.codex/config.toml',
];

export const files = [
    '.config/nvim',
    '.config/fish',
    '.config/opencode',
    '.nvmrc',
    ...agentFiles,
    ...(process.platform === 'darwin' ? ['bunches', '.hammerspoon'] : []),
];
