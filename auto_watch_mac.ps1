# WaitForDriveH: الانتظار حتى يجهز القرص H عند إقلاع الجهاز
while (-not (Test-Path "H:\Amine-H-Ayoub")) { Start-Sleep -Seconds 3 }
$Source = "H:\Amine-H-Ayoub"
$MacUser = "mrf"
$MacHost = "192.168.0.77"
$MacPath = "/Volumes/macos/Amine-H-Ayoub"
$IgnorePattern = '\\(node_modules|target|\.git|dist|gen|\.vs|\.idea)(\\|$)'

$watcher = New-Object System.IO.FileSystemWatcher
$watcher.Path = $Source
$watcher.IncludeSubdirectories = $true
$watcher.EnableRaisingEvents = $true

$pendingFiles = @{}
$script:ignoreEvents = $false

$onChange = {
    if ($script:ignoreEvents) { return }
    $path = $Event.SourceEventArgs.FullPath
    if ($path -notmatch $IgnorePattern -and (Test-Path $path -PathType Leaf)) {
        $script:pendingFiles[$path] = $true
    }
}

Register-ObjectEvent $watcher "Changed" -Action $onChange | Out-Null
Register-ObjectEvent $watcher "Created" -Action $onChange | Out-Null
Register-ObjectEvent $watcher "Renamed" -Action $onChange | Out-Null

# إنشاء علامة زمنية على الماك لمراقبة التعديلات الجديدة هناك
ssh -o BatchMode=yes -o ConnectTimeout=3 "$MacUser@$MacHost" "touch /tmp/.win_pull_stamp" 2>$null

Write-Host "المزامنة التلقائية في الاتجاهين (Windows <-> Mac) تعمل الآن بدون صلاحيات مسؤول!" -ForegroundColor Green

while ($true) {
    Start-Sleep -Milliseconds 1500

    # 1. إرسال تعديلات Windows -> Mac
    if ($pendingFiles.Count -gt 0) {
        $filesToSend = $pendingFiles.Keys | ForEach-Object { $_ }
        $pendingFiles.Clear()

        $relPaths = @()
        foreach ($f in $filesToSend) {
            if (Test-Path $f -PathType Leaf) {
                $relPaths += $f.Substring($Source.Length + 1) -replace '\\', '/'
            }
        }

        if ($relPaths.Count -gt 0) {
            $TempTar = "$env:TEMP\win_to_mac.tar"
            Push-Location $Source
            tar -cf $TempTar $relPaths 2>$null
            Pop-Location

            if (Test-Path $TempTar) {
                type $TempTar | ssh -o BatchMode=yes -o ConnectTimeout=3 "$MacUser@$MacHost" "tar -xf - -C '$MacPath' && touch /tmp/.win_pull_stamp" 2>$null
                if ($LASTEXITCODE -eq 0) {
                    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Windows -> Mac: $($relPaths -join ', ')" -ForegroundColor Cyan
                }
                Remove-Item $TempTar -Force -ErrorAction SilentlyContinue
            }
        }
    }

    # 2. سحب تعديلات Mac -> Windows تلقائياً
    $TempPull = "$env:TEMP\mac_to_win.tar"
    if (Test-Path $TempPull) { Remove-Item $TempPull -Force }

    $remoteCmd = "cd '$MacPath' && [ -f /tmp/.win_pull_stamp ] && FILES=`$(find . -type f -newer /tmp/.win_pull_stamp ! -path './node_modules/*' ! -path './src-tauri/target/*' ! -path './.git/*' ! -path './dist/*' ! -path './src-tauri/gen/*' ! -name '.DS_Store') && if [ -n `"`$FILES`" ]; then touch /tmp/.win_pull_stamp && echo `"`$FILES`" | tar -cf - -T -; fi"
    ssh -o BatchMode=yes -o ConnectTimeout=3 "$MacUser@$MacHost" $remoteCmd > $TempPull 2>$null

    if ((Test-Path $TempPull) -and ((Get-Item $TempPull).Length -gt 0)) {
        $script:ignoreEvents = $true
        tar -xf $TempPull -C $Source 2>$null
        Start-Sleep -Milliseconds 400
        $pendingFiles.Clear()
        $script:ignoreEvents = $false
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Mac -> Windows: تم استلام التعديلات من الماك!" -ForegroundColor Yellow
    }
    Remove-Item $TempPull -Force -ErrorAction SilentlyContinue
}

