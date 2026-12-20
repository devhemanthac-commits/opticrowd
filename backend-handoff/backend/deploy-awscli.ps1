<#
.SYNOPSIS
Deploy OptiCrowd (opticrowd-dev / ap-southeast-2) using ONLY AWS CLI (zero SAM CLI or Node build needed).

.EXAMPLE
.\deploy-awscli.ps1 -OrganizerEmail "admin@gmail.com"
.\deploy-awscli.ps1 -OrganizerEmail "admin@gmail.com" -Profile "opticrowd"
#>

param(
  [string]$OrganizerEmail = "admin@gmail.com",
  [string]$CorsOrigins = "*",
  [string]$StackName = "opticrowd-dev",
  [string]$Region = "ap-southeast-2",
  [string]$Profile = ""
)

$ErrorActionPreference = "Stop"
$profileArgs = @()
if ($Profile) { $profileArgs = @("--profile", $Profile) }

$pwSecure = Read-Host -Prompt "Enter permanent Cognito password for $OrganizerEmail (upper+lower+number+symbol, 8+ chars)" -AsSecureString
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($pwSecure)
try {
  $OrganizerPass = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
} finally {
  [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

Write-Host "==> 1. Checking AWS identity ($Region)..." -ForegroundColor Cyan
$identJson = aws sts get-caller-identity --region $Region @profileArgs --output json
if ($LASTEXITCODE -ne 0) { throw "AWS CLI auth failed. Run 'aws configure' first." }
$accountId = ($identJson | ConvertFrom-Json).Account
Write-Host "    Account: $accountId"

Write-Host "==> 2. Locating artifact S3 bucket in $Region..." -ForegroundColor Cyan
$samBucketsJson = aws s3api list-buckets --region $Region @profileArgs --query "Buckets[?starts_with(Name, 'aws-sam-cli-managed-')].Name" --output json
$samBuckets = $samBucketsJson | ConvertFrom-Json
if ($samBuckets.Count -gt 0) {
  $artifactBucket = $samBuckets[0]
} else {
  $artifactBucket = "opticrowd-cfn-deploy-$accountId-$Region"
  $exists = $true
  aws s3api head-bucket --bucket $artifactBucket --region $Region @profileArgs 2>$null
  if ($LASTEXITCODE -ne 0) {
    Write-Host "    Creating deployment artifact bucket $artifactBucket..."
    aws s3api create-bucket --bucket $artifactBucket --region $Region --create-bucket-configuration LocationConstraint=$Region @profileArgs | Out-Null
  }
}
Write-Host "    Using artifact bucket: $artifactBucket"

Write-Host "==> 3. Packaging pre-built 33KB Lambda bundle..." -ForegroundColor Cyan
Push-Location $PSScriptRoot
$packaged = Join-Path $PSScriptRoot "packaged-template.yaml"
aws cloudformation package `
  --template-file "infrastructure\template-awscli.yaml" `
  --s3-bucket $artifactBucket `
  --s3-prefix "opticrowd-deploy" `
  --output-template-file $packaged `
  --region $Region @profileArgs
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "cloudformation package failed" }

Write-Host "==> 4. Creating CloudFormation Change Set (NOT executed yet)..." -ForegroundColor Cyan
aws cloudformation deploy `
  --template-file $packaged `
  --stack-name $StackName `
  --region $Region `
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND `
  --no-execute-changeset `
  --parameter-overrides "AllowedCorsOrigins=$CorsOrigins" `
  @profileArgs

# Wait and print the exact pending changes for review
$csJson = aws cloudformation list-change-sets `
  --stack-name $StackName `
  --region $Region `
  @profileArgs `
  --query "sort_by(Summaries[?Status=='CREATE_COMPLETE' || Status=='AVAILABLE' || ExecutionStatus=='AVAILABLE'], &CreationTime)[-1]" `
  --output json
$csObj = $csJson | ConvertFrom-Json
if ($csObj -and $csObj.ChangeSetId) {
  Write-Host "`nPending Change Set Changes:" -ForegroundColor Yellow
  aws cloudformation describe-change-set `
    --change-set-name $csObj.ChangeSetId `
    --region $Region @profileArgs `
    --query "Changes[].{Action:ResourceChange.Action,Replacement:ResourceChange.Replacement,LogicalId:ResourceChange.LogicalResourceId,Type:ResourceChange.ResourceType}" `
    --output table

  $ans = Read-Host "Review the table above. Type YES to execute this CloudFormation change set"
  if ($ans -ne "YES") {
    Pop-Location
    Write-Host "Stopped cleanly before execution." -ForegroundColor Yellow
    exit 0
  }

  Write-Host "==> 5. Executing Change Set..." -ForegroundColor Cyan
  aws cloudformation execute-change-set --change-set-name $csObj.ChangeSetId --region $Region @profileArgs
  aws cloudformation wait stack-update-complete --stack-name $StackName --region $Region @profileArgs
} else {
  Write-Host "No stack template diff pending (continuing to Cognito check)..." -ForegroundColor Yellow
}

Write-Host "==> 6. Configuring Cognito Organizer User ($OrganizerEmail)..." -ForegroundColor Cyan
$poolId = "ap-southeast-2_mPltWx5Ji"
aws cognito-idp admin-create-user `
  --user-pool-id $poolId `
  --username $OrganizerEmail `
  --user-attributes "Name=email,Value=$OrganizerEmail" "Name=email_verified,Value=true" `
  --message-action SUPPRESS `
  --region $Region @profileArgs 2>$null | Out-Null

aws cognito-idp admin-set-user-password `
  --user-pool-id $poolId `
  --username $OrganizerEmail `
  --password $OrganizerPass `
  --permanent `
  --region $Region @profileArgs

aws cognito-idp admin-add-user-to-group `
  --user-pool-id $poolId `
  --username $OrganizerEmail `
  --group-name organizer `
  --region $Region @profileArgs

$OrganizerPass = $null
Pop-Location

Write-Host "==> 7. Testing live AWS API endpoints..." -ForegroundColor Green
$h = Invoke-RestMethod -Uri "https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com/health" -Method Get
Write-Host ("    GET /health -> " + ($h | ConvertTo-Json -Compress))
try {
  Invoke-RestMethod -Uri "https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com/events/resolve" -Method Post -ContentType "application/json" -Body '{"code":"2027"}'
} catch {
  $resp = $_.Exception.Response
  Write-Host ("    POST /events/resolve -> HTTP " + [int]$resp.StatusCode + " (Expected 404 EVENT_NOT_FOUND JSON if Lambda is live and no event 2027 exists yet!)")
}
Write-Host "READY! Open http://localhost:5175/ and sign in with $OrganizerEmail" -ForegroundColor Green
