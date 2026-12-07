#!/bin/bash
# Create the daily RV Market Pulse export (Cloud Run job + Cloud Scheduler), modeled on the
# existing inventory jobs. Run from the repo root by someone with project admin rights,
# only after Jonathan approves. Cost: one ~0.75 GB BigQuery read a day plus a short job.
#
#   deploy/gce/pulse-export-job.sh            create or update the job and the schedule
#   deploy/gce/pulse-export-job.sh run        run it once now
#   deploy/gce/pulse-export-job.sh remove     delete the schedule and the job
set -euo pipefail
PROJECT=main-business-514122
REGION=us-west1
JOB=pulse-export
SA=inv-export@$PROJECT.iam.gserviceaccount.com        # already: bigquery.jobUser, objectUser on exports/
SCHED_SA=inv-scheduler@$PROJECT.iam.gserviceaccount.com
ACCT=${GCLOUD_ACCOUNT:+--account=$GCLOUD_ACCOUNT}

case "${1:-deploy}" in
  deploy)
    gcloud run jobs deploy "$JOB" $ACCT --project="$PROJECT" --region="$REGION" \
      --source=scripts/pulse --service-account="$SA" \
      --memory=1Gi --cpu=1 --task-timeout=15m --max-retries=1
    gcloud scheduler jobs create http "$JOB-daily" $ACCT --project="$PROJECT" --location="$REGION" \
      --schedule="30 3 * * *" --time-zone="America/Los_Angeles" \
      --uri="https://run.googleapis.com/v2/projects/$PROJECT/locations/$REGION/jobs/$JOB:run" \
      --http-method=POST --oauth-service-account-email="$SCHED_SA" 2>/dev/null \
    || gcloud scheduler jobs update http "$JOB-daily" $ACCT --project="$PROJECT" --location="$REGION" \
      --schedule="30 3 * * *" --time-zone="America/Los_Angeles"
    echo "deployed $JOB; run once with: $0 run"
    ;;
  run)
    gcloud run jobs execute "$JOB" $ACCT --project="$PROJECT" --region="$REGION" --wait
    ;;
  remove)
    gcloud scheduler jobs delete "$JOB-daily" $ACCT --project="$PROJECT" --location="$REGION" --quiet || true
    gcloud run jobs delete "$JOB" $ACCT --project="$PROJECT" --region="$REGION" --quiet || true
    ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
