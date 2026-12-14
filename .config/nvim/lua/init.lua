vim.g.mapleader = ' '

vim.opt.nu = true
vim.opt.relativenumber = true

vim.opt.tabstop = 4
vim.opt.softtabstop = 4
vim.opt.shiftwidth = 4
vim.opt.expandtab = true

vim.opt.swapfile = false
vim.opt.backup = false
vim.opt.undodir = os.getenv("HOME") .. "/.vim/undodir"
vim.opt.undofile = true

vim.opt.hlsearch = false
vim.opt.incsearch = true

vim.opt.scrolloff = 8
vim.opt.signcolumn = "yes"
vim.opt.isfname:append("@-@")

vim.opt.updatetime = 50
vim.opt.colorcolumn = "80"

vim.opt.termguicolors = true
vim.cmd('syntax on')
-- vim.g.terminal_color_4 = '#ff0000'
-- vim.g.terminal_color_5 = 'green'

-- Mappings.
-- See `:help vim.diagnostic.*` for documentation on any of the below functions
local opts = { noremap = true, silent = true }
vim.keymap.set('n', '<leader>e', vim.diagnostic.open_float, opts)
vim.keymap.set('n', '[d', function() vim.diagnostic.jump({ count = -1 }) end, opts)
vim.keymap.set('n', ']d', function() vim.diagnostic.jump({ count = 1 }) end, opts)
vim.keymap.set('n', '<leader>q', vim.diagnostic.setloclist, opts)
vim.keymap.set("v", "J", ":m '>+1<CR>gv=gv")
vim.keymap.set("v", "K", ":m '<-2<CR>gv=gv")

vim.keymap.set({ "n", "v" }, "<leader>y", [["+y]])
vim.keymap.set("n", "<leader>Y", [["+Y]])

vim.keymap.set({ "n", "v" }, "<leader>d", [["_d]])

vim.keymap.set("n", "Q", "<nop>")

vim.keymap.set("n", "<leader>s", [[:%s/\<<C-r><C-w>\>/<C-r><C-w>/gI<Left><Left><Left>]])

vim.keymap.set("n", "<F5>", ":Explore<CR>", { noremap = true, silent = true })
vim.keymap.set('n', '<leader>n', function() require("nvim-navbuddy").open() end, { desc = "Open Navbuddy" })


vim.keymap.set("n", "<C-'>", function()
  local existing = vim.fn.bufnr("mainterm")

  if existing > -1 then
    vim.cmd('buffer ' .. existing)
  else
    vim.cmd('terminal')
    vim.cmd('keepalt file mainterm')
  end

  -- Ensure we're in insert mode
  vim.cmd('startinsert')
end)


require("config.lazy")

local coq = require "coq"

vim.g.markdown_fenced_languages = {
  "ts=typescript"
}

-- LSP keymaps via LspAttach autocmd (replaces on_attach)
vim.api.nvim_create_autocmd('LspAttach', {
  group = vim.api.nvim_create_augroup('UserLspConfig', {}),
  callback = function(ev)
    local bufnr = ev.buf
    local client = vim.lsp.get_client_by_id(ev.data.client_id)

    -- Enable completion triggered by <c-x><c-o>
    vim.bo[bufnr].omnifunc = 'v:lua.vim.lsp.omnifunc'

    -- Mappings
    local bufopts = { noremap = true, silent = true, buffer = bufnr }

    vim.keymap.set('n', 'gD', vim.lsp.buf.declaration, bufopts)
    vim.keymap.set('n', 'gd', vim.lsp.buf.definition, bufopts)
    vim.keymap.set('n', 'K', vim.lsp.buf.hover, bufopts)
    vim.keymap.set('n', '<leader>.', vim.lsp.buf.hover, bufopts)
    vim.keymap.set('n', 'gi', vim.lsp.buf.implementation, bufopts)
    vim.keymap.set('n', '<C-k>', vim.lsp.buf.signature_help, bufopts)
    vim.keymap.set('n', '<leader>wa', vim.lsp.buf.add_workspace_folder, bufopts)
    vim.keymap.set('n', '<leader>wr', vim.lsp.buf.remove_workspace_folder, bufopts)
    vim.keymap.set('n', '<leader>wl', function()
      print(vim.inspect(vim.lsp.buf.list_workspace_folders()))
    end, bufopts)
    vim.keymap.set('n', '<leader>D', vim.lsp.buf.type_definition, bufopts)
    vim.keymap.set('n', '<leader>rn', vim.lsp.buf.rename, bufopts)
    vim.keymap.set('n', '<leader>ca', vim.lsp.buf.code_action, bufopts)
    vim.keymap.set('n', 'gr', vim.lsp.buf.references, bufopts)

    -- Only attach navbuddy if server supports documentSymbols
    if client and client.server_capabilities.documentSymbolProvider then
      local navbuddy = require("nvim-navbuddy")
      navbuddy.attach(client, bufnr)
    end
  end,
})

-- Helper for root detection (replaces lspconfig.util.root_pattern)
local function root_pattern(...)
  local patterns = { ... }
  return function(fname)
    local path = fname
    while path and path ~= "/" do
      for _, pattern in ipairs(patterns) do
        if vim.fn.glob(path .. "/" .. pattern) ~= "" then
          return path
        end
      end
      path = vim.fn.fnamemodify(path, ":h")
    end
    return nil
  end
end

-- TypeScript
vim.lsp.config.ts_ls = {
  cmd = { 'typescript-language-server', '--stdio' },
  filetypes = { 'javascript', 'javascriptreact', 'javascript.jsx', 'typescript', 'typescriptreact', 'typescript.tsx' },
  root_markers = { 'package.json', 'tsconfig.json' },
  root_dir = function(bufnr, on_dir)
    local fname = vim.api.nvim_buf_get_name(bufnr)
    -- Skip if deno project
    if root_pattern('deno.json')(fname) then
      return
    end
    local root = root_pattern('package.json', 'tsconfig.json')(fname)
    if root then
      on_dir(root)
    end
  end,
  init_options = {
    lint = false
  },
  capabilities = coq.lsp_ensure_capabilities({}).capabilities,
}

-- OCaml
vim.lsp.config.ocamllsp = {
  cmd = { 'ocamllsp' },
  filetypes = { 'ocaml', 'ocaml.menhir', 'ocaml.interface', 'ocaml.ocamllex', 'reason', 'dune' },
  root_markers = { '*.opam', 'esy.json', 'package.json', '.git', 'dune-project', 'dune-workspace' },
}

-- ESLint
vim.lsp.config.eslint = {
  cmd = { 'vscode-eslint-language-server', '--stdio' },
  filetypes = { 'javascript', 'javascriptreact', 'javascript.jsx', 'typescript', 'typescriptreact', 'typescript.tsx', 'vue', 'svelte', 'astro' },
  root_markers = { '.eslintrc', '.eslintrc.js', '.eslintrc.cjs', '.eslintrc.yaml', '.eslintrc.yml', '.eslintrc.json', 'eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs' },
  settings = {
    codeAction = {
      disableRuleComment = {
        enable = true,
        location = "separateLine"
      },
      showDocumentation = {
        enable = true
      }
    },
    codeActionOnSave = {
      enable = false,
      mode = "all"
    },
    experimental = {
      useFlatConfig = false
    },
    format = true,
    nodePath = "",
    onIgnoredFiles = "off",
    problems = {
      shortenToSingleLine = false
    },
    quiet = false,
    rulesCustomizations = {},
    run = "onType",
    useESLintClass = false,
    validate = "on",
    workingDirectory = {
      mode = "location"
    }
  },
  capabilities = coq.lsp_ensure_capabilities({}).capabilities,
}

-- Lua
vim.lsp.config.lua_ls = {
  cmd = { 'lua-language-server' },
  filetypes = { 'lua' },
  root_markers = { '.luarc.json', '.luarc.jsonc', '.luacheckrc', '.stylua.toml', 'stylua.toml', 'selene.toml', 'selene.yml', '.git' },
  settings = {
    Lua = {
      runtime = {
        version = 'LuaJIT',
      },
      diagnostics = {
        globals = { 'vim' },
      },
      workspace = {
        library = vim.api.nvim_get_runtime_file("", true),
      },
      telemetry = {
        enable = false,
      },
    },
  },
  capabilities = coq.lsp_ensure_capabilities({}).capabilities,
}

-- Enable the LSP servers
vim.lsp.enable({ 'ts_ls', 'ocamllsp', 'eslint', 'lua_ls' })

require('colors')

require('lint').linters_by_ft = {
  markdown = { 'vale', },
}

-- productivity +++
vim.api.nvim_create_user_command('W', ':w', {})
vim.api.nvim_create_user_command('Wq', ':wq', {})

local abbrevs = {
  boid = 'void',
  josn = 'json'
}

for typo, replacement in pairs(abbrevs) do
  vim.cmd(':iabbrev ' .. typo .. ' ' .. replacement)
  -- TODO: use this when it's released
  -- vim.keymap.set('!a', typo, replacement);
end
