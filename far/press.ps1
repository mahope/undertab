# Presses the stop button in the notification, as a user does, and says where it was. Tells what is on the screen if it never comes.
param([int]$Seconds = 12, [string]$Name = "Stop this")
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [Windows.Automation.AutomationElement]; $all = [Windows.Automation.Condition]::TrueCondition
$is = New-Object Windows.Automation.AndCondition (New-Object Windows.Automation.PropertyCondition $A::NameProperty, $Name), (New-Object Windows.Automation.PropertyCondition $A::ControlTypeProperty, ([Windows.Automation.ControlType]::Button))
"ready"
$seen = @{}; $since = Get-Date
while (((Get-Date) - $since).TotalSeconds -lt $Seconds) {
    $top = @(); try { $top = @($A::RootElement.FindAll("Children", $all)) } catch { }
    foreach ($w in $top) {
        try {
            $what = "$($w.Current.ClassName) | $($w.Current.Name)"; if (-not $seen[$what]) { $seen[$what] = [int]((Get-Date) - $since).TotalMilliseconds }
            $b = $w.FindFirst("Descendants", $is)
            if ($b) { $b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); "pressed in: $what"; exit 0 }
        } catch { }
    }
    Start-Sleep -Milliseconds 50
}
"never came"; $seen.GetEnumerator() | ForEach-Object { "saw $($_.Value) ms: $($_.Key)" }
exit 1
