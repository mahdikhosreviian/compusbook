-- Read-only verification for scripts/postgres_append_only.sql.
--
-- Usage:
--   psql -v ON_ERROR_STOP=1 -v app_role=campusbook_app \
--        -d campusbook -f scripts/postgres_append_only_verify.sql
--
-- Expected: every can_update/can_delete/can_truncate value is f (false), and
-- every table has both trigger rows. This checks privileges and trigger
-- installation; it does not itself mutate production data.
--
-- Do not report a PostgreSQL PASS until this has been run against the intended
-- database and the role used by the application.

\set ON_ERROR_STOP on

WITH protected_tables(table_name) AS (
    VALUES
        ('audit_auditlog'),
        ('orders_orderstatusevent'),
        ('commissions_commissionsnapshot'),
        ('payments_paymentevent'),
        ('disputes_disputeaction'),
        ('bank_accounts_bankverificationattempt'),
        ('bank_accounts_payoutverificationevent'),
        ('settlements_payoutevent'),
        ('ledger_journalentry'),
        ('ledger_ledgerline'),
        ('reconciliation_externaltransaction'),
        ('reconciliation_discrepancyaction'),
        ('administration_settingchangelog')
)
SELECT
    table_name,
    has_table_privilege(:'app_role', table_name, 'UPDATE') AS can_update,
    has_table_privilege(:'app_role', table_name, 'DELETE') AS can_delete,
    has_table_privilege(:'app_role', table_name, 'TRUNCATE') AS can_truncate
FROM protected_tables
ORDER BY table_name;

WITH protected_tables(table_name) AS (
    VALUES
        ('audit_auditlog'),
        ('orders_orderstatusevent'),
        ('commissions_commissionsnapshot'),
        ('payments_paymentevent'),
        ('disputes_disputeaction'),
        ('bank_accounts_bankverificationattempt'),
        ('bank_accounts_payoutverificationevent'),
        ('settlements_payoutevent'),
        ('ledger_journalentry'),
        ('ledger_ledgerline'),
        ('reconciliation_externaltransaction'),
        ('reconciliation_discrepancyaction'),
        ('administration_settingchangelog')
)
SELECT
    p.table_name,
    count(t.tgname) FILTER (
        WHERE t.tgname = 'campusbook_no_update_delete'
    ) AS update_delete_triggers,
    count(t.tgname) FILTER (
        WHERE t.tgname = 'campusbook_no_truncate'
    ) AS truncate_triggers
FROM protected_tables p
LEFT JOIN pg_trigger t
    ON t.tgrelid = p.table_name::regclass
   AND NOT t.tgisinternal
GROUP BY p.table_name
ORDER BY p.table_name;
