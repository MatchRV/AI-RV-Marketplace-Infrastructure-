# Agreement with the Washington listing-standard audit

Compared `scoreListingQuality` with `unit_scores.csv` from the Dec 27, 2026 audit of 1,911 public units.

The committed snapshot was built 2026-11-10. The audit used the public API on Dec 27 and a Dec 26 snapshot.

| Check | Result |
| --- | --- |
| Audit units | 1,911 |
| Same unit id in the Nov 10 snapshot | 1,031 |
| Audit units missing from this snapshot | 880 |
| Photo score exact, using the audit lead label and gallery count | 1,031 / 1,031 |
| Hard-exclusion exact, using the audit lead label | 1,031 / 1,031 |
| Spec score exact | 737 / 1,031 |
| Total score exact | 26 / 1,031 |
| Total exact after removing freshness from both sides | 701 / 1,031 |
| Mean absolute total difference | 10.86 |

The photo and exclusion match because the comparison uses the audit's visual lead labels. This pipeline labels leads from the URL and does not download images.

Most remaining total differences are freshness. The Nov 10 snapshot's last-seen dates are more than 30 days before the audit's Dec 27 pull, so those units score 0 freshness here and 10 in the audit. Spec differences come from snapshot values and sources that changed between Nov 10 and the audit snapshot.

The audit average of 71.7 and 262 hard exclusions are results on the Dec 27 public set. They are not recomputed from the Nov 10 snapshot.
