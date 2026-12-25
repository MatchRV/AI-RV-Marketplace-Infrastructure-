#!/usr/bin/env bash
# Reproducible, idempotent-ish record of how the MatchRV inventory system was built in main-business-514122 (us-west1).
# No secrets here. No Cloud NAT / static IP. Every service is private (no allUsers).
set -euo pipefail
export PATH=/opt/google-cloud-sdk/bin:$PATH
P=main-business-514122; R=us-west1; S=iam.gserviceaccount.com; B=gs://$P-inventory
IMG=us-west1-docker.pkg.dev/$P/matchrv-inventory/inventory:${TAG:-v15}

step_apis() { gcloud services enable run.googleapis.com cloudtasks.googleapis.com workflows.googleapis.com workflowexecutions.googleapis.com \
  cloudscheduler.googleapis.com bigquery.googleapis.com storage.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com billingbudgets.googleapis.com --project $P; }
step_bq() { bq query --project_id $P --location $R --use_legacy_sql=false < sql/schema.sql; }
step_bucket() { gcloud storage buckets create $B --project $P --location $R --uniform-bucket-level-access --public-access-prevention || true
  gcloud storage buckets update $B --lifecycle-file=lifecycle.json; }
step_seed() {  # one-time; SNAP=path to lib/agent-core/data/inventory.snapshot.json.gz, COMMIT=repo sha
  python app/seed.py "$SNAP" seed-out "$COMMIT"; gcloud storage cp seed-out/*.ndjson $B/seed/$(date +%F)/
  for t in units unit_facts unit_events dealers snapshot_meta; do bq load --project_id $P --location $R --source_format NEWLINE_DELIMITED_JSON --replace inventory.$t $B/seed/$(date +%F)/$t.ndjson; done
  bq load --project_id $P --location $R --source_format NEWLINE_DELIMITED_JSON inventory.runs $B/seed/$(date +%F)/runs.ndjson
  # seedOrder (export keeps the repo file's unit order): see README "seedOrder". 
}
step_sas() {
  for sa in inv-checker inv-enqueue inv-tasks-invoker inv-export inv-workflow inv-scheduler; do gcloud iam service-accounts create $sa --project $P || true; done
  bq query --project_id $P --location $R --use_legacy_sql=false "GRANT \`roles/bigquery.dataEditor\` ON SCHEMA \`$P\`.inventory TO \"serviceAccount:inv-checker@$P.$S\", \"serviceAccount:inv-enqueue@$P.$S\", \"serviceAccount:inv-export@$P.$S\""
  for sa in inv-enqueue inv-export; do gcloud projects add-iam-policy-binding $P --member=serviceAccount:$sa@$P.$S --role=roles/bigquery.jobUser --condition=None; done
  for r in roles/cloudtasks.queueAdmin roles/cloudtasks.enqueuer; do gcloud projects add-iam-policy-binding $P --member=serviceAccount:inv-enqueue@$P.$S --role=$r --condition=None; done
  gcloud iam service-accounts add-iam-policy-binding inv-tasks-invoker@$P.$S --project $P --member=serviceAccount:inv-enqueue@$P.$S --role=roles/iam.serviceAccountUser
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:inv-workflow@$P.$S --role=roles/logging.logWriter --condition=None
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:inv-scheduler@$P.$S --role=roles/workflows.invoker --condition=None
  gcloud storage buckets add-iam-policy-binding $B --member=serviceAccount:inv-checker@$P.$S --role=roles/storage.objectUser \
    --condition="expression=resource.name.startsWith(\"projects/_/buckets/$P-inventory/objects/state/\"),title=state-prefix-only"
  gcloud storage buckets add-iam-policy-binding $B --member=serviceAccount:inv-export@$P.$S --role=roles/storage.objectUser \
    --condition="expression=resource.name.startsWith(\"projects/_/buckets/$P-inventory/objects/exports/\"),title=exports-prefix-only"
}
step_build() { gcloud artifacts repositories create matchrv-inventory --repository-format docker --location $R --project $P || true
  gcloud builds submit --project $P --region $R --tag $IMG .; }
step_run() {
  gcloud run deploy freshness-checker --project $P --region $R --image $IMG --service-account inv-checker@$P.$S --no-allow-unauthenticated \
    --concurrency 40 --cpu 1 --memory 1Gi --min-instances 0 --max-instances 20 --timeout 200 --set-env-vars PROJECT=$P,BUCKET=$P-inventory,MAX_ATTEMPTS=4 --labels app=matchrv-inventory
  URL=$(gcloud run services describe freshness-checker --project $P --region $R --format='value(status.url)')
  gcloud run services add-iam-policy-binding freshness-checker --project $P --region $R --member=serviceAccount:inv-tasks-invoker@$P.$S --role=roles/run.invoker
  gcloud run jobs deploy freshness-enqueue --project $P --region $R --image $IMG --service-account inv-enqueue@$P.$S --command python --args enqueue.py \
    --cpu 1 --memory 2Gi --task-timeout 3600 --max-retries 1 --set-env-vars PROJECT=$P,CHECKER_URL=$URL,INVOKER_SA=inv-tasks-invoker@$P.$S,MAX_ATTEMPTS=4 --labels app=matchrv-inventory
  gcloud run jobs deploy inventory-export --project $P --region $R --image $IMG --service-account inv-export@$P.$S --command python --args export.py \
    --cpu 2 --memory 8Gi --task-timeout 3600 --max-retries 1 --set-env-vars PROJECT=$P,BUCKET=$P-inventory --labels app=matchrv-inventory
  for j in freshness-enqueue inventory-export; do for r in roles/run.invoker roles/run.viewer; do
    gcloud run jobs add-iam-policy-binding $j --project $P --region $R --member=serviceAccount:inv-workflow@$P.$S --role=$r; done; done
}
step_workflow() {
  gcloud workflows deploy inventory-pipeline --project $P --location $R --source workflows/inventory-pipeline.yaml --service-account inv-workflow@$P.$S --call-log-level log-errors-only
  URI=https://workflowexecutions.googleapis.com/v1/projects/$P/locations/$R/workflows/inventory-pipeline/executions
  gcloud scheduler jobs create http inventory-pipeline-4x --project $P --location $R --schedule "0 6,11,16,21 * * *" --time-zone America/Los_Angeles \
    --uri $URI --http-method POST --message-body '{"argument":"{\"mode\":\"pipeline\"}","callLogLevel":"LOG_ERRORS_ONLY"}' \
    --oauth-service-account-email inv-scheduler@$P.$S --oauth-token-scope https://www.googleapis.com/auth/cloud-platform --attempt-deadline 60s || true
  gcloud scheduler jobs create http inventory-freshness-daily --project $P --location $R --schedule "0 2 * * *" --time-zone America/Los_Angeles \
    --uri $URI --http-method POST --message-body '{"argument":"{\"mode\":\"freshness\"}","callLogLevel":"LOG_ERRORS_ONLY"}' \
    --oauth-service-account-email inv-scheduler@$P.$S --oauth-token-scope https://www.googleapis.com/auth/cloud-platform --attempt-deadline 60s || true
}
step_budget() { gcloud billing budgets update billingAccounts/01E001-C07D15-6638A4/budgets/e68f75bc-defb-473b-a9fb-240177c7135d --budget-amount=150USD --billing-project $P; }
step_discovery() {  # Discovery stage (approved 2026-11-17 3:54 PM PT). TAG=v2
  gcloud services enable places.googleapis.com aiplatform.googleapis.com --project $P
  bq query --project_id $P --location $R --use_legacy_sql=false < sql/discovery.sql
  for sa in inv-discovery inv-discovery-worker; do gcloud iam service-accounts create $sa --project $P || true; done
  bq query --project_id $P --location $R --use_legacy_sql=false "GRANT \`roles/bigquery.dataEditor\` ON SCHEMA \`$P\`.inventory TO \"serviceAccount:inv-discovery@$P.$S\", \"serviceAccount:inv-discovery-worker@$P.$S\""
  for r in roles/bigquery.jobUser roles/cloudtasks.enqueuer roles/cloudtasks.queueAdmin roles/serviceusage.serviceUsageConsumer; do
    gcloud projects add-iam-policy-binding $P --member=serviceAccount:inv-discovery@$P.$S --role=$r --condition=None; done
  for r in roles/bigquery.jobUser roles/aiplatform.user; do
    gcloud projects add-iam-policy-binding $P --member=serviceAccount:inv-discovery-worker@$P.$S --role=$r --condition=None; done
  gcloud iam service-accounts add-iam-policy-binding inv-tasks-invoker@$P.$S --project $P --member=serviceAccount:inv-discovery@$P.$S --role=roles/iam.serviceAccountUser
  for sa in inv-discovery-worker; do gcloud storage buckets add-iam-policy-binding $B --member=serviceAccount:$sa@$P.$S --role=roles/storage.objectUser \
    --condition="expression=resource.name.startsWith(\"projects/_/buckets/$P-inventory/objects/state/\"),title=state-prefix-only"; done
  gcloud run deploy discovery-worker --project $P --region $R --image $IMG --service-account inv-discovery-worker@$P.$S --no-allow-unauthenticated \
    --command gunicorn --args=--bind,:8080,--workers,1,--threads,20,--timeout,200,discover_worker:app \
    --concurrency 20 --cpu 1 --memory 2Gi --min-instances 0 --max-instances 10 --timeout 200 \
    --set-env-vars PROJECT=$P,BUCKET=$P-inventory,GEMINI_MODEL=gemini-3.5-flash-lite,GEMINI_DAILY_MAX=300,MAX_INSTANCES=10 --labels app=matchrv-inventory
  WURL=$(gcloud run services describe discovery-worker --project $P --region $R --format='value(status.url)')
  gcloud run services add-iam-policy-binding discovery-worker --project $P --region $R --member=serviceAccount:inv-tasks-invoker@$P.$S --role=roles/run.invoker
  gcloud run jobs deploy discovery-harvest --project $P --region $R --image $IMG --service-account inv-discovery@$P.$S --command python --args discovery.py \
    --cpu 2 --memory 4Gi --task-timeout 5400 --max-retries 0 \
    --set-env-vars PROJECT=$P,WORKER_URL=$WURL,INVOKER_SA=inv-tasks-invoker@$P.$S,PLACES_MONTHLY_MAX=1000,PLACES_RUN_MAX=60,MAX_PER_HOST=300,MAX_PER_HOST_CW=3000,MAX_TOTAL=25000 --labels app=matchrv-inventory
  for r in roles/run.invoker roles/run.viewer; do gcloud run jobs add-iam-policy-binding discovery-harvest --project $P --region $R --member=serviceAccount:inv-workflow@$P.$S --role=$r; done
  gcloud run jobs update inventory-export --project $P --region $R --image $IMG   # v2 export promotes discovered_units
  step_workflow
}
step_sleeps() {  # Sleeps plan (approved 2026-11-18 3:02 AM PT). TAG=v15; enrichment image inventory-enrich:v4
  bq query --project_id $P --location $R --use_legacy_sql=false 'CREATE TABLE IF NOT EXISTS inventory.mfr_specs (maker STRING, year INT64, series STRING, floorplan STRING, fpNorm STRING, rvType STRING, sleepsRaw STRING, sleepsMin INT64, sleepsMax INT64, yearBasis STRING, quote STRING, sourceUrl STRING, fetchedAt TIMESTAMP, runId STRING)'
  # sleeps_resolved is (re)created by sleeps_resolve.py (WRITE_TRUNCATE) inside inventory-export
  for s in freshness-checker discovery-worker; do gcloud run services update $s --project $P --region $R --image $IMG; done
  for j in inventory-export freshness-enqueue discovery-harvest; do gcloud run jobs update $j --project $P --region $R --image $IMG; done
  gcloud run jobs deploy mfr-specs --project $P --region $R --image $IMG --service-account inv-discovery@$P.$S --command python --args mfr_specs.py \
    --cpu 1 --memory 1Gi --task-timeout 7200 --max-retries 0 --labels app=matchrv-inventory,stage=sleeps --set-env-vars HOST_DELAY=1.5
  # one-off backfill of units with no sleeps (skips blockedGoogleIp + walled hosts; task names suffixed -sl)
  # gcloud run jobs execute freshness-enqueue --project $P --region $R --update-env-vars SLEEPS_BACKFILL=1
  # brochure extraction for sleeps: inventory-enrich v4 (additive env) chained every 3h by a TEMPORARY scheduler until TOTAL_COST_CAP_USD=41
  gcloud iam roles create matchrvJobRunOverrides --project $P --permissions run.jobs.run,run.jobs.runWithOverrides,run.executions.get --stage GA || true
  gcloud run jobs add-iam-policy-binding inventory-enrich --project $P --region $R --member=serviceAccount:inv-scheduler@$P.$S --role=projects/$P/roles/matchrvJobRunOverrides
  gcloud scheduler jobs create http inventory-enrich-sleeps-chain --project $P --location $R --schedule "30 */3 * * *" --time-zone America/Los_Angeles \
    --uri "https://run.googleapis.com/v2/projects/$P/locations/$R/jobs/inventory-enrich:run" --http-method POST --headers Content-Type=application/json \
    --message-body-from-file workflows/enrich-sleeps-body.json --oauth-service-account-email inv-scheduler@$P.$S \
    --oauth-token-scope https://www.googleapis.com/auth/cloud-platform --attempt-deadline 60s || true
}
step_relist() {  # Re-listed retired units come back (approved 2026-11-18 6:22 PM PT). TAG=v16
  # build: TAG=v16 step_build ; worker + export only (other services/jobs stay on their images)
  gcloud run services update discovery-worker --project $P --region $R --image $IMG
  gcloud run jobs update inventory-export --project $P --region $R --image $IMG
  # rollback: gcloud run services update-traffic discovery-worker --project $P --region $R --to-revisions discovery-worker-00017-dxd=100
  #           gcloud run jobs update inventory-export --project $P --region $R --image ${IMG%:*}:v15
}
smoke() {  # ~50 units over 5 hosts; never a full crawl
  gcloud run jobs execute freshness-enqueue --project $P --region $R --wait --update-env-vars "^@^SAMPLE_HOSTS=${HOSTS}@SAMPLE_PER_HOST=10"; }
"$@"
