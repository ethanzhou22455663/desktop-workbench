param([switch]$Staging)

$ErrorActionPreference = 'Stop'
$workbench = $PSScriptRoot
$version = '1.0.4402.50'
$packages = Join-Path $workbench 'packages'
$package = Join-Path $packages "microsoft.web.webview2.$version.nupkg"
if (-not (Test-Path -LiteralPath $package)) {
    $null = New-Item -ItemType Directory -Path $packages -Force
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    $download = "$package.download"
    Invoke-WebRequest -Uri $url -OutFile $download
    Move-Item -LiteralPath $download -Destination $package
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($package)
try {
    $entries = @(
        'lib/net462/Microsoft.Web.WebView2.Core.dll'
        'lib/net462/Microsoft.Web.WebView2.Wpf.dll'
        'runtimes/win-x64/native/WebView2Loader.dll'
    )
    foreach ($path in $entries) {
        $entry = $archive.GetEntry($path)
        if ($null -eq $entry) { throw "Missing WebView2 package entry $path" }
        $target = Join-Path $workbench $entry.Name
        if (Test-Path -LiteralPath $target) {
            $sourceStream = $entry.Open()
            try {
                $packageHash = (Get-FileHash -InputStream $sourceStream).Hash
            } finally {
                $sourceStream.Dispose()
            }
            if ((Get-FileHash -LiteralPath $target).Hash -eq $packageHash) { continue }
        }
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
    }
} finally {
    $archive.Dispose()
}

$compiler = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$core = Join-Path $workbench 'Microsoft.Web.WebView2.Core.dll'
$wpf = Join-Path $workbench 'Microsoft.Web.WebView2.Wpf.dll'
$frameworkWpf = Join-Path (Split-Path -Parent $compiler) 'WPF'
$presentationFramework = Join-Path $frameworkWpf 'PresentationFramework.dll'
$presentationCore = Join-Path $frameworkWpf 'PresentationCore.dll'
$windowsBase = Join-Path $frameworkWpf 'WindowsBase.dll'
$source = Join-Path $workbench 'Workbench.cs'
$outputName = if ($Staging) { 'Workbench-Update.exe' } else { 'Workbench.exe' }
$output = Join-Path $workbench $outputName
& $compiler /nologo /warnaserror+ /platform:x64 /target:winexe "/out:$output" /reference:System.Drawing.dll /reference:System.Xaml.dll /reference:System.Web.Extensions.dll "/reference:$presentationFramework" "/reference:$presentationCore" "/reference:$windowsBase" "/reference:$core" "/reference:$wpf" $source
if ($LASTEXITCODE -ne 0) { throw "Workbench compiler exited with $LASTEXITCODE" }
