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
