# NOOR AWS infrastructure

CloudFormation deployment for NOOR. The sandbox foundation and HTTPS edge stacks have been provisioned in Singapore. The backend service requires a built image.

| Layer | AWS resource |
| --- | --- |
| Phone web app | Amplify Hosting |
| API ingress and TLS | CloudFront, Application Load Balancer |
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

## Deploy a backend build

### Rolling out Prayer auto-join

Deploy the backend and phone website from the same revision. The watch can be updated before the server. Old deployments continue using per-session pairing.

1. From the repository root on the machine with AWS access, use the existing backend deployment procedure below. Pass the exact HTTPS origin of the phone site. Keep one backend worker and one task. The existing edge forwards the Authorization header and WebSocket upgrade for `/ws/watch/prayer`.
2. In `web/`, run `npm ci` and `npm run build` with `NOOR_STATIC_EXPORT=1`, `NEXT_PUBLIC_NOOR_MODE=live` and `NEXT_PUBLIC_NOOR_API_URL=https://dojop9o5y6m1a.cloudfront.net` for the current staging API. Publish the contents of `web/out/` to the existing Amplify site. Use the same API origin as the watch.
3. Refresh the phone website and pair once using the in-app code. End the session, reload the page and start **Prayer cues** again. Check for **Auto-joined** on the watch without a second code. See [watch controls](../watch/README.md#auto-join-prayer).

### Backend deployment command

After the backend Dockerfile and the HTTPS frontend origin are available:

```bash
./infra/deploy-backend.sh /path/to/noor/backend https://your-amplify-origin
```

The script builds and pushes a Linux/amd64 image under a unique tag, obtains the existing foundation stack outputs, creates or updates the Fargate service and checks the public health endpoint. It uses AWS SSO credentials through the selected profile and ECR password-stdin. Run it with an active Docker daemon. The current API edge is `https://dojop9o5y6m1a.cloudfront.net`; the deployed frontend must configure this URL as its API base and the corresponding `wss://` URL for WebSockets.

For the speech service, `transcribe.ap-southeast-1.api.aws` responded to an authenticated listing and `transcribestreaming.ap-southeast-1.api.aws` responds from the development machine. The default Transcribe hostname timed out on the local network; test the actual streaming SDK from the deployment network before the demo.
