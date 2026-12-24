Option Explicit
Dim objWMI, colProcs, objShell, fso, repoDir, nodeExe, cmd

Set objWMI = GetObject("winmgmts:\\.\root\cimv2")
Set colProcs = objWMI.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE Name = 'node.exe' AND CommandLine LIKE '%pt4-sync-agent.mjs%'")

' Si ya esta corriendo el sincronizador, salir sin hacer nada
If colProcs.Count > 0 Then
  WScript.Quit 0
End If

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
