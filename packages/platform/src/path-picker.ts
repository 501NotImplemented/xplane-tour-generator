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
} as const;

export const PathPickerLimit = {
  /** The pilot may leave the dialog open a while (15 minutes); then it is given up. */
  timeoutMs: 900_000,
} as const;

const Prelude = [
  'Add-Type -AssemblyName System.Windows.Forms',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$owner = New-Object System.Windows.Forms.Form',
  '$owner.TopMost = $true',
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
].join('; ');

const FolderScript = [
  ...Prelude,
  '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
  `$dialog.Description = $env:${PathPickerEnv.title}`,
  '$dialog.ShowNewFolderButton = $false',
  'if ($initial -and (Test-Path -LiteralPath $initial -PathType Container)) { $dialog.SelectedPath = $initial }',
  "if ($dialog.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($dialog.SelectedPath) }",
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
