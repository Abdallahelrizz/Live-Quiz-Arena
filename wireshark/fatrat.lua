-- Fat-Rat protocol dissector for Wireshark (Lua plugin).
--
-- Not part of the application: it only helps read captures of it.
-- Wireshark does not know our protocol, so without this it shows our
-- packets as raw bytes. With it, every message gets a name in the Info
-- column (JOIN_ROOM, STATE, LIVE_STATUS seq=12, ...) and its JSON is shown
-- as a tree.
--
-- TCP (port 43000): a message is a 4-byte big-endian length followed by
-- that many bytes of UTF-8 JSON. dissect_tcp_pdus uses that length to find
-- where each message ends, exactly like fatrat/protocol/framing.py: one TCP
-- segment may hold several messages, and one message may span segments.
-- UDP (port 43001): one datagram is one JSON message, with no length prefix.
--
-- Use: copy this file to Wireshark's personal Lua plugins folder
-- (Wireshark > About Wireshark > Folders > Personal Lua Plugins; on macOS
-- ~/.local/lib/wireshark/plugins) and restart Wireshark, or run
--     tshark -X lua_script:wireshark/fatrat.lua -r capture.pcapng

local TCP_PORT, UDP_PORT = 43000, 43001

local fatrat = Proto("fatrat", "Fat-Rat quiz protocol (TCP)")
local fatrat_udp = Proto("fatrat_udp", "Fat-Rat quiz protocol (UDP)")

local f_length = ProtoField.uint32("fatrat.length", "Length prefix (bytes of JSON)", base.DEC)
local f_type = ProtoField.string("fatrat.type", "Message type")
local f_seq = ProtoField.uint32("fatrat.seq", "LIVE_STATUS seq", base.DEC)
fatrat.fields = { f_length, f_type }
fatrat_udp.fields = { f_seq }

local json = Dissector.get("json")
local names = {}   -- the message names found in the packet being dissected

local function message_type(text)
  return text:match('"type"%s*:%s*"([%u_]+)"') or "?"
end

-- How long is the message that starts at offset? (4-byte prefix + JSON)
local function message_length(tvb, pinfo, offset)
  return tvb(offset, 4):uint() + 4
end

-- One complete TCP message.
local function dissect_message(tvb, pinfo, tree)
  local n = tvb(0, 4):uint()
  local mtype = message_type(tvb(4, n):string())
  local node = tree:add(fatrat, tvb(), "Fat-Rat message: " .. mtype .. " (" .. n .. " bytes of JSON)")
  node:add(f_length, tvb(0, 4))
  node:add(f_type, tvb(4, n), mtype)
  json:call(tvb(4, n):tvb(), pinfo, node)   -- the JSON tree; it also writes "JSON" in the columns...
  names[#names + 1] = mtype
  pinfo.cols.protocol = "FATRAT"            -- ...so our own labels are written after it
  pinfo.cols.info:set(table.concat(names, "  "))
  return tvb:len()
end

function fatrat.dissector(tvb, pinfo, tree)
  names = {}
  dissect_tcp_pdus(tvb, tree, 4, message_length, dissect_message, true)
end

function fatrat_udp.dissector(tvb, pinfo, tree)
  local text = tvb():string()
  local mtype = message_type(text)
  local node = tree:add(fatrat_udp, tvb(), "Fat-Rat datagram: " .. mtype)
  local seq = text:match('"seq"%s*:%s*(%d+)')
  local info = mtype
  if seq then
    node:add(f_seq, tonumber(seq))
    local left = text:match('"remaining_ms"%s*:%s*(%d+)')
    local answered = text:match('"answered_count"%s*:%s*(%d+)')
    info = info .. " seq=" .. seq .. (left and ("  " .. left .. " ms left") or "") ..
           (answered and ("  answered " .. answered) or "")
  end
  json:call(tvb, pinfo, node)
  pinfo.cols.protocol = "FATRAT-UDP"
  pinfo.cols.info:set(info)
end

DissectorTable.get("tcp.port"):add(TCP_PORT, fatrat)
DissectorTable.get("udp.port"):add(UDP_PORT, fatrat_udp)
