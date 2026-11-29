Option Explicit
Dim svc, guards, guard, services, i, hvci, hvciValue
On Error Resume Next
Set svc = GetObject("winmgmts:\\.\root\Microsoft\Windows\DeviceGuard")
If Err.Number <> 0 Then WScript.Quit 2
Set guards = svc.ExecQuery("SELECT VirtualizationBasedSecurityStatus, SecurityServicesRunning FROM Win32_DeviceGuard")
If Err.Number <> 0 Then WScript.Quit 3
For Each guard In guards
  services = guard.SecurityServicesRunning
  hvci = False
  If Not IsNull(services) Then
    For i = 0 To UBound(services)
      If services(i) = 2 Then hvci = True
    Next
  End If
  If hvci Then hvciValue = 1 Else hvciValue = 0
  WScript.Echo guard.VirtualizationBasedSecurityStatus & "," & hvciValue
  Exit For
Next
