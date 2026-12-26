# Crea (una sola vez) una entidad de certificación propia de RaceLife y un certificado para el servidor de la red local, firmado por ella.
# El iPhone instala y confía en ca.cer una vez; así abre https://IP-del-PC:8765 sin avisos y la app funciona sin conexión.
param([string]$Dir, [string]$Names, [string]$Ips)
$ErrorActionPreference = 'Stop'
# el nombre antiguo sigue valiendo: cambiarlo obligaría a instalar otra vez el certificado en el iPhone
$ca = Get-ChildItem Cert:\CurrentUser\My | Where-Object { $_.Subject -in 'CN=RaceLife', 'CN=PetrolApp Local CA' -and $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date).AddYears(1) } | Select-Object -First 1
if (-not $ca) {
  $ca = New-SelfSignedCertificate -Type Custom -Subject 'CN=RaceLife' -KeyUsage CertSign, CRLSign -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddYears(10) -TextExtension @('2.5.29.19={critical}{text}ca=true') -CertStoreLocation Cert:\CurrentUser\My
}
Export-Certificate -Cert $ca -FilePath (Join-Path $Dir 'ca.cer') -Type CERT | Out-Null
$san = (($Names -split ',' | Where-Object { $_ } | ForEach-Object { "DNS=$_" }) + ($Ips -split ',' | Where-Object { $_ } | ForEach-Object { "IPAddress=$_" })) -join '&'
$leaf = New-SelfSignedCertificate -Type Custom -Subject 'CN=RaceLife PC' -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(397) -Signer $ca -TextExtension @("2.5.29.17={text}$san", '2.5.29.37={text}1.3.6.1.5.5.7.3.1') -CertStoreLocation Cert:\CurrentUser\My
Export-PfxCertificate -Cert $leaf -FilePath (Join-Path $Dir 'server.pfx') -Password (ConvertTo-SecureString 'petrol' -AsPlainText -Force) | Out-Null
Remove-Item ('Cert:\CurrentUser\My\' + $leaf.Thumbprint)
