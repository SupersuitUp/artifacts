# Set up your own superartifact hub

This guide is for a coding agent (Claude Code, Codex, Cursor or any other) that works for one person. Follow it to put a hub on the internet that belongs to that person: pages and greeting cards at their own address, in a Google Cloud project they own.

When the hub works, read [Make a voice eCard](https://github.com/SupersuitUp/artifacts/blob/main/docs/make-a-voice-ecard.md).

**Rules for the agent**

- The person does three things themselves: every sign-in, the billing step, and any DNS change at their registrar. Never ask for a password, a card number or a key in the chat.
- Say what the project will be called before you create it. Use a project made for the hub, not one that already runs something else.
- Every step is safe to run again. Look first, and skip a step that is already done.
- Stop at the first error and read it. A later step never repairs an earlier one.

## What it costs

Firebase App Hosting needs a project with billing on (the Blaze, pay-as-you-go plan). Google bills for what the hub uses. Tell the person this before step 2, and point them at the [App Hosting costs page](https://firebase.google.com/docs/app-hosting/costs). Offer to set a budget alert. An alert sends an email. It does not stop the charges.

## Before you start

- Node 20 or later, the [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) and the Firebase CLI (`npm install -g firebase-tools`).
- The person runs these three, and signs in with the Google account that will own the hub:

```bash
gcloud auth login
gcloud auth application-default login
firebase login
```

Set these for every command below:

```bash
export P=<project-id>            # 6 to 30 characters: lowercase letters, digits, hyphens
export R=us-central1             # the region
export GOOGLE_CLOUD_QUOTA_PROJECT=$P
api() { curl -sS -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: $P" -H "Content-Type: application/json" "$@"; }
```

## 1. The project

```bash
gcloud projects create $P
gcloud services enable firebase.googleapis.com --project $P
firebase projects:addfirebase $P
```

If `addfirebase` answers 403, the person has not accepted Firebase's terms. They open <https://console.firebase.google.com>, choose "Add Firebase to Google Cloud project", pick this project and leave Analytics off.

## 2. Billing (the person does this)

They open `https://console.cloud.google.com/billing/linkedaccount?project=<project-id>` and link a billing account. Check it:

```bash
gcloud billing projects describe $P --format="value(billingEnabled)"   # True
```

## 3. The services

```bash
gcloud services enable firestore.googleapis.com storage.googleapis.com identitytoolkit.googleapis.com \
  firebaseapphosting.googleapis.com secretmanager.googleapis.com iamcredentials.googleapis.com \
  firebasestorage.googleapis.com --project $P
```

## 4. The database

```bash
gcloud firestore databases create --database="(default)" --location=nam5 --project $P
gcloud firestore indexes composite create --project $P --collection-group=artifactState --query-scope=COLLECTION \
  --field-config=field-path=slot,order=ascending --field-config=field-path=at,order=ascending --async
```

The location cannot be changed later. `nam5` is the United States.

## 5. Two storage buckets

One is for media that anyone with the address can load, such as a card's art and its voice. The other is for media only an invited reader can load.

```bash
api -X POST "https://firebasestorage.googleapis.com/v1alpha/projects/$P/defaultBucket" -d '{"location":"US-CENTRAL1"}'
gcloud storage buckets add-iam-policy-binding gs://$P.firebasestorage.app \
  --member=allUsers --role=roles/storage.legacyObjectReader
gcloud storage buckets create gs://$P-private --project $P --location=$R \
  --uniform-bucket-level-access --public-access-prevention
```

`legacyObjectReader` lets a reader load a file whose address they have. Do not use `objectViewer`: it also lets anyone list every file.

If the grant answers 412, an organization rule (`iam.allowedPolicyMemberDomains`) forbids public files. Use a project in a personal account.

## 6. The web app

```bash
firebase apps:create WEB artifact-hub --project $P
firebase apps:list WEB --project $P                       # note the App ID
firebase apps:sdkconfig WEB <app-id> --project $P --json  # note apiKey, appId and projectId
```

## 7. Three secrets

```bash
for s in hub-publish-key artifact-pass-secret artifact-recipient-secret; do
  gcloud secrets create $s --replication-policy=automatic --project $P
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add $s --data-file=- --project $P
done
```

`hub-publish-key` is the key that publishes pages. Read it from Secret Manager when you need it. Never print it, and never put it in a file or a chat.

## 8. The app and its address

```bash
git clone --depth 1 https://github.com/SupersuitUp/artifacts.git
cp -R artifacts/template/hub my-hub && cd my-hub && npm install
firebase apphosting:backends:create --project $P --backend artifact-hub --primary-region $R \
  --app <app-id> --root-dir . --non-interactive
export B=https://firebaseapphosting.googleapis.com/v1beta/projects/$P/locations/$R/backends/artifact-hub
api "$B" | grep '"uri"'     # the hub's own address, ending in .hosted.app
api -X PATCH "$B?updateMask=environment" -d '{"environment":"hub"}'
firebase apphosting:secrets:grantaccess hub-publish-key,artifact-pass-secret,artifact-recipient-secret \
  --backend artifact-hub --location $R --project $P
```

Setting the environment to `hub` is what makes the app read `apphosting.hub.yaml`, below.

## 9. The settings

`HOST` is the address from step 8 with no `https://`, or the person's own domain when they want one (step 11).

Write `apphosting.hub.yaml` in `my-hub`. `HUB_TENANT` is JSON inside a quoted string, so write the file with a script:

```bash
HOST=<host> OWNER="<the person's name>" EMAIL=<their Google address> \
API_KEY=<apiKey> APP_ID=<appId> node -e '
const { P, HOST, OWNER, EMAIL, API_KEY, APP_ID } = process.env
const tenant = { host: HOST, owner: OWNER, firebase: { apiKey: API_KEY, appId: APP_ID, projectId: P, authDomain: HOST } }
const env = { HUB_TENANT: JSON.stringify(tenant), FIREBASE_STORAGE_BUCKET: `${P}.firebasestorage.app`,
  ARTIFACT_PRIVATE_BUCKET: `${P}-private`, TENANT_OWNER_EMAIL_HUB: EMAIL }
const yaml = "env:\n" + Object.entries(env).map(([k, v]) => `  - variable: ${k}\n    value: ${JSON.stringify(v)}\n`).join("")
require("fs").writeFileSync("apphosting.hub.yaml", yaml)
require("fs").writeFileSync("firebase.json", JSON.stringify({ apphosting: [{ backendId: "artifact-hub", rootDir: ".",
  ignore: ["node_modules", ".git", ".next", ".env*", "firebase-debug.log"] }] }, null, 2))'
```

`authDomain` must equal `host`, or the app refuses to start.

For the person's own colors, add a `pack` to the tenant: `{ "ground": "#0b1020", "text": "#f4efe4", "accent": "#d4a53f" }`. The [hub template's README](https://github.com/SupersuitUp/artifacts/blob/main/template/hub/README.md) lists every setting.

## 10. Deploy

```bash
firebase deploy --only apphosting:artifact-hub --project $P --non-interactive
curl -s https://$HOST/api/health
```

The build takes some minutes. The command can end with an error after it prints "Starting rollout", and the rollout still lands. Trust `/api/health`, which answers `"ok": true`. If it names a missing index, the index from step 4 is still building.

Then let the hub sign its own storage links. Large uploads, private media and a reader's spoken reply need this:

```bash
export SA=firebase-app-hosting-compute@$P.iam.gserviceaccount.com
gcloud iam service-accounts add-iam-policy-binding $SA --member=serviceAccount:$SA \
  --role=roles/iam.serviceAccountTokenCreator --project $P
cat > cors.json <<JSON
[{ "origin": ["https://$HOST"], "method": ["GET", "HEAD", "PUT"], "maxAgeSeconds": 3600,
   "responseHeader": ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges", "cache-control", "x-goog-content-length-range"] }]
JSON
gcloud storage buckets update gs://$P-private --cors-file=cors.json
gcloud storage buckets update gs://$P.firebasestorage.app --cors-file=cors.json
```

Publish a first page to prove it:

```bash
KEY=$(gcloud secrets versions access latest --secret=hub-publish-key --project $P)
printf -- '---\ntitle: Hello\nsummary: The first page on my hub.\n---\nIt works.\n' |
  curl -sS -X POST "https://$HOST/api/artifacts" -H "Authorization: Bearer $KEY" -H "Content-Type: text/markdown" --data-binary @-
```

The answer holds the page's `id` and `url`. Open the `url`.

## 11. Optional

**The person's own domain.** Do this before anyone holds a link, because every link carries the address.

1. In the Firebase console, open App Hosting, the `artifact-hub` backend, then Settings and Domains. Add the domain. The person adds the DNS records it shows, each name and value exactly.
2. Run step 9 again with the new `HOST`, then the deploy and the `cors.json` part of step 10.

**Signing in.** The owner's own pages, the card recorder and pages behind a sign-in door need it. Cards sent with one link for each reader do not.

1. The person opens `https://console.firebase.google.com/project/<project-id>/authentication/providers` and turns on Google.
2. Under Authentication, Settings, Authorized domains, add the host.
3. At `https://console.cloud.google.com/apis/credentials?project=<project-id>`, open the web client Firebase made. Add `https://<host>` as an origin and `https://<host>/__/auth/handler` as a redirect address.

## Keep it current

```bash
npm install @supersuit/artifacts@latest && firebase deploy --only apphosting:artifact-hub --project $P --non-interactive
```

Read the [changelog](https://github.com/SupersuitUp/artifacts/blob/main/CHANGELOG.md) first. Each entry says how to tell whether it affects a hub.
