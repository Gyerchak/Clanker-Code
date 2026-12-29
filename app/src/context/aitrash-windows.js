import { execFile } from "node:child_process"
import { win32 } from "node:path"
import { promisify } from "node:util"

const run = promisify(execFile)

// IFileOperation's WANTNUKEWARNING can offer permanent deletion. Instead
// request only ITransferSource::RecycleItem into FOLDERID_RecycleBinFolder.
// COM declarations follow ShObjIdl_core.h in vtable order through RecycleItem.
const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;

public static class AiTrash {
    [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItem {
        void BindToHandler(IntPtr context, ref Guid handler, ref Guid iid, out ITransferSource source);
        void GetParent(out IShellItem parent);
    }

    [ComImport, Guid("00ADB003-BDE9-45C6-8E29-D09F9353E108"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ITransferSource {
        void Advise(IntPtr sink, out uint cookie);
        void Unadvise(uint cookie);
        void SetProperties(IntPtr properties);
        void OpenItem(IShellItem item, uint flags, ref Guid iid, out IntPtr result);
        void MoveItem(IShellItem item, IShellItem dest, [MarshalAs(UnmanagedType.LPWStr)] string name,
                      uint flags, out IShellItem result);
        [PreserveSig] int RecycleItem(IShellItem item, IShellItem bin, uint flags, out IShellItem result);
    }

    [DllImport("shell32.dll", ExactSpelling=true, CharSet=CharSet.Unicode, PreserveSig=false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, out IShellItem item);
    [DllImport("shell32.dll", ExactSpelling=true, PreserveSig=false)]
    static extern void SHGetKnownFolderItem(ref Guid folder, uint flags, IntPtr user, ref Guid iid, out IShellItem item);

    public static void Recycle(string path) {
        if (new DriveInfo(Path.GetPathRoot(path)).DriveType != DriveType.Fixed)
            throw new IOException("Only local fixed drives support this operation.");
        for (string p = path; p != null; p = Path.GetDirectoryName(p)) {
            FileAttributes attrs = File.GetAttributes(p);
            if ((attrs & FileAttributes.ReparsePoint) != 0 || (p == path && (attrs & FileAttributes.Directory) != 0))
                throw new IOException("Expected an unlinked file.");
        }
        Guid binId = new Guid("B7534046-3ECB-4C18-BE4E-64CD4CB7D6AC");
        Guid handler = new Guid("D5E346A1-F753-4932-B403-4574800E2498");
        Guid iid = typeof(IShellItem).GUID, sourceId = typeof(ITransferSource).GUID;
        IShellItem item, parent, bin, recycled;
        ITransferSource source;
        SHGetKnownFolderItem(ref binId, 0, IntPtr.Zero, ref iid, out bin);
        SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out item);
        item.GetParent(out parent);
        parent.BindToHandler(IntPtr.Zero, ref handler, ref sourceId, out source);
        int status = source.RecycleItem(item, bin, 0, out recycled);
        Marshal.ThrowExceptionForHR(status);
        if (recycled == null || File.Exists(path)) throw new IOException("Recycle Bin move unconfirmed.");
    }
}
'@
[AiTrash]::Recycle($env:CLANKER_TRASH_FILE)
Write-Output 'RECYCLED'
`

export async function recycleWindows(file) {
  if (typeof file !== "string" || !/^[a-z]:\\./i.test(file) || win32.normalize(file) !== file ||
      file.slice(3).split("\\").some(part => !part || /[ .]$|[\x00-\x1f<>:"/|?*]/.test(part)))
    throw new Error("Expected an absolute local Windows file path.")
  if (process.platform !== "win32") throw new Error("The Windows Recycle Bin is unavailable.")
  const powershell = win32.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
  const { stdout } = await run(powershell, [
    "-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64"),
  ], {
    timeout: 20000, windowsHide: true, maxBuffer: 8192,
    env: { ...process.env, CLANKER_TRASH_FILE: file },
  })
  if (stdout.trim() !== "RECYCLED") throw new Error("Windows did not confirm the Recycle Bin move.")
}
