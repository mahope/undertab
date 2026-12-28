// The user's own mouse and keys, for a test on a machine that is thrown away: user.exe click X Y | type TEXT | enter | picture FILE
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Threading; using System.Windows.Forms;
static class User {
    [DllImport("user32")] static extern bool SetProcessDPIAware();
    [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32")] static extern void mouse_event(int what, int x, int y, int data, IntPtr more);
    [DllImport("user32")] static extern void keybd_event(byte key, byte scan, int what, IntPtr more);
    [DllImport("user32", CharSet = CharSet.Unicode)] static extern short VkKeyScan(char c);
    static void Key(byte key) { keybd_event(key, 0, 0, IntPtr.Zero); Thread.Sleep(15); keybd_event(key, 0, 2, IntPtr.Zero); Thread.Sleep(35); }
    static int Main(string[] a) {
        SetProcessDPIAware();
        if (a[0] == "click") { SetCursorPos(int.Parse(a[1]), int.Parse(a[2])); Thread.Sleep(100); mouse_event(2, 0, 0, 0, IntPtr.Zero); Thread.Sleep(40); mouse_event(4, 0, 0, 0, IntPtr.Zero); }
        else if (a[0] == "type") foreach (char c in a[1]) Key((byte)VkKeyScan(c));
        else if (a[0] == "enter") Key(13);
        else if (a[0] == "picture") { var s = Screen.PrimaryScreen.Bounds; using (var b = new Bitmap(s.Width, s.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(0, 0, 0, 0, s.Size); b.Save(a[1]); } }
        else return 2;
        return 0;
    }
}
