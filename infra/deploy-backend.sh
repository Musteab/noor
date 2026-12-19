#!/usr/bin/env bash
set -euo pipefail

if (( $# < 2 || $# > 3 )); then
  echo "Usage: $0 <backend-directory> <https-web-origin> [image-tag]" >&2
  exit 2
fi

backend_dir="$(cd "$1" && pwd)"
web_origin="$2"
tag="${3:-$(git -C "$backend_dir" rev-parse --short HEAD)-$(date -u +%Y%m%d%H%M%S)}"
infra_dir="$(cd "$(dirname "$0")" && pwd)"
region="${AWS_REGION:-ap-southeast-1}"
profile="${AWS_PROFILE:-noor-hackathon}"

if [[ ! -f "$backend_dir/Dockerfile" ]]; then
  echo "No Dockerfile at $backend_dir/Dockerfile" >&2
  exit 2
fi
if [[ ! "$web_origin" =~ ^https://[^/]+$ ]]; then
  echo "Provide the HTTPS web origin without a trailing slash or path." >&2
  exit 2
fi

aws_args=(--profile "$profile" --region "$region")
stack_output() {
  aws "${aws_args[@]}" cloudformation describe-stacks --stack-name noor-foundation \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text
}

repository="$(stack_output RepositoryUri)"
cluster="$(stack_output ClusterName)"
target_group="$(stack_output TargetGroupArn)"
security_group="$(stack_output TaskSecurityGroupId)"
subnets="$(stack_output SubnetIds)"
image="$repository:$tag"
registry="${repository%%/*}"

aws "${aws_args[@]}" ecr get-login-password | docker login --username AWS --password-stdin "$registry"
docker buildx build --platform linux/amd64 --tag "$image" --push "$backend_dir"

aws "${aws_args[@]}" cloudformation deploy \
  --stack-name noor-backend \
  --template-file "$infra_dir/service.yaml" \
  --capabilities CAPABILITY_IAM \
  --no-fail-on-empty-changes \
  --parameter-overrides \
    "ClusterName=$cluster" "ImageUri=$image" "TargetGroupArn=$target_group" \
    "TaskSecurityGroupId=$security_group" "SubnetIds=$subnets" \
    "WebOrigin=$web_origin" \
    "BedrockModelId=${BEDROCK_MODEL_ID:-global.anthropic.claude-haiku-4-5-20251001-v1:0}" \
  --tags Project=NOOR Purpose=Hackathon

api_base="$(aws "${aws_args[@]}" cloudformation describe-stacks --stack-name noor-edge \
  --query "Stacks[0].Outputs[?OutputKey=='ApiBase'].OutputValue | [0]" --output text)"
echo "Backend deployed: $api_base"
curl --fail --silent --show-error --max-time 15 "$api_base/health"
echo
