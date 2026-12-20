# OptiCrowd AWS Serverless Backend (`backend-handoff/`)

Production AWS serverless architecture for **OptiCrowd** (`opticrowd-dev` / `ap-southeast-2`), engineered by **Team ACE (`EVNFTB`)**.

## Deployed Services (`backend/infrastructure/template-awscli.yaml`)

- **Amazon Cognito User Pool (`ap-southeast-2_mPltWx5Ji`):**
  - `AttendeeClient` (`1t57ovim6vcc3rlnpmob588q16`): User Web & Attendee Android apps — `CognitoPostConfirmFunction` (`src/postConfirm.ts`) assigns confirmed signups to the `participant` group.
  - `MobileClient` (`67gr8tlfq8cf2cc3et1ffkkvsj`): Organizer Console, Organizer Android App & Scanner — `CognitoPostConfirmFunction` assigns confirmed signups to the `organizer` group.
- **HTTP API (`HttpLambdaFunction` — `src/http.ts`):**
  - **Public / Guest:** `GET /health`, `GET /time`, `POST /events/resolve`, `POST /events/{id}/join`, `POST /events/{id}/leave`, `POST /events/{id}/pose`, `GET /events/{id}/snapshot`, `POST /events/{id}/ready`.
  - **Authenticated User (`/me`):** `GET /me`, `PUT /me` (display name sync), `POST /me/events/{id}/join`.
  - **Organizer (`organizer` group + `ownerSub` multi-tenancy):** `GET /events`, `POST /events`, `PATCH /events/{id}`, camera session management, observation validation, `POST /events/{id}/maps/approve`, and authoritative `control/prepare`, `control/commit`, `control/renew`, `control/stop`.
- **WebSocket API (`src/socket.ts`):** IAM SigV4 authenticated real-time connectivity route.
- **DynamoDB Single-Table (`src/store.ts`):** Conditional atomic slot claiming, `OWNER#<sub>` event indexing, `USER#<sub>` profiles, and epoch TTL cleanup (`expiresAt`).

## Verification & Deployment

```bash
cd backend
npm ci
npm run typecheck
npm run test:all
```

Deploy updates directly via:

```powershell
cd backend
./deploy-awscli.ps1
```
