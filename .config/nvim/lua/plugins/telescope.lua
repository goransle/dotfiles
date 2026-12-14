return {
  {
    'nvim-telescope/telescope-fzf-native.nvim',
    build = 'cmake -S. -Bbuild -DCMAKE_BUILD_TYPE=Release && cmake --build build --config Release'
  },

  {
    'nvim-telescope/telescope.nvim',
    event = "VeryLazy",
    dependencies = { 'nvim-lua/plenary.nvim' },
    config = function()
      local telescope = require('telescope');
      local actions = require('telescope.actions')
      local action_state = require('telescope.actions.state')
      local builtin = require('telescope.builtin')
      local telescopeConfig = require("telescope.config")
      local vimgrep_arguments = { unpack(telescopeConfig.values.vimgrep_arguments) }

      table.insert(vimgrep_arguments, "--hidden")
      table.insert(vimgrep_arguments, "--glob")
      table.insert(vimgrep_arguments, "!**/.git/*")

      -- Helper to switch pickers while preserving the query
      local function switch_picker(prompt_bufnr, picker_fn)
        local current_picker = action_state.get_current_picker(prompt_bufnr)
        local query = current_picker:_get_prompt()
        actions.close(prompt_bufnr)
        vim.schedule(function()
          picker_fn({ default_text = query })
        end)
      end

      telescope.setup({
        defaults = {
          vimgrep_arguments = vimgrep_arguments,
          mappings = {
            i = {
              ["<C-f>"] = function(prompt_bufnr)
                switch_picker(prompt_bufnr, builtin.find_files)
              end,
              ["<C-g>"] = function(prompt_bufnr)
                switch_picker(prompt_bufnr, builtin.live_grep)
              end,
              ["<C-b>"] = function(prompt_bufnr)
                switch_picker(prompt_bufnr, builtin.buffers)
              end,
            },
            n = {
              ["<C-f>"] = function(prompt_bufnr)
                switch_picker(prompt_bufnr, builtin.find_files)
              end,
              ["<C-g>"] = function(prompt_bufnr)
                switch_picker(prompt_bufnr, builtin.live_grep)
              end,
              ["<C-b>"] = function(prompt_bufnr)
                switch_picker(prompt_bufnr, builtin.buffers)
              end,
            },
          },
        },
        pickers = {
          find_files = {
            hidden = true
          }
        }
      });

      local telescope_ignore_patterns = {}

      vim.keymap.set("n", "<leader>tfi", function()
        vim.g.telescope_ignore_enabled = not vim.g.telescope_ignore_enabled

        require("telescope.config").set_defaults({
          file_ignore_patterns = vim.g.telescope_ignore_enabled and telescope_ignore_patterns or {},
        })

        print("Telescope ignore patterns are now " .. (vim.g.telescope_ignore_enabled and "enabled" or "disabled"))
      end, { noremap = true, desc = "Toggle telescope ignore patterns" })

      vim.keymap.set('n', 'ff', builtin.find_files, { noremap = true });
      vim.keymap.set('n', '<leader>gf', builtin.git_files, { noremap = true });
      vim.keymap.set('n', 'fb', builtin.current_buffer_fuzzy_find, { noremap = true });
      vim.keymap.set('n', 'fg', builtin.live_grep, { noremap = true });
      vim.keymap.set('n', 'fs', builtin.grep_string, { noremap = true });
      vim.keymap.set('n', 'fr', builtin.resume, { noremap = true });

      pcall(telescope.load_extension, 'fzf')
    end
  },
}
