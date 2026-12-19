# NOOR AWS infrastructure

Proposed AWS CDK / CloudFormation deployment for the application. No cloud resources have been provisioned yet.

| Layer | AWS resource |
| --- | --- |
| Phone web app | Amplify Hosting |
| API ingress and TLS | Application Load Balancer and ACM |
| Container registry | Amazon ECR |
| Session and audio processing | ECS on Fargate |
| Realtime speech | Amazon Transcribe Streaming |
| Khutbah AI | Amazon Bedrock |
| Session data and optional saved metadata | Amazon DynamoDB |
| Quran corpus / approved exports | Amazon S3 |
| Permissions and observability | IAM task roles and CloudWatch |

Keep AWS region, model ID or inference profile, domain and account-specific resource IDs configurable. Check sandbox permissions, model access, quotas and the regional availability of streaming transcription when preparing deployment.

See the [architecture](../docs/architecture.md) for deployment and scaling considerations.

## Sandbox deployment

The three CloudFormation templates separate base resources, the HTTPS endpoint and the actual backend image. For local AWS CLI access, use the signed-in NOOR SSO profile (do not commit credentials):

```bash
export AWS_PROFILE=noor-hackathon
export AWS_REGION=ap-southeast-1
aws sts get-caller-identity
```

A live Bedrock Converse check succeeded with `global.anthropic.claude-haiku-4-5-20251001-v1:0` in Singapore. Select this model ID initially. An APAC Nova Micro invocation returned an account-verification error.

- `foundation.yaml`: isolated VPC, two subnets, internet gateway, ECR, ECS, ALB and target group. Restricts ALB inbound access to CloudFront's managed origin-facing IP range.
- `edge.yaml`: CloudFront default TLS certificate and uncached HTTP/WebSocket forwarding to the ALB. For this demo, browser/watch to CloudFront uses HTTPS/WSS; CloudFront to ALB uses HTTP. A dedicated ACM certificate and custom domain are needed for HTTPS to the origin.
- `service.yaml`: deploy a built Linux/amd64 backend image on port 8000 with `/health`, one Fargate task and separate AWS execution/application IAM roles.

The backend team must provide a Dockerfile, a working health endpoint and the final environment variable names. Adjust the task definition if the actual backend interface differs.
