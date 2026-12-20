# OptiCrowd AWS Change-Set Preparation Script (DOES NOT EXECUTE CHANGES)
# Run on the AWS owner's workstation with AWS CLI, SAM CLI, and `opticrowd` profile configured.
#
# Usage:
#   .\deploy-change-set.ps1 -AllowedCorsOrigins "https://<your-amplify-controller-domain>"

param(
  [Parameter(Mandatory = $true)]
  [string]$AllowedCorsOrigins,
  [string]$AlertEmail = "",
  [string]$StackName = "opticrowd-dev",
  [string]$Region = "ap-southeast-2",
  [string]$Profile = "opticrowd"
)

$ErrorActionPreference = "Stop"

Write-Host "1. Verifying AWS identity (read-only)..." -ForegroundColor Cyan
aws sts get-caller-identity --profile $Profile --region $Region

Write-Host "2. Running backend typecheck + unit + DynamoDB tests..." -ForegroundColor Cyan
Push-Location $PSScriptRoot
npm run typecheck
npm test
npm run test:sync

Write-Host "3. Validating SAM template..." -ForegroundColor Cyan
sam validate --template infrastructure/template.yaml --lint --region $Region --profile $Profile

Write-Host "4. Building SAM artifacts..." -ForegroundColor Cyan
sam build --template infrastructure/template.yaml

Write-Host "5. Preparing CloudFormation change set (NO EXECUTION)..." -ForegroundColor Cyan
$overrides = "AllowedCorsOrigins=`"$AllowedCorsOrigins`""
if ($AlertEmail) { $overrides += " AlertEmail=`"$AlertEmail`"" }

sam deploy `
  --stack-name $StackName `
  --region $Region `
  --profile $Profile `
  --no-execute-changeset `
  --capabilities CAPABILITY_IAM `
  --resolve-s3 `
  --parameter-overrides $overrides

Write-Host ""
Write-Host "DONE. Review the generated change set above before approving execution." -ForegroundColor Green
Write-Host "To execute after explicit review, use the exact aws cloudformation execute-change-set command printed by SAM." -ForegroundColor Yellow
Pop-Location
