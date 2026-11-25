# Instala o coletor do IQT neste computador (Windows): guarda o token do GitHub
# criptografado, baixa o script e agenda a execução diária.
#
# Uso (no PowerShell):
#   irm https://raw.githubusercontent.com/mandatogvpd/painel-transportes-rio/main/infra/coletor-iqt/instalar.ps1 | iex
#
# Detalhes e passo a passo (inclusive como criar o token): infra/coletor-iqt/LEIA-ME.md

function Save-TokenCriptografado([string]$Token, [string]$Pasta) {
    $ErrorActionPreference = 'Stop'
    # Criptografia do Windows (DPAPI): só este usuário, neste computador, consegue ler.
    $guardado = ConvertTo-SecureString $Token -AsPlainText -Force
    ConvertFrom-SecureString $guardado | Set-Content -LiteralPath (Join-Path $Pasta 'token.dat') -Encoding ASCII
}

function Register-TarefaDoColetor([string]$Script, [string]$Nome) {
    $acao = New-ScheduledTaskAction -Execute 'powershell.exe' `
        -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $Script)
    $gatilho = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At '09:07'
    $config = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable `
        -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    Register-ScheduledTask -TaskName $Nome -Action $acao -Trigger $gatilho -Settings $config -Force `
        -Description 'Baixa os relatórios do IQT do site da SMTR e envia ao repositório do painel.' | Out-Null
}

function Install-ColetorIQT {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    $repo = 'mandatogvpd/painel-transportes-rio'
    $origem = "https://raw.githubusercontent.com/$repo/main/infra/coletor-iqt"
    $nomeTarefa = 'Painel de Transportes - coletor do IQT'

    try {
        if ($env:OS -ne 'Windows_NT') { throw 'Este instalador é só para Windows.' }
        if ($PSVersionTable.PSVersion.Major -lt 5) { throw 'Precisa do PowerShell 5 ou mais novo (Windows 10 ou 11).' }
        try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
        try { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials } catch { }

        $pasta = Join-Path $env:LOCALAPPDATA 'PainelTransportes'
        $script = Join-Path $pasta 'coletar-iqt.ps1'
        New-Item -ItemType Directory -Force -Path $pasta | Out-Null

        Write-Host ''
        Write-Host 'Coletor do IQT - Painel de Transportes do Rio' -ForegroundColor Cyan
        Write-Host ''

        Write-Host '1/4 Baixando o coletor...'
        Invoke-WebRequest -Uri "$origem/coletar-iqt.ps1" -OutFile $script -UseBasicParsing

        Write-Host '2/4 Token do GitHub.'
        Write-Host '    Cole o token (começa com github_pat_) e tecle Enter. Ele não aparece na tela.'
        $seguro = Read-Host -Prompt '    Token' -AsSecureString
        $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
        try { $token = ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)).Trim() }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
        if (-not $token) { throw 'Nenhum token informado.' }

        try {
            $resposta = Invoke-WebRequest -Uri "https://api.github.com/repos/$repo" -UseBasicParsing `
                -UserAgent 'PainelTransportesRio-instalador' `
                -Headers @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json' }
        } catch {
            throw 'O GitHub recusou o token. Confira se copiou o token inteiro, se ele não expirou e se a organização aprovou o uso (ver LEIA-ME).'
        }
        $info = $resposta.Content | ConvertFrom-Json
        if (-not $info.permissions.push) {
            throw "O token não tem permissão de escrita no repositório $repo. Ele precisa de 'Contents: Read and write' só nesse repositório."
        }
        Save-TokenCriptografado $token $pasta
        $token = $null

        Write-Host '3/4 Agendando a execução diária...'
        Register-TarefaDoColetor $script $nomeTarefa

        Write-Host '4/4 Primeira coleta agora (pode levar alguns minutos)...'
        Write-Host ''
        # Se o instalador foi aberto no PowerShell 7, o Windows PowerShell 5.1 herdaria os módulos
        # dele e perderia comandos básicos: por isso o PSModulePath é limpo só para esta execução.
        $modulosAntes = $env:PSModulePath
        try {
            Remove-Item Env:PSModulePath -ErrorAction SilentlyContinue
            & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $script
            $codigo = $LASTEXITCODE
        } finally {
            $env:PSModulePath = $modulosAntes
        }
        Write-Host ''
        if ($codigo -eq 0) {
            Write-Host 'Pronto! O coletor roda toda segunda as 9h07 (ou assim que o computador for ligado).' -ForegroundColor Green
        } else {
            Write-Host "A primeira coleta terminou com problema (código $codigo). Veja o registro: $pasta\coletor.log" -ForegroundColor Yellow
            Write-Host 'Se precisar de ajuda, envie as últimas linhas desse arquivo (não tem senha nele).'
        }
    } catch {
        Write-Host ''
        Write-Host "Não deu certo: $($_.Exception.Message)" -ForegroundColor Red
    }
}

# Os testes automáticos só carregam as funções acima (PAINEL_NAO_EXECUTAR=1).
if (-not $env:PAINEL_NAO_EXECUTAR) { Install-ColetorIQT }
