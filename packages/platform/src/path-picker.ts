/**
 * The Windows dialog to pick a file or a folder, for settings that take a
 * path: the page in the browser cannot see where a file is, the server
 * on the same computer can ask. Windows PowerShell shows the dialog in
 * front of every window and prints the path picked; the title and the
 * starting place go in as environment variables, never into the script.
 */
import { spawn } from 'node:child_process';

export const PathKind = {
  file: 'file',
  folder: 'folder',
} as const;
export type PathKind = (typeof PathKind)[keyof typeof PathKind];

export interface PathPickerRequest {
  readonly kind: PathKind;
  /** The dialog's title. */
  readonly title: string;
  /** Where it opens: a folder, or a file whose folder is used. */
  readonly initial: string | null;
  /** File types offered, as Windows Forms writes them ("Logbook|*.txt"). */
  readonly filter?: string;
}

export const PathPickerEnv = {
  title: 'XTOUR_PICK_TITLE',
  initial: 'XTOUR_PICK_INITIAL',
  filter: 'XTOUR_PICK_FILTER',
  native: 'XTOUR_PICK_NATIVE',
} as const;

/**
 * The Windows calls that put the dialog on top, compiled by PowerShell:
 * each visible dialog window (#32770) of the process goes topmost and to
 * the foreground, checked every tick while the dialog is open, since
 * Windows may take it off the top again. Raise() answers how many it found.
 */
const NativeFront = `
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
namespace XTourPicker {
  public static class Front {
    private delegate bool Each(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Each each, IntPtr data);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    /** The window the pilot clicked in: the app's. */
    public static IntPtr Clicked() { return GetForegroundWindow(); }
    private const int ExStyle = -20;
    private const int TopMost = 0x8;
    public static int Raise() {
      uint self = (uint)Process.GetCurrentProcess().Id;
      int found = 0;
      EnumWindows((window, data) => {
        uint process;
        GetWindowThreadProcessId(window, out process);
        if (process != self || !IsWindowVisible(window)) return true;
        var name = new StringBuilder(64);
        GetClassName(window, name, 64);
        if (name.ToString() != "#32770") return true;
        // Put on top again whenever it has lost it; brought forward the first time.
        if ((GetWindowLong(window, ExStyle) & TopMost) == 0) {
          SetWindowPos(window, new IntPtr(-1), 0, 0, 0, 0, 0x43);
          if (found == 0) SetForegroundWindow(window);
        }
        found += 1;
        return true;
      }, IntPtr.Zero);
      return found;
    }
  }
}
`;

export const PathPickerLimit = {
  /** The pilot may leave the dialog open a while (15 minutes); then it is given up. */
  timeoutMs: 900_000,
} as const;

const Prelude = [
  'Add-Type -AssemblyName System.Windows.Forms',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  `Add-Type -TypeDefinition $env:${PathPickerEnv.native}`,
  // The dialog belongs to the window the pilot clicked in (the app's): an
  // owned window always stays above its owner, so it cannot open behind it.
  // Without one, an invisible owner kept on top stands in.
  '$clicked = [XTourPicker.Front]::Clicked()',
  'if ($clicked -ne [IntPtr]::Zero) { $owner = New-Object System.Windows.Forms.NativeWindow; $owner.AssignHandle($clicked) } ' +
    "else { $owner = New-Object System.Windows.Forms.Form; $owner.FormBorderStyle = 'None'; $owner.ShowInTaskbar = $false; " +
    '$owner.Opacity = 0; $owner.TopMost = $true; $owner.Show() }',
  // The dialog itself goes on top once it is open: every dialog window of
  // this process is put above all others, the browser's included.
  '$timer = New-Object System.Windows.Forms.Timer',
  '$timer.Interval = 100',
  '$timer.add_Tick({ [void][XTourPicker.Front]::Raise() })',
  '$timer.Start()',
  `$initial = $env:${PathPickerEnv.initial}`,
  'if ($initial -and (Test-Path -LiteralPath $initial -PathType Leaf)) { $initial = Split-Path -LiteralPath $initial }',
];

const FileScript = [
  ...Prelude,
  '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
  `$dialog.Title = $env:${PathPickerEnv.title}`,
  `if ($env:${PathPickerEnv.filter}) { $dialog.Filter = $env:${PathPickerEnv.filter} }`,
  'if ($initial -and (Test-Path -LiteralPath $initial -PathType Container)) { $dialog.InitialDirectory = $initial }',
  "if ($dialog.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($dialog.FileName) }",
  'if ($owner -is [System.Windows.Forms.NativeWindow]) { $owner.ReleaseHandle() } else { $owner.Close() }',
].join('; ');

const FolderScript = [
  ...Prelude,
  '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
  `$dialog.Description = $env:${PathPickerEnv.title}`,
  '$dialog.ShowNewFolderButton = $false',
  'if ($initial -and (Test-Path -LiteralPath $initial -PathType Container)) { $dialog.SelectedPath = $initial }',
  "if ($dialog.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($dialog.SelectedPath) }",
  'if ($owner -is [System.Windows.Forms.NativeWindow]) { $owner.ReleaseHandle() } else { $owner.Close() }',
].join('; ');

export function planPathPicker(request: PathPickerRequest): {
  command: string;
  args: string[];
  env: Record<string, string>;
} {
  return {
    command: 'powershell.exe',
    args: [
      '-NoProfile',
      '-NonInteractive',
      '-STA',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      request.kind === PathKind.file ? FileScript : FolderScript,
    ],
    env: {
      [PathPickerEnv.title]: request.title,
      [PathPickerEnv.initial]: request.initial ?? '',
      [PathPickerEnv.filter]: request.filter ?? '',
      [PathPickerEnv.native]: NativeFront,
    },
  };
}

/** The path picked, or null when the dialog was closed without one. */
export function pickPath(
  request: PathPickerRequest,
  timeoutMs: number = PathPickerLimit.timeoutMs,
): Promise<string | null> {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('Picking a path is offered on Windows only.'));
  }
  const plan = planPathPicker(request);
  return new Promise((resolve, reject) => {
    const child = spawn(plan.command, plan.args, {
      env: { ...process.env, ...plan.env },
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    const timer = setTimeout(() => {
      child.kill();
      resolve(null);
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', () => {
      clearTimeout(timer);
      const picked = Buffer.concat(chunks).toString('utf8').trim();
      resolve(picked === '' ? null : picked);
    });
  });
}
