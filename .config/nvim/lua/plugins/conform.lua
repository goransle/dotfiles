return {
  "stevearc/conform.nvim",
  event = { "BufWritePre" },
  cmd = { "ConformInfo" },
  keys = {
    {
      -- Customize or remove this keymap to your liking
      "<leader>f",
      function()
        require("conform").format({ async = true })
      end,
      mode = "",
      desc = "Format buffer",
    },
  },
  -- This will provide type hinting with LuaLS
  ---@module "conform"
  ---@type conform.setupOpts
  opts = {
    -- Define your formatters
    formatters_by_ft = {
      lua = { "stylua" },
      python = { "isort", "black" },
      javascript = {
        "eslint",
        "prettierd",
        stop_after_first = true,
        lsp_format = "never",
      },
      typescript = {
        "eslint",
        lsp_format = "never"
      },
    },
    -- Set default options
    default_format_opts = {
      lsp_format = "fallback"
    },
    -- Set up format-on-save
    format_on_save = { timeout_ms = 500 },
    -- Customize formatters
    formatters = {
      eslint = {
        command = "eslint",
        args = { "--fix", "--stdin", "--stdin-filename", "$FILENAME" },
        stdin = true,
      },
      shfmt = {
        prepend_args = { "-i", "2" },
      },
      prettierd = {
        condition = function()
          return vim.fn.filereadable(".prettierrc") == 1 or
              vim.fn.filereadable(".prettierrc.js") == 1 or
              vim.fn.filereadable(".prettierrc.json") == 1 or
              vim.fn.filereadable(".prettierrc.yaml") == 1 or
              vim.fn.filereadable(".prettierrc.yml") == 1
        end,
      },
      deno_fmt = {
        condition = function()
          return vim.fn.filereadable("deno.json") == 1 or vim.fn.filereadable("deno.jsonc") == 1
        end,
      }
    },
  },
  init = function()
    -- If you want the formatexpr, here is the place to set it
    vim.o.formatexpr = "v:lua.require'conform'.formatexpr()"
  end,
}
