# Puts time stamps in a copy of the server: python3 trace-patch.py <folder with cli/>. Only for measuring.
import sys, pathlib
cli = pathlib.Path(sys.argv[1]) / "cli"
def put(name, pairs):
    p = cli / name; s = p.read_text()
    for a, b in pairs:
        assert s.count(a) == 1, (name, a, s.count(a))
        s = s.replace(a, b)
    p.write_text(s)
put("mcp.blood", [
    ("priv fn read_lines(sink: std.sync.Channel<Line>, wake: std.sys.Waker) needs { std.sys.Stdio } {",
     """priv fn trace(what: str, line: Vec<u8>) needs { std.sys.Clock, std.sys.Stdio } {
    let at = std.sys.Clock.now()
    let b = std.bytes.Bytes.new()
    b.push_bytes(line)
    let text = b.to_str() ?? ""
    if text.contains("notifications/cancelled") { std.sys.Stdio.eprintln("TRACE $what $at $text") }
}

priv fn read_lines(sink: std.sync.Channel<Line>, wake: std.sys.Waker) needs { std.sys.Clock, std.sys.Stdio } {"""),
    ("if !skipping { let _ = sink.send(.Text(buffer.view_range(0, end).to_vec())); wake.wake() }",
     "if !skipping { trace(\"reader\", buffer.view_range(0, end).to_vec()); let _ = sink.send(.Text(buffer.view_range(0, end).to_vec())); wake.wake() }"),
    (".Text(line) => s.take(line, mut poll)", ".Text(line) => { trace(\"main\", line.clone()); s.take(line, mut poll) }"),
])
put("call.blood", [
    ("        let sent = try std.sys.Net.send_from(fd, c.tx, 0)\n",
     "        let at = std.sys.Clock.now()\n        let sent = try std.sys.Net.send_from(fd, c.tx, 0)\n"
     "        if c.stage is .Sent { std.sys.Stdio.eprintln(\"TRACE send $at ${c.request.id} ${c.tx.len()}\") }\n"),
])
