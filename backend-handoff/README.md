# OptiCrowd API infrastructure

This stack contains HTTP and WebSocket connectivity tests only. `GET /health` is public and tests the HTTP Lambda, not downstream services. WebSocket `$connect` requires AWS IAM SigV4 authentication and `execute-api:Invoke` permission for the connection route; `$disconnect` and `ping` are available only after an authenticated connection. No application or show-control routes exist.

From the repository root, run `cd backend; npm ci; npm test; npm run typecheck; cd ..`, then `sam validate --template-file backend/infrastructure/template.yaml --region ap-southeast-2 --profile opticrowd` and `sam build --template-file backend/infrastructure/template.yaml`. Deployment requires IAM capability acknowledgement and a SAM artifact bucket. Throttling is best effort and is not a spending cap. Monitor AWS billing and usage.
