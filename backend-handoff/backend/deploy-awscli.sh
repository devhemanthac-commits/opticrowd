#!/usr/bin/env bash
set -euo pipefail

# OptiCrowd Deploy Script using ONLY AWS CLI (works in Git Bash, Linux, or macOS)
# Usage: bash deploy-awscli.sh [organizer-email] [cors-origins] [aws-profile]

ORGANIZER_EMAIL="${1:-admin@gmail.com}"
CORS_ORIGINS="${2:-http://localhost:5175}"
PROFILE="${3:-}"
STACK_NAME="opticrowd-dev"
REGION="ap-southeast-2"
POOL_ID="ap-southeast-2_mPltWx5Ji"

PROF_ARGS=()
if [[ -n "$PROFILE" ]]; then
  PROF_ARGS=(--profile "$PROFILE")
fi

read -rsp "Enter permanent Cognito password for $ORGANIZER_EMAIL (upper+lower+number+symbol, 8+ chars): " ORGANIZER_PASS
echo ""

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "==> 1. Checking AWS identity ($REGION)..."
ACCOUNT_ID=$(aws sts get-caller-identity --region "$REGION" "${PROF_ARGS[@]}" --query Account --output text)
echo "    Account: $ACCOUNT_ID"

echo "==> 2. Finding S3 deployment bucket..."
BUCKET=$(aws s3api list-buckets --region "$REGION" "${PROF_ARGS[@]}" \
  --query "Buckets[?starts_with(Name, 'aws-sam-cli-managed-')].Name | [0]" --output text)
if [[ -z "$BUCKET" || "$BUCKET" == "None" ]]; then
  BUCKET="opticrowd-cfn-deploy-${ACCOUNT_ID}-${REGION}"
  if ! aws s3api head-bucket --bucket "$BUCKET" --region "$REGION" "${PROF_ARGS[@]}" 2>/dev/null; then
    aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
      --create-bucket-configuration "LocationConstraint=$REGION" "${PROF_ARGS[@]}" >/dev/null
  fi
fi
echo "    Using artifact bucket: $BUCKET"

echo "==> 3. Packaging pre-built Lambda bundle..."
aws cloudformation package \
  --template-file infrastructure/template-awscli.yaml \
  --s3-bucket "$BUCKET" \
  --s3-prefix opticrowd-deploy \
  --output-template-file packaged-template.yaml \
  --region "$REGION" "${PROF_ARGS[@]}"

echo "==> 4. Creating CloudFormation Change Set (not executed yet)..."
aws cloudformation deploy \
  --template-file packaged-template.yaml \
  --stack-name "$STACK_NAME" \
  --region "$REGION" \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND \
  --no-execute-changeset \
  --parameter-overrides "AllowedCorsOrigins=$CORS_ORIGINS" \
  "${PROF_ARGS[@]}" || true

CS_ID=$(aws cloudformation list-change-sets \
  --stack-name "$STACK_NAME" \
  --region "$REGION" "${PROF_ARGS[@]}" \
  --query "sort_by(Summaries[?ExecutionStatus=='AVAILABLE'], &CreationTime)[-1].ChangeSetId" \
  --output text)

if [[ -n "$CS_ID" && "$CS_ID" != "None" ]]; then
  aws cloudformation describe-change-set \
    --change-set-name "$CS_ID" \
    --region "$REGION" "${PROF_ARGS[@]}" \
    --query "Changes[].{Action:ResourceChange.Action,Replacement:ResourceChange.Replacement,LogicalId:ResourceChange.LogicalResourceId,Type:ResourceChange.ResourceType}" \
    --output table
  read -rp "Review changes above. Type YES to execute change set: " CONFIRM
  if [[ "$CONFIRM" != "YES" ]]; then
    echo "Stopped before execution."
    exit 0
  fi
  aws cloudformation execute-change-set --change-set-name "$CS_ID" --region "$REGION" "${PROF_ARGS[@]}"
  aws cloudformation wait stack-update-complete --stack-name "$STACK_NAME" --region "$REGION" "${PROF_ARGS[@]}"
fi

echo "==> 5. Configuring Cognito organizer ($ORGANIZER_EMAIL)..."
aws cognito-idp admin-create-user \
  --user-pool-id "$POOL_ID" \
  --username "$ORGANIZER_EMAIL" \
  --user-attributes "Name=email,Value=$ORGANIZER_EMAIL" "Name=email_verified,Value=true" \
  --message-action SUPPRESS \
  --region "$REGION" "${PROF_ARGS[@]}" >/dev/null 2>&1 || true

aws cognito-idp admin-set-user-password \
  --user-pool-id "$POOL_ID" \
  --username "$ORGANIZER_EMAIL" \
  --password "$ORGANIZER_PASS" \
  --permanent \
  --region "$REGION" "${PROF_ARGS[@]}"

aws cognito-idp admin-add-user-to-group \
  --user-pool-id "$POOL_ID" \
  --username "$ORGANIZER_EMAIL" \
  --group-name organizer \
  --region "$REGION" "${PROF_ARGS[@]}"

echo "==> 6. Testing AWS endpoints..."
curl -fsS https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com/health
echo ""
curl -sS -X POST https://x11ohgyrkd.execute-api.ap-southeast-2.amazonaws.com/events/resolve \
  -H "Content-Type: application/json" -d '{"code":"2027"}'
echo ""
