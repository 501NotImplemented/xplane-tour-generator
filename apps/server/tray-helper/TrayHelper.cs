// Tray icon helper of X-Plane Tour Generator (Windows).
//
// Node.js has no tray API, so the server starts this small GUI program as a
// child process and talks to it over standard input and output, one
// tab-separated command per line. The protocol is documented in
// apps/server/src/tray/tray-icon.ts (TrayProtocol); keep both in step.
//
// The helper owns no logic: it shows the icon and menu, reports clicks, and
// can bring a window to the foreground. When standard input closes (the server
// quit or crashed), it removes the icon and exits.
//
// Written for the C# 5 compiler that ships with the .NET Framework 4 in every
// Windows installation (C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe),
// so building it needs no SDK.

using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal static class TrayHelper
{
    private const char Separator = '\t';

    private static NotifyIcon icon;
    private static ToolStripMenuItem openItem;
    private static ToolStripMenuItem recordingItem;
    private static ToolStripMenuItem quitItem;
    private static Control uiThread;
    private static readonly object OutputLock = new object();

    [STAThread]
    private static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        // An invisible control with a window handle lets the reader thread
        // hand commands over to the UI thread (BeginInvoke).
        uiThread = new Control();
        IntPtr handle = uiThread.Handle;

        CreateIcon();
        Thread reader = new Thread(ReadCommands);
        reader.IsBackground = true;
        reader.Start();
        Send("ready");
        Application.Run();
    }

    private static void CreateIcon()
    {
        openItem = new ToolStripMenuItem("Open");
        openItem.Font = new Font(openItem.Font, FontStyle.Bold);
        openItem.Click += delegate { Send("open"); };

        recordingItem = new ToolStripMenuItem("Recording");
        recordingItem.CheckOnClick = true;
        recordingItem.Click += delegate { Send("recording" + Separator + (recordingItem.Checked ? "on" : "off")); };

        quitItem = new ToolStripMenuItem("Quit");
        quitItem.Click += delegate { Send("quit"); };

        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add(openItem);
        menu.Items.Add(recordingItem);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(quitItem);

        icon = new NotifyIcon();
        icon.Icon = LoadIcon();
        icon.Text = "X-Plane Tour Generator";
        icon.ContextMenuStrip = menu;
        icon.DoubleClick += delegate { Send("open"); };
        icon.Visible = true;
    }

    private static Icon LoadIcon()
    {
        // The icon is embedded as a resource when the build provides one.
        Stream stream = typeof(TrayHelper).Assembly.GetManifestResourceStream("app.ico");
        return stream != null ? new Icon(stream) : SystemIcons.Application;
    }

    private static void ReadCommands()
    {
        StreamReader input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        string line;
        while ((line = input.ReadLine()) != null)
        {
            string[] fields = line.Split(Separator);
            uiThread.BeginInvoke((MethodInvoker)delegate { Apply(fields); });
        }
        uiThread.BeginInvoke((MethodInvoker)delegate { Exit(); });
    }

    private static void Apply(string[] fields)
    {
        switch (fields[0])
        {
            case "labels":
                if (fields.Length < 5) return;
                openItem.Text = fields[1];
                recordingItem.Text = fields[2];
                quitItem.Text = fields[3];
                // NotifyIcon.Text is limited to 63 characters.
                icon.Text = fields[4].Length > 63 ? fields[4].Substring(0, 63) : fields[4];
                break;
            case "recording":
                if (fields.Length < 2) return;
                recordingItem.Checked = fields[1] == "on";
                break;
            case "focus":
                if (fields.Length < 2) return;
                WindowFocus.BringToFront(fields[1]);
                break;
            case "exit":
                Exit();
                break;
        }
    }

    private static void Exit()
    {
        if (icon != null)
        {
            icon.Visible = false;
            icon.Dispose();
            icon = null;
        }
        Application.Exit();
    }

    private static void Send(string message)
    {
        lock (OutputLock)
        {
            Console.Out.WriteLine(message);
            Console.Out.Flush();
        }
    }
}

// Brings the top-level window with this exact title to the foreground.
// One FindWindow call, no walk over other programs' windows, and no
// attaching to another thread's input: Windows hands over the foreground
// when the user has just clicked this helper (its tray icon or menu);
// otherwise it flashes the window's taskbar button instead, which is enough.
internal static class WindowFocus
{
    private const int RestoreCommand = 9;

    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindow(string className, string title);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);

    public static void BringToFront(string title)
    {
        IntPtr found = FindWindow(null, title);
        if (found == IntPtr.Zero) return;
        if (IsIconic(found)) ShowWindow(found, RestoreCommand);
        SetForegroundWindow(found);
    }
}
