import { describe, expect, it } from 'vitest';
import { PathKind, PathPickerEnv, planPathPicker } from '../path-picker';

describe('the path picker', () => {
  it('asks Windows PowerShell for a file or a folder, the values outside the script', () => {
    const file = planPathPicker({
      kind: PathKind.file,
      title: "Pilot's logbook; $(rm -r)",
      initial: 'D:\\Backup\\X-Plane Pilot.txt',
      filter: 'Logbook|*.txt',
    });
    expect(file.command).toBe('powershell.exe');
    expect(file.args).toContain('-STA');
    const script = file.args.at(-1) ?? '';
    expect(script).toContain('OpenFileDialog');
    expect(script).not.toContain('rm -r');
    expect(script).not.toContain('Backup');
    expect(file.env[PathPickerEnv.title]).toBe("Pilot's logbook; $(rm -r)");
    expect(file.env[PathPickerEnv.initial]).toBe('D:\\Backup\\X-Plane Pilot.txt');

    const folder = planPathPicker({ kind: PathKind.folder, title: 'Profiles', initial: null });
    expect(folder.args.at(-1)).toContain('FolderBrowserDialog');
    expect(folder.env[PathPickerEnv.initial]).toBe('');
    expect(folder.env[PathPickerEnv.filter]).toBe('');
  });
});
