#!/usr/bin/env bash
set -euo pipefail

# OptiCrowd One-Command AWS Deployment Script (run in AWS CloudShell, region ap-southeast-2)
# Usage:
#   bash cloudshell-deploy.sh admin@gmail.com

ORGANIZER_EMAIL="${1:-admin@gmail.com}"
CORS_ORIGINS="${2:-http://localhost:5175}"
STACK_NAME="opticrowd-dev"
REGION="ap-southeast-2"
POOL_ID="ap-southeast-2_mPltWx5Ji"

read -rsp "Enter permanent password for organizer ($ORGANIZER_EMAIL) [needs upper, lower, number, symbol, 8+ chars]: " ORGANIZER_PASS
echo ""

echo "==> 1. Checking AWS identity ($REGION)..."
aws sts get-caller-identity --region "$REGION"

echo "==> 2. Installing npm packages & running checks..."
npm ci --no-audit --no-fund
export PATH="$PWD/node_modules/.bin:$PATH"
npm run typecheck
npm test

# Node 22.6+ supports executing .ts imports directly; skip only if CloudShell Node is older
NODE_MAJOR=$(node -e "console.log(process.versions.node.split('.')[0])")
if [[ "$NODE_MAJOR" -ge 23 ]]; then
  npm run test:sync
else
  echo "Skipping node:test TS runner on CloudShell Node $(node -v) (typecheck & Vitest passed)."
fi

echo "==> 3. Validating & building SAM template..."
sam validate --template infrastructure/template.yaml --lint --region "$REGION"
sam build --template infrastructure/template.yaml

echo "==> 4. Preparing CloudFormation change set (confirm before applying)..."
sam deploy \
  --stack-name "$STACK_NAME" \
  --region "$REGION" \
  --confirm-changeset \
  --capabilities CAPABILITY_IAM \
  --resolve-s3 \
  --parameter-overrides "AllowedCorsOrigins=$CORS_ORIGINS"

echo "==> 5. Creating/configuring Cognito organizer user ($ORGANIZER_EMAIL)..."
aws cognito-idp admin-create-user \
  --user-pool-id "$POOL_ID" \
  --username "$ORGANIZER_EMAIL" \
  --user-attributes "Name=email,Value=$ORGANIZER_EMAIL" "Name=email_verified,Value=true" \
  --message-action SUPPRESS \
  --region "$REGION" >/dev/null 2>&1 || true

aws cognito-idp admin-set-user-password \
  --user-pool-id "$POOL_ID" \
  --username "$ORGANIZER_EMAIL" \
  --password "$ORGANIZER_PASS" \
  --permanent \
  --region "$REGION"

aws cognito-idp admin-add-user-to-group \
  --user-pool-id "$POOL_ID" \
  --username "$ORGANIZER_EMAIL" \
  --group-name organizer \
  --region "$REGION"

echo "==> 6. Verifying live AWS HTTP endpoints..."
curl -fsS https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com/health
echo ""
curl -sS -X POST https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com/events/resolve \
  -H "Content-Type: application/json" -d '{"code":"2027"}'
echo ""
echo "ALL SET! Refresh http://localhost:5175/ (or your Amplify URL) and Sign In as $ORGANIZER_EMAIL."
