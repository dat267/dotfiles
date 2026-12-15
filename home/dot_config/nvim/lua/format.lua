-- No-plugin format-on-save. Prefers LSP formatting; falls back to a
-- per-filetype external formatter command when no LSP client is attached.
-- Formatters must be installed system-wide.

local formatters = {
  go = { "gofmt" },
  sh = { "shfmt" },
  bash = { "shfmt" },
  zsh = { "shfmt" },
  rust = { "rustfmt" },
  python = { "black" },
  lua = { "stylua" },
  javascript = { "prettierd", "prettier" },
  javascriptreact = { "prettierd", "prettier" },
  typescript = { "prettierd", "prettier" },
  typescriptreact = { "prettierd", "prettier" },
  json = { "prettierd", "prettier" },
  jsonc = { "prettierd", "prettier" },
  markdown = { "prettierd", "prettier" },
  yaml = { "yamlfmt" },
  yml = { "yamlfmt" },
}

local function pick_first_available(candidates)
  for _, name in ipairs(candidates) do
    if vim.fn.executable(name) == 1 then
      return name
    end
  end
  return nil
end

local extensions = {
  python = "py",
  javascript = "js",
  javascriptreact = "jsx",
  typescript = "ts",
  typescriptreact = "tsx",
  json = "json",
  jsonc = "jsonc",
  markdown = "md",
  yaml = "yml",
  yml = "yml",
}

local function temp_path(filetype)
  local ext = vim.fn.expand("%:e")
  if ext == "" then
    ext = extensions[filetype] or "txt"
  end
  return vim.fn.tempname() .. "." .. ext
end

-- Run the formatter on a temp copy of the buffer, because BufWritePre fires
-- before the real file is written. Some formatters rewrite the file in place
-- (black, rustfmt); others print the result on stdout (gofmt, prettier).
local function format_external(filetype, name)
  local lines = vim.api.nvim_buf_get_lines(0, 0, -1, false)
  local original = table.concat(lines, "\n")
  local tmp = temp_path(filetype)
  if vim.fn.writefile(lines, tmp) ~= 0 then
    vim.notify("Formatter failed: " .. name, vim.log.levels.WARN)
    return
  end

  local spawned, process = pcall(vim.system, { name, tmp }, { text = true })
  local stdout = ""
  local ok = false
  if spawned then
    local result = process:wait()
    stdout = result.stdout or ""
    ok = result.code == 0
  end

  local formatted
  if ok then
    local read_ok, file_lines = pcall(vim.fn.readfile, tmp)
    local on_disk = read_ok and table.concat(file_lines, "\n") or original
    if on_disk ~= original then
      formatted = on_disk
    elseif stdout ~= "" then
      formatted = stdout:gsub("\r\n", "\n"):gsub("\n$", "")
    end
  end
  vim.fn.delete(tmp)

  if not ok then
    vim.notify("Formatter failed: " .. name, vim.log.levels.WARN)
    return
  end
  if not formatted or formatted == original then
    return
  end

  local view = vim.fn.winsaveview()
  vim.api.nvim_buf_set_lines(0, 0, -1, false, vim.split(formatted, "\n", { plain = true }))
  vim.fn.winrestview(view)
end

local function format_buffer()
  local filetype = vim.bo.filetype
  if filetype == "" then
    return
  end

  -- Prefer LSP formatting when a client is attached.
  local clients = vim.lsp.get_clients({ bufnr = 0 })
  for _, client in ipairs(clients) do
    if client:supports_method("textDocument/formatting") then
      vim.lsp.buf.format({ bufnr = 0, async = false })
      return
    end
  end

  -- Fallback: external formatter for this filetype.
  local formatter = pick_first_available(formatters[filetype] or {})
  if formatter then
    format_external(filetype, formatter)
  end
end

local autocmd = vim.api.nvim_create_autocmd
autocmd("BufWritePre", {
  pattern = "*",
  callback = function()
    format_buffer()
  end,
})

return { format_buffer = format_buffer }
