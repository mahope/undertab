// Runs a program as an ordinary window of the same user does: without the rights of an administrator. The user keeps
// the same profile and registry, as with the two tokens that Windows gives an administrator at sign-in.
using System; using System.ComponentModel; using System.Runtime.InteropServices; using System.Text;
static class Plain {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Startup { public int cb; public string a, desktop, title; public int x, y, w, h, cx, cy, fill, flags; public short show, r; public IntPtr r2, input, output, error; }
    [StructLayout(LayoutKind.Sequential)] struct Made { public IntPtr process, thread; public int pid, tid; }
    [StructLayout(LayoutKind.Sequential)] struct Label { public IntPtr sid; public int attributes; }
    [DllImport("advapi32", SetLastError = true)] static extern bool SaferCreateLevel(int scope, int level, int flags, out IntPtr made, IntPtr r);
    [DllImport("advapi32", SetLastError = true)] static extern bool SaferComputeTokenFromLevel(IntPtr level, IntPtr from, out IntPtr token, int flags, IntPtr r);
    [DllImport("advapi32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertStringSidToSid(string text, out IntPtr sid);
    [DllImport("advapi32", SetLastError = true)] static extern bool SetTokenInformation(IntPtr token, int what, ref Label value, int size);
    [DllImport("advapi32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessAsUser(IntPtr token, string app, StringBuilder line, IntPtr a, IntPtr b, bool inherit, int flags, IntPtr env, string dir, ref Startup s, out Made m);
    [DllImport("kernel32")] static extern IntPtr GetStdHandle(int n);
    [DllImport("kernel32")] static extern int WaitForSingleObject(IntPtr h, int ms);
    [DllImport("kernel32")] static extern bool GetExitCodeProcess(IntPtr h, out int code);
    static void Must(bool ok) { if (!ok) throw new Win32Exception(); }
    static string Quoted(string s) {
        var o = new StringBuilder("\""); int back = 0;
        foreach (char c in s) { if (c == (char)92) { back++; continue; } o.Append((char)92, c == (char)34 ? back * 2 + 1 : back); back = 0; o.Append(c); }
        return o.Append((char)92, back * 2).Append((char)34).ToString();
    }
    static int Main(string[] args) {
        IntPtr level, token, sid; Made m;
        Must(SaferCreateLevel(2, 0x20000, 1, out level, IntPtr.Zero));
        Must(SaferComputeTokenFromLevel(level, IntPtr.Zero, out token, 0, IntPtr.Zero));
        Must(ConvertStringSidToSid("S-1-16-8192", out sid));
        var label = new Label { sid = sid, attributes = 0x20 };
        Must(SetTokenInformation(token, 25, ref label, Marshal.SizeOf(label) + 12));
        var s = new Startup { flags = 0x100, input = GetStdHandle(-10), output = GetStdHandle(-11), error = GetStdHandle(-12) }; s.cb = Marshal.SizeOf(s);
        var line = new StringBuilder(); foreach (var a in args) line.Append(line.Length > 0 ? " " : "").Append(Quoted(a));
        Must(CreateProcessAsUser(token, null, line, IntPtr.Zero, IntPtr.Zero, true, 0, IntPtr.Zero, null, ref s, out m));
        WaitForSingleObject(m.process, -1); int code; GetExitCodeProcess(m.process, out code); return code;
    }
}
