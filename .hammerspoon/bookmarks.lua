-- bookmark launcher (csv -> chooser) for hammerspoon
-- csv format: keyword,title,url
-- example: gh,github,https://github.com

local csvpath = os.getenv("HOME") .. "/bookmarks.csv"
local entries = {}
local chooser = nil
local filewatcher = nil


local function trim(s)
    return (s:gsub("^%s+", ""):gsub("%s+$", ""))
end

local function parsecsvline(line)
    -- minimal csv parser: supports commas and optional quotes, no escaped quotes.
    -- good enough for simple keyword,title,url lines.
    local out = {}
    local i, n = 1, #line
    while i <= n do
        local c = line:sub(i, i)
        if c == '"' then
            local j = i + 1
            while j <= n and line:sub(j, j) ~= '"' do j = j + 1 end
            table.insert(out, line:sub(i + 1, j - 1))
            i = j + 1
            if line:sub(i, i) == "," then i = i + 1 end
        else
            local j = i
            while j <= n and line:sub(j, j) ~= "," do j = j + 1 end
            table.insert(out, trim(line:sub(i, j - 1)))
            i = j + 1
        end
    end
    return out
end

local function loadbookmarks()
    entries = {}

    local f = io.open(csvpath, "r")
    if not f then
        hs.alert.show("no bookmarks.csv found at " .. csvpath)
        return
    end

    local firstline = true
    for line in f:lines() do
        line = trim(line)
        -- skip empty lines, comments, and header row
        if line ~= "" and not line:match("^%s*#") then
            if firstline and line:lower():match("^keyword") then
                -- skip header row
                firstline = false
            else
                firstline     = false
                local cols    = parsecsvline(line)
                local keyword = cols[1] or ""
                local title   = cols[2] or keyword
                local url     = cols[3] or ""

                local browser = cols[4] and trim(cols[4]) or nil

                if url ~= "" then
                    table.insert(entries, {
                        text = title,
                        subText = keyword .. "  •  " .. url .. (browser and ("  •  " .. browser) or ""),
                        keyword = keyword,
                        url = url,
                        browser = browser,
                    })
                end
            end
        end
    end
    f:close()
end

local function ensurechooser()
    if chooser then chooser:delete() end

    chooser = hs.chooser.new(function(choice)
        if not choice then return end
        if type(choice) ~= "table" then return end
        if not choice.url or type(choice.url) ~= "string" or choice.url == "" then return end

        if choice.browser and choice.browser ~= "" then
            hs.urlevent.openURLWithBundle(choice.url, choice.browser)
        else
            hs.urlevent.openURL(choice.url)
        end
        -- hs.sound.getbyname("sosumi"):play()
    end)

    chooser:searchSubText(true)

    -- dynamic filtering while you type
    chooser:choices(function()
        local q = (chooser:query() or ""):lower()
        if q == "" then return entries end

        local out = {}
        for _, e in ipairs(entries) do
            -- match on keyword, title, url
            local hay = (e.keyword .. " " .. e.text .. " " .. e.url):lower()
            if hay:find(q, 1, true) then
                table.insert(out, e)
            end
        end
        return out
    end)
end

local function showbookmarks()
    loadbookmarks()
    ensurechooser()
    chooser:query(""):show()
end

-- hotkey: option+space (change if it conflicts with your system)
hs.hotkey.bind({ "ctrl" }, "space", showbookmarks)

-- auto-reload bookmarks when the csv changes
local function startwatcher()
    if filewatcher then filewatcher:stop() end
    filewatcher = hs.pathwatcher.new(csvpath, function()
        -- if chooser is open, refresh choices immediately
        loadbookmarks()
        if chooser and chooser:isVisible() then
            chooser:refreshChoicesCallback()
        end
    end)
    filewatcher:start()
end

loadbookmarks()
startwatcher()

hs.alert.show("bookmark launcher loaded")
