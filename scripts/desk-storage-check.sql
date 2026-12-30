-- Read only. Returns object names and status, never client records or secrets.
WITH expected(kind, item) AS (
 VALUES ('table','settings'),('table','accounts'),('table','credentials'),
        ('table','events'),('table','pending'),('table','limits'),('table','sessions'),
        ('table','recovery_codes'),('table','phone_challenges'),('table','auth_challenges'),
        ('table','password_resets'),('table','papers'),('table','desk_joins'),
        ('table','desktop_proofs'),('table','desk_live'),('index','desk_phone_once'),
        ('index','desk_email_once'),('index','desk_reset_client'),
        ('index','desk_challenge_code'),('index','desk_session_client')
)
SELECT item AS object_name,
 CASE WHEN s.name IS NULL THEN 'MISSING'
      WHEN s.type<>e.kind THEN 'REVIEW TYPE'
      WHEN item IN ('desk_phone_once','desk_email_once')
           AND (s.tbl_name<>'accounts' OR upper(s.sql) NOT LIKE 'CREATE UNIQUE INDEX%')
        THEN 'REVIEW INDEX'
      ELSE 'PRESENT' END AS status
FROM expected e LEFT JOIN sqlite_master s ON s.name=e.item
ORDER BY status,object_name;
