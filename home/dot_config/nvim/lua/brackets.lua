-- No-plugin auto brackets using InsertCharPre for full context awareness.
-- Features: auto-pair, smart skip over existing closer, pair-aware backspace,
-- no pairing inside strings/comments, visual-mode selection wrapping.

local M = {}

local bracket_pairs = {
  ["("] = ")",
  ["["] = "]",
  ["{"] = "}",
  ['"'] = '"',
  ["'"] = "'",
  ["`"] = "`",
}

local handled_chars = {}
for open, close in pairs(bracket_pairs) do
  handled_chars[open] = true
  handled_chars[close] = true
end

-- True when the cursor sits in a string/comment/character region (so quotes
-- and brackets typed there don't get auto-paired).
local function in_special_region()
  local line = vim.api.nvim_get_current_line()
  local row, col = unpack(vim.api.nvim_win_get_cursor(0))
  -- At the end of a line col points one past the last character; inspect both
  -- sides of the insertion point so the region is still recognized there.
  for _, c in ipairs({ col, col - 1 }) do
    if c >= 0 and c <= #line then
      local ok, captures = pcall(vim.treesitter.get_captures_at_pos, 0, row - 1, c)
      if ok then
        for _, capture in ipairs(captures) do
          local name = capture.capture or ""
          if name:find("^string") or name:find("^comment") or name:find("^character") then
            return true
          end
        end
      end
    end
  end
  row, col = vim.fn.line("."), vim.fn.col(".")
  for _, c in ipairs({ col, col - 1 }) do
    if c >= 1 and c <= #line then
      local ok, name = pcall(function()
        return vim.fn.synIDattr(vim.fn.synID(row, c, 1), "name")
      end)
      if ok and (name:find("String") or name:find("Comment") or name:find("Character")) then
        return true
      end
    end
  end
  return false
end

-- Char immediately after the cursor on the current line, or "".
local function char_after_cursor()
  local line = vim.api.nvim_get_current_line()
  local col = vim.fn.col(".") - 1
  return line:sub(col + 1, col + 1)
end

-- Char immediately before the cursor on the current line, or "".
local function char_before_cursor()
  local line = vim.api.nvim_get_current_line()
  local col = vim.fn.col(".") - 1
  return line:sub(col, col)
end

local autocmd = vim.api.nvim_create_autocmd
autocmd("InsertCharPre", {
  callback = function()
    local char = vim.v.char
    if not handled_chars[char] then
      return
    end
    if in_special_region() then
      return
    end
    local closer = bracket_pairs[char]

    local next_char = char_after_cursor()

    -- Smart skip: typing a closing bracket that already follows the cursor
    -- moves past it instead of inserting a duplicate.
    if not closer and next_char == char then
      vim.v.char = ""
      vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes("<Right>", true, false, true), "in", false)
      return
    end

    if not closer then
      return
    end

    -- Smart skip for open bracket: if the closer already follows, skip it.
    if next_char == closer then
      vim.v.char = ""
      vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes("<Right>", true, false, true), "in", false)
      return
    end

    -- Auto-pair: insert opening char (v:char) then closing char, cursor between.
    local keys = vim.api.nvim_replace_termcodes(closer .. "<Left>", true, false, true)
    vim.api.nvim_feedkeys(keys, "in", false)
  end,
})

-- Pair-aware backspace: <BS> on an empty pair removes both chars.
vim.keymap.set("i", "<BS>", function()
  local before = char_before_cursor()
  local after = char_after_cursor()
  local closer = bracket_pairs[before]
  local keys
  if closer and after == closer then
    keys = "<BS><Del>"
  else
    keys = "<BS>"
  end
  vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes(keys, true, false, true), "in", false)
end, { desc = "smart backspace" })

-- <Tab> advances a snippet placeholder, jumps past a closing bracket, or
-- inserts a tab. Snippet navigation comes first so brackets.lua does not hide it.
vim.keymap.set({ "i", "s" }, "<Tab>", function()
  local after = char_after_cursor()
  if vim.tbl_contains(vim.tbl_values(bracket_pairs), after) then
    vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes("<Right>", true, false, true), "in", false)
    return ""
  end
  if vim.snippet.active({ direction = 1 }) then
    return "<Cmd>lua vim.snippet.jump(1)<CR>"
  end
  return "<Tab>"
end, { expr = true, desc = "next snippet placeholder or jump out of bracket" })

-- Visual mode: wrap the selection with a bracket pair.
for open, close in pairs(bracket_pairs) do
  vim.keymap.set("v", open, function()
    return open .. vim.fn.getreg("v") .. close
  end, { expr = true, desc = "wrap selection in " .. open .. close })
end

-- <CR> inside an empty auto-paired {} expands into a block with the cursor
-- centered on an indented line. Any other <CR> falls through unchanged.
vim.keymap.set("i", "<CR>", function()
  if not (char_before_cursor() == "{" and char_after_cursor() == "}") then
    vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes("<CR>", true, false, true), "in", false)
    return
  end
  local row, col = unpack(vim.api.nvim_win_get_cursor(0))
  local line = vim.api.nvim_get_current_line()
  local base_indent = line:match("^%s*") or ""
  local indent_unit = vim.bo.expandtab and string.rep(" ", vim.fn.shiftwidth()) or "\t"
  local middle = base_indent .. indent_unit
  vim.api.nvim_buf_set_text(0, row - 1, col, row - 1, col + 1, { "", middle, base_indent .. "}" })
  vim.api.nvim_feedkeys(
    vim.api.nvim_replace_termcodes(("<C-o>:call cursor(%d, %d)<CR>"):format(row + 1, #middle + 1), true, false, true),
    "in",
    false
  )
end, { desc = "expand {} block on <CR>" })

return M
