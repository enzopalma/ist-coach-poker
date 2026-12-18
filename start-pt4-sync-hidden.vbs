Option Explicit
Dim objShell, fso, repoDir, nodeExe, cmd
Set objShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

repoDir = fso.GetParentFolderName(WScript.ScriptFullName)
nodeExe = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
  nodeExe = "node"
End If

objShell.CurrentDirectory = repoDir
cmd = "cmd.exe /c """"" & nodeExe & """ pt4-sync-agent.mjs --watch --interval=30 >> pt4-sync.log 2>&1"""
objShell.Run cmd, 0, False
