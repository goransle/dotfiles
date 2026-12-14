return {
  "github/copilot.vim",
  init = function()
    -- Disable automatic suggestions for all filetypes
    vim.g.copilot_filetypes = { ['*'] = false }
    -- You may want to set a keymap to trigger suggestions manually, e.g.:
    vim.keymap.set('i', '<C-j>', '<Plug>(copilot-suggest)')
    vim.keymap.set('i', '<C-l>', 'copilot#Accept("\\<CR>")', {
      expr = true,
      replace_keycodes = false
    })
    vim.g.copilot_no_tab_map = true
  end,
  -- You might need to run :Copilot setup or similar after installation
  -- if you haven't authenticated this plugin before.
}
