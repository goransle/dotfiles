-- simple PR review requests dashboard for Hammerspoon

local refresh_seconds = 300
local menubar = hs.menubar.new()
local timer = nil

local last_items = {}
local last_error = nil
local last_updated = nil
local entries = {}
local chooser = nil
local merged_items = {}
local merged_error = nil
local merged_limit = 5
local merged_color = { red = 0.55, green = 0.55, blue = 0.55, alpha = 1 }

local run_refresh
local refresh_merged
local update_ui

local function build_env()
    local path = os.getenv("PATH") or ""
    if not path:find("/opt/homebrew/bin", 1, true) then
        path = path .. ":/opt/homebrew/bin"
    end
    if not path:find("/usr/local/bin", 1, true) then
        path = path .. ":/usr/local/bin"
    end
    return { PATH = path }
end

local function path_exists(path)
    local attr = hs.fs.attributes(path)
    return attr and attr.mode == "file"
end

local function find_gh_path()
    local env = build_env()
    local candidates = {}
    local home = os.getenv("HOME")

    if env.PATH then
        for dir in env.PATH:gmatch("[^:]+") do
            table.insert(candidates, dir .. "/gh")
        end
    end

    if home then
        table.insert(candidates, home .. "/bin/gh")
    end

    table.insert(candidates, "/opt/homebrew/bin/gh")
    table.insert(candidates, "/usr/local/bin/gh")
    table.insert(candidates, "/opt/homebrew/opt/gh/bin/gh")

    for _, path in ipairs(candidates) do
        if path_exists(path) then
            return path
        end
    end

    return nil
end

local function set_title_from_count(count)
    if not menubar then return end
    if count == nil then
        menubar:setTitle("PR")
        return
    end
    menubar:setTitle("PR " .. tostring(count))
end

local function repo_name(repo, url)
    if type(repo) == "table" and repo.nameWithOwner then return repo.nameWithOwner end
    if type(repo) == "string" then return repo end

    if type(url) == "string" then
        local owner_repo = url:match("github%.com/([^/]+/[^/]+)/pull/")
        if owner_repo then return owner_repo end
    end

    return "unknown"
end

local function pr_number(pr)
    if type(pr) == "table" and type(pr.number) == "number" then
        return pr.number
    end
    if type(pr) == "table" and type(pr.url) == "string" then
        local num = pr.url:match("/pull/(%d+)")
        if num then return tonumber(num) end
    end
    return nil
end

local function pr_entry(pr, color, tag)
    local number = pr_number(pr)
    local repo = repo_name(pr.repository, pr.url)
    local title = pr.title or "Untitled"
    local text = string.format("%s #%s %s", repo, tostring(number or "?"), title)
    local keyword = repo

    if tag then
        keyword = keyword .. " " .. tag
    end

    local entry = {
        text = text,
        subText = pr.url or "",
        url = pr.url,
        keyword = keyword,
    }

    if color then
        entry.textColor = color
        entry.subTextColor = color
    end

    return entry
end

local function build_entries()
    entries = {}

    if last_error then
        table.insert(entries, { text = "Review requested (error)", valid = false })
        table.insert(entries, { text = last_error, valid = false })
    else
        table.insert(entries, { text = "Review requested (" .. tostring(#last_items) .. ")", valid = false })
        if #last_items == 0 then
            table.insert(entries, { text = "No open review requests", valid = false })
        else
            for _, pr in ipairs(last_items) do
                table.insert(entries, pr_entry(pr, nil, "open"))
            end
        end
    end

    table.insert(entries,
        { text = "Recently merged (" .. tostring(#merged_items) .. ")", valid = false, textColor = merged_color })
    if merged_error then
        table.insert(entries, { text = merged_error, valid = false, textColor = merged_color })
    elseif #merged_items == 0 then
        table.insert(entries, { text = "No merged PRs found", valid = false, textColor = merged_color })
    else
        for _, pr in ipairs(merged_items) do
            table.insert(entries, pr_entry(pr, merged_color, "merged"))
        end
    end
end

local function ensurechooser()
    if chooser then chooser:delete() end

    chooser = hs.chooser.new(function(choice)
        if not choice or type(choice) ~= "table" then return end
        if not choice.url or type(choice.url) ~= "string" or choice.url == "" then return end
        hs.urlevent.openURL(choice.url)
    end)

    chooser:searchSubText(true)

    chooser:choices(function()
        local q = (chooser:query() or ""):lower()
        if q == "" then return entries end

        local out = {}
        for _, e in ipairs(entries) do
            local hay = ((e.keyword or "") .. " " .. (e.text or "") .. " " .. (e.subText or "")):lower()
            if hay:find(q, 1, true) then
                table.insert(out, e)
            end
        end
        return out
    end)
end

local function open_review_queue()
    hs.urlevent.openURL("https://github.com/pulls/review-requested")
end

local function show_menu()
    build_entries()
    ensurechooser()
    chooser:query(""):show()
end

local function build_menu()
    local menu = {}

    if last_error then
        table.insert(menu, { title = "Error: " .. last_error, disabled = true })
        table.insert(menu, { title = "Refresh now", fn = function() run_refresh() end })
        return menu
    end

    local count = #last_items
    table.insert(menu, { title = "Review requests: " .. tostring(count), disabled = true })
    table.insert(menu, { title = "Open review queue", fn = open_review_queue })

    if count == 0 then
        table.insert(menu, { title = "No review requests", disabled = true })
    else
        table.insert(menu, { title = "-" })
        for _, pr in ipairs(last_items) do
            local number = pr_number(pr)
            local title = string.format("%s #%s %s", repo_name(pr.repository, pr.url), tostring(number or "?"),
                pr.title or "Untitled")
            table.insert(menu, {
                title = title,
                tooltip = pr.url or "",
                fn = function()
                    if pr.url then hs.urlevent.openURL(pr.url) end
                end,
            })
        end
    end

    table.insert(menu, { title = "-" })
    table.insert(menu, { title = "Refresh now", fn = function() run_refresh() end })
    if last_updated then
        table.insert(menu, { title = "Last updated: " .. last_updated, disabled = true })
    end

    return menu
end

update_ui = function()
    build_entries()
    if menubar then menubar:setMenu(build_menu) end
    if chooser and chooser:isVisible() then
        chooser:refreshChoicesCallback()
    end
end

refresh_merged = function(gh_path)
    merged_error = nil

    local args = {
        "search", "prs",
        "is:pr is:merged",
        "--json", "title,url",
        "--limit", tostring(merged_limit),
    }

    local task = hs.task.new(gh_path, function(exit_code, stdout, stderr)
        if exit_code ~= 0 then
            local err = (stderr and stderr:gsub("%s+$", "")) or ""
            if err == "" then err = "gh exited with " .. tostring(exit_code) end
            merged_error = err
            merged_items = {}
        else
            local ok, data = pcall(hs.json.decode, stdout or "")
            if ok and type(data) == "table" then
                merged_items = data
            else
                merged_error = "failed to parse gh output"
                merged_items = {}
            end
        end

        last_updated = os.date("%Y-%m-%d %H:%M")
        update_ui()
    end, args, build_env())

    if not task then
        merged_error = "unable to start gh task"
        merged_items = {}
        last_updated = os.date("%Y-%m-%d %H:%M")
        update_ui()
        return
    end

    task:start()
end

run_refresh = function()
    last_error = nil

    local gh_path = find_gh_path()
    if not gh_path then
        last_error = "gh not found in PATH. Install with brew install gh and run gh auth login."
        last_items = {}
        merged_items = {}
        merged_error = last_error
        set_title_from_count(0)
        last_updated = os.date("%Y-%m-%d %H:%M")
        update_ui()
        return
    end

    local args = {
        "search", "prs",
        "is:pr is:open review-requested:@me",
        "--json", "title,url",
        "--limit", "100",
    }

    local task = hs.task.new(gh_path, function(exit_code, stdout, stderr)
        if exit_code ~= 0 then
            local err = (stderr and stderr:gsub("%s+$", "")) or ""
            if err == "" then err = "gh exited with " .. tostring(exit_code) end
            last_error = err
            last_items = {}
            set_title_from_count(0)
        else
            local ok, data = pcall(hs.json.decode, stdout or "")
            if ok and type(data) == "table" then
                last_items = data
                set_title_from_count(#last_items)
            else
                last_error = "failed to parse gh output"
                last_items = {}
                set_title_from_count(0)
            end
        end

        update_ui()
        refresh_merged(gh_path)
    end, args, build_env())

    if not task then
        last_error = "unable to start gh task"
        last_items = {}
        set_title_from_count(0)
        last_updated = os.date("%Y-%m-%d %H:%M")
        update_ui()
        return
    end

    task:start()
end

if menubar then
    menubar:setTitle("PR")
    menubar:setMenu(build_menu)
    run_refresh()

    timer = hs.timer.doEvery(refresh_seconds, function()
        run_refresh()
    end)
end

hs.hotkey.bind({ "ctrl", "shift" }, "p", show_menu)
