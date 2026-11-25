#Requires -Version 5.1
<#
Coletor do IQT: baixa os relatorios do IQT (PDF) do site da SMTR e envia ao repositorio
mandatogvpd/painel-transportes-rio.

Por que existe: o site da SMTR recusa downloads feitos de servidores (como os do GitHub).
Este script roda em um computador do gabinete, que o site aceita, e entrega os PDFs ao
repositorio. O resto (ler os PDFs, conferir, atualizar o painel) continua automatico no GitHub.
Os PDFs vem da pagina publica do IQT (SiteBase/indicequalidadesppo/). Relatorios de resultado vao
para dados/fontes/iqt/; os demais PDFs da pagina (nota tecnica, tabelas) vao para
dados/fontes/iqt/complementares/ e o painel nao os le.

O que ele envia ao repositorio: os PDFs (identicos aos do site), dados/fontes/iqt/origem.json
(de onde veio cada PDF, quando e o hash SHA-256) e dados/fontes/coletor.json (sinal de vida,
para o robo avisar se o coletor parar). Nada mais.

Seguranca: o token do GitHub fica criptografado neste computador (so o usuario que instalou
consegue le-lo) e vale so para o repositorio do painel.

Este arquivo usa apenas caracteres ASCII de proposito (o PowerShell 5.1 le arquivos sem BOM
como ANSI). Nao salve com acentos.
#>
[CmdletBinding()]
param(
    [string]$Repo = 'mandatogvpd/painel-transportes-rio',
    [string]$Ramo = 'main',
    [string]$SiteBase = 'https://transportes.prefeitura.rio',
    [string]$ApiBase = 'https://api.github.com',
    [string]$RawBase = 'https://raw.githubusercontent.com',
    [string]$Pasta = '',
    [switch]$SoVerificar
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$VersaoScript = '1.1'
$PaginaIQT = "$SiteBase/indicequalidadesppo/"
$UserAgent = 'Mozilla/5.0 (compatible; PainelTransportesRio/0.1; +https://github.com/mandatogvpd/painel-transportes-rio)'

try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
# Redes com proxy que pede autenticacao do Windows:
try { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials } catch { }

if (-not $Pasta) {
    if ($env:LOCALAPPDATA) { $Pasta = Join-Path $env:LOCALAPPDATA 'PainelTransportes' }
    else { $Pasta = Join-Path $HOME '.painel-transportes' }
}
New-Item -ItemType Directory -Force -Path $Pasta | Out-Null
$ArquivoLog = Join-Path $Pasta 'coletor.log'
$ArquivoToken = Join-Path $Pasta 'token.dat'

# ---------------------------------------------------------------- utilidades

function Write-Log([string]$Mensagem) {
    $linha = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Mensagem
    Write-Host $linha
    try { Add-Content -LiteralPath $ArquivoLog -Value $linha -Encoding UTF8 } catch { }
}

function Get-StatusDoErro($Erro) {
    try { return [int]$Erro.Exception.Response.StatusCode } catch { return 0 }
}

function Get-Token {
    if ($env:PAINEL_TOKEN) { return $env:PAINEL_TOKEN }   # usado nos testes
    if (-not (Test-Path -LiteralPath $ArquivoToken)) {
        throw 'Token nao encontrado neste computador. Rode de novo o instalador (instalar.ps1).'
    }
    $texto = (Get-Content -LiteralPath $ArquivoToken -Raw).Trim()
    $seguro = ConvertTo-SecureString $texto
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function Invoke-GitHub([string]$Metodo, [string]$Caminho, $Corpo = $null) {
    $cabecalhos = @{
        'Authorization'        = "Bearer $script:Token"
        'Accept'               = 'application/vnd.github+json'
        'X-GitHub-Api-Version' = '2022-11-28'
    }
    $parametros = @{
        Uri             = ($ApiBase + $Caminho)
        Method          = $Metodo
        Headers         = $cabecalhos
        UserAgent       = $UserAgent
        UseBasicParsing = $true
    }
    if ($null -ne $Corpo) {
        $json = $Corpo | ConvertTo-Json -Depth 6 -Compress
        $parametros['Body'] = [Text.Encoding]::UTF8.GetBytes($json)
        $parametros['ContentType'] = 'application/json; charset=utf-8'
    }
    return Invoke-WebRequest @parametros
}

function Get-ArquivoRepo([string]$Caminho) {
    # Devolve o objeto da API de conteudo (com sha) ou $null se o arquivo nao existe.
    try {
        $r = Invoke-GitHub 'GET' "/repos/$Repo/contents/${Caminho}?ref=$Ramo"
        return ($r.Content | ConvertFrom-Json)
    } catch {
        if ((Get-StatusDoErro $_) -eq 404) { return $null }
        throw
    }
}

function Send-ArquivoRepo([string]$Caminho, [byte[]]$Bytes, [string]$Mensagem, [string]$ShaAtual) {
    $corpo = @{ message = $Mensagem; content = [Convert]::ToBase64String($Bytes); branch = $Ramo }
    if ($ShaAtual) { $corpo['sha'] = $ShaAtual }
    Invoke-GitHub 'PUT' "/repos/$Repo/contents/$Caminho" $corpo | Out-Null
}

function ConvertFrom-ConteudoBase64($Arquivo) {
    $texto = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($Arquivo.content -replace '\s', '')))
    return ($texto | ConvertFrom-Json)
}

# Mesmo nome que o robo (Python) daria ao arquivo: sem acentos, so letras, numeros, . _ -
function Get-NomeArquivo([string]$Url) {
    $folha = [Uri]::UnescapeDataString(([Uri]$Url).Segments[-1])
    $decomposto = $folha.Normalize([Text.NormalizationForm]::FormD)
    $sb = New-Object Text.StringBuilder
    foreach ($c in $decomposto.ToCharArray()) {
        if ([Globalization.CharUnicodeInfo]::GetUnicodeCategory($c) -ne [Globalization.UnicodeCategory]::NonSpacingMark) {
            [void]$sb.Append($c)
        }
    }
    $ascii = $sb.ToString() -creplace '[^\x00-\x7F]', ''
    return ($ascii -creplace '[^A-Za-z0-9._-]+', '-')
}

# So os relatorios de RESULTADO do IQT (nao a nota tecnica de metodologia nem outros PDFs).
function Test-RelatorioIQT([string]$Url) {
    $nome = (Get-NomeArquivo $Url).ToLowerInvariant()
    return ($nome.EndsWith('.pdf') -and ($nome -like '*resultado*') -and ($nome -like '*sppo*') -and
        ($nome -match '(^|[^0-9])[1-4]t[_-]?20\d{2}'))
}

function Get-UrlsConhecidas {
    $lista = @()
    try {
        $r = Invoke-WebRequest -Uri "$RawBase/$Repo/$Ramo/dados/fontes/iqt/urls.txt" -UserAgent $UserAgent -UseBasicParsing
        if ($r.Content -is [byte[]]) { $texto = [Text.Encoding]::UTF8.GetString($r.Content) } else { $texto = [string]$r.Content }
        foreach ($linha in ($texto -split "`n")) {
            $l = $linha.Trim()
            if ($l -and -not $l.StartsWith('#')) { $lista += $l }
        }
    } catch {
        Write-Log "Aviso: nao consegui ler urls.txt do repositorio: $($_.Exception.Message)"
    }
    return $lista
}

function Get-PdfsDaPagina {
    # Le a pagina publica do IQT e devolve todos os links de PDF (a API do WordPress do site da
    # SMTR responde 401, entao nao e usada). Os relatorios de resultado sao separados dos demais
    # (nota tecnica, tabelas...) em quem chama.
    $achadas = @()
    try {
        $r = Invoke-WebRequest -Uri $PaginaIQT -UserAgent $UserAgent -UseBasicParsing
        if ($r.Content -is [byte[]]) { $html = [Text.Encoding]::UTF8.GetString($r.Content) } else { $html = [string]$r.Content }
        $base = [Uri]$PaginaIQT
        foreach ($m in [regex]::Matches($html, '(?i)href\s*=\s*["'']([^"'']+?\.pdf[^"'']*)["'']')) {
            $href = [Net.WebUtility]::HtmlDecode($m.Groups[1].Value)
            try { $achadas += (New-Object Uri($base, $href)).AbsoluteUri } catch { }
        }
    } catch {
        Write-Log "Aviso: nao consegui abrir a pagina do IQT ($PaginaIQT): $($_.Exception.Message)"
    }
    return @($achadas | Select-Object -Unique)
}

# SHA-256 em .NET puro (nao depende de modulos do PowerShell, que variam entre 5.1 e 7).
function Get-Sha256([byte[]]$Bytes) {
    $algoritmo = [Security.Cryptography.SHA256]::Create()
    try { $resumo = $algoritmo.ComputeHash($Bytes) } finally { $algoritmo.Dispose() }
    return (($resumo | ForEach-Object { $_.ToString('x2') }) -join '')
}

function Save-Pdf([string]$Url, [string]$Destino, [int]$MinimoBytes) {
    Invoke-WebRequest -Uri $Url -OutFile $Destino -UserAgent $UserAgent -UseBasicParsing
    $bytes = [IO.File]::ReadAllBytes($Destino)
    $inicio = [Text.Encoding]::ASCII.GetString($bytes, 0, [Math]::Min(5, $bytes.Length))
    if ($inicio -ne '%PDF-') {
        $trecho = [Text.Encoding]::UTF8.GetString($bytes, 0, [Math]::Min(600, $bytes.Length))
        $titulo = 'sem titulo'
        if ($trecho -match '<title[^>]*>(.*?)</title>') { $titulo = $Matches[1].Trim() }
        throw "o site nao entregou um PDF (pagina recebida: '$titulo'). Este computador pode estar sendo bloqueado."
    }
    if ($bytes.Length -lt $MinimoBytes) { throw "arquivo pequeno demais para ser um PDF de verdade ($($bytes.Length) bytes)" }
    return $true
}

# ---------------------------------------------------------------- execucao

try {
    if ((Test-Path -LiteralPath $ArquivoLog) -and ((Get-Item -LiteralPath $ArquivoLog).Length -gt 512KB)) {
        $ultimas = Get-Content -LiteralPath $ArquivoLog -Tail 300
        Set-Content -LiteralPath $ArquivoLog -Value $ultimas -Encoding UTF8
    }
    Write-Log "Coletor do IQT v$VersaoScript iniciado (repositorio $Repo)."

    $script:Token = Get-Token

    # Confere o token e a permissao de escrita antes de qualquer coisa.
    try {
        $resposta = Invoke-GitHub 'GET' "/repos/$Repo"
    } catch {
        $status = Get-StatusDoErro $_
        if ($status -eq 401 -or $status -eq 403) {
            throw "O GitHub recusou o token (codigo $status): ele expirou ou foi revogado. Crie um novo e rode o instalador de novo."
        }
        throw
    }
    $infoRepo = $resposta.Content | ConvertFrom-Json
    if (-not $infoRepo.permissions.push) {
        throw "O token nao tem permissao de escrita em $Repo (precisa de 'Contents: Read and write')."
    }
    $expiracao = $null
    $valorExpiracao = $null
    foreach ($nomeCabecalho in $resposta.Headers.Keys) {
        if ($nomeCabecalho -ieq 'github-authentication-token-expiration') {
            $valorExpiracao = $resposta.Headers[$nomeCabecalho]
            break
        }
    }
    if ($valorExpiracao -is [array]) { $valorExpiracao = $valorExpiracao[0] }
    if ($valorExpiracao -match '^\d{4}-\d{2}-\d{2}') {
        $expiracao = $Matches[0]
        Write-Log "O token vale ate $expiracao."
    }

    # O que ja esta no repositorio e o que existe para coletar.
    $existentes = @{}
    $listagem = Get-ArquivoRepo 'dados/fontes/iqt'
    foreach ($item in @($listagem)) { if ($item.name) { $existentes[[string]$item.name] = $true } }

    # Complementares: PDFs da pagina que nao sao relatorios de resultado (nota tecnica, tabelas).
    # Ficam em dados/fontes/iqt/complementares/ e o painel nao os le, mas todo PDF e guardado.
    $existentesComp = @{}
    $listagemComp = Get-ArquivoRepo 'dados/fontes/iqt/complementares'
    foreach ($item in @($listagemComp)) { if ($item.name) { $existentesComp[[string]$item.name] = $true } }

    $pagina = @(Get-PdfsDaPagina)
    $urls = @(@(Get-UrlsConhecidas) + @($pagina | Where-Object { Test-RelatorioIQT $_ }))
    $urls = @($urls | Select-Object -Unique)
    $complementares = @($pagina | Where-Object { -not (Test-RelatorioIQT $_) })

    $pendentes = @()
    foreach ($url in $urls) {
        $nome = Get-NomeArquivo $url
        if (-not $nome.ToLowerInvariant().EndsWith('.pdf')) { Write-Log "Ignorado (nao e PDF): $url"; continue }
        if ($existentes.ContainsKey($nome)) { continue }
        $pendentes += [pscustomobject]@{ Url = $url; Nome = $nome; Chave = $nome; Minimo = 51200 }
    }
    foreach ($url in $complementares) {
        $nome = Get-NomeArquivo $url
        if (-not $nome.ToLowerInvariant().EndsWith('.pdf')) { continue }
        if ($existentesComp.ContainsKey($nome)) { continue }
        $pendentes += [pscustomobject]@{ Url = $url; Nome = $nome; Chave = "complementares/$nome"; Minimo = 1024 }
    }
    $conhecidos = $urls.Count + $complementares.Count
    Write-Log ('PDFs conhecidos: {0} ({1} relatorios); ja no repositorio: {2}; a coletar: {3}.' -f $conhecidos, $urls.Count, ($conhecidos - $pendentes.Count), $pendentes.Count)

    $novos = 0
    $falhas = 0
    $entradas = @{}
    foreach ($p in $pendentes) {
        $tmp = Join-Path ([IO.Path]::GetTempPath()) ('iqt-' + [Guid]::NewGuid().ToString('N') + '.pdf')
        try {
            Write-Log "Baixando $($p.Chave) ..."
            Save-Pdf $p.Url $tmp $p.Minimo | Out-Null
            $bytes = [IO.File]::ReadAllBytes($tmp)
            $hash = Get-Sha256 $bytes
            if ($SoVerificar) {
                Write-Log "(somente verificacao) enviaria $($p.Chave): $($bytes.Length) bytes."
                continue
            }
            Send-ArquivoRepo "dados/fontes/iqt/$($p.Chave)" $bytes "Adiciona PDF do IQT: $($p.Chave) (coletado automaticamente)" $null
            Write-Log "Enviado: $($p.Chave) ($($bytes.Length) bytes, sha256 $hash)."
            $novos++
            $entradas[$p.Chave] = [ordered]@{
                url        = $p.Url
                baixado_em = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
                sha256     = $hash
                bytes      = $bytes.Length
            }
        } catch {
            $falhas++
            Write-Log "FALHA em $($p.Chave): $($_.Exception.Message)"
        } finally {
            Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
        }
    }

    # Registro de origem: de onde veio cada PDF, quando e o hash.
    if ($entradas.Count -gt 0) {
        try {
            $arquivoOrigem = Get-ArquivoRepo 'dados/fontes/iqt/origem.json'
            $todos = @{}
            $shaOrigem = $null
            if ($arquivoOrigem) {
                $shaOrigem = $arquivoOrigem.sha
                $anterior = ConvertFrom-ConteudoBase64 $arquivoOrigem
                if ($anterior.arquivos) {
                    foreach ($prop in $anterior.arquivos.PSObject.Properties) { $todos[$prop.Name] = $prop.Value }
                }
            }
            foreach ($chave in $entradas.Keys) { $todos[$chave] = $entradas[$chave] }
            $ordenado = [ordered]@{}
            foreach ($chave in ($todos.Keys | Sort-Object)) { $ordenado[$chave] = $todos[$chave] }
            $documento = [ordered]@{
                comentario = 'Gerado pelo coletor do IQT (infra/coletor-iqt). Origem, data e hash SHA-256 de cada PDF.'
                arquivos   = $ordenado
            }
            $json = ($documento | ConvertTo-Json -Depth 6)
            Send-ArquivoRepo 'dados/fontes/iqt/origem.json' ([Text.Encoding]::UTF8.GetBytes($json)) 'Atualiza a origem dos relatorios do IQT' $shaOrigem
        } catch {
            $falhas++
            Write-Log "FALHA ao atualizar origem.json: $($_.Exception.Message)"
        }
    }

    # Sinal de vida: o robo do GitHub avisa se o coletor parar ou se o token estiver para vencer.
    if (-not $SoVerificar) {
        $agora = (Get-Date).ToUniversalTime()
        $registrar = ($novos -gt 0) -or ($falhas -gt 0)
        $arquivoSinal = $null
        try { $arquivoSinal = Get-ArquivoRepo 'dados/fontes/coletor.json' } catch { }
        $shaSinal = $null
        if ($arquivoSinal) {
            $shaSinal = $arquivoSinal.sha
            try {
                $sinal = ConvertFrom-ConteudoBase64 $arquivoSinal
                $v = $sinal.ultima_verificacao
                if ($v -is [DateTime]) { $ultima = $v.ToUniversalTime() }
                else { $ultima = [DateTime]::Parse([string]$v, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AdjustToUniversal) }
                if (($agora - $ultima).TotalHours -ge 40) { $registrar = $true }
                if ($sinal.token_expira_em -ne $expiracao) { $registrar = $true }
            } catch { $registrar = $true }
        } else {
            $registrar = $true
        }
        if ($registrar) {
            $documento = [ordered]@{
                ultima_verificacao        = $agora.ToString('yyyy-MM-ddTHH:mm:ssZ')
                versao_do_coletor         = $VersaoScript
                relatorios_conhecidos     = $urls.Count
                novos_na_ultima_execucao  = $novos
                falhas_na_ultima_execucao = $falhas
                token_expira_em           = $expiracao
            }
            $json = ($documento | ConvertTo-Json -Depth 4)
            try {
                Send-ArquivoRepo 'dados/fontes/coletor.json' ([Text.Encoding]::UTF8.GetBytes($json)) 'Atualiza o sinal de vida do coletor do IQT' $shaSinal
                Write-Log 'Sinal de vida registrado no repositorio.'
            } catch {
                Write-Log "Aviso: nao consegui registrar o sinal de vida: $($_.Exception.Message)"
            }
        }
    }

    Write-Log ('Concluido: {0} relatorio(s) novo(s), {1} falha(s).' -f $novos, $falhas)
    if ($falhas -gt 0) { exit 1 }
    exit 0
} catch {
    Write-Log "ERRO: $($_.Exception.Message)"
    exit 1
}
