-- PERSONAL-INSTANCE EXAMPLE SEED ONLY. Use only for the authenticated user who owns these agreements.
-- Set psql variables before running: \set user_id 'AUTH_USER_ID' and \set device_id 'DEVICE_UUID'.
-- Apply after 00_postgres_category_tenant_key.sql, per-user category seed, and 08_housing_billing_schema.postgres.sql.
BEGIN;

INSERT INTO housing_agreements
(id,user_id,property_name,address,occupancy_type,status,start_on,end_on,rent_due_day,billing_cycle_mode,billing_issue_timing,billing_issue_day,rent_period_offset_months,metered_period_offset_months,default_due_after_days,monthly_rent_minor,security_deposit_due_minor,lock_in_months,notice_period_days,minimum_stay_months,currency,notes,updated_at,deleted_at,device_id,version)
VALUES
('0192f0c4-0000-7000-8000-000000000501'::uuid, :'user_id','Gurugram 1RK','Gurugram, Haryana','rental','active',NULL,NULL,NULL,'month_start_previous_utilities','month_start',1,0,-1,NULL,1600000,1600000,5,30,NULL,'INR','Agreement start date not explicitly supplied. Planned rent due dates Jan-Apr 2027 are stored separately in import JSON. Starting meter 950.2 has no date and must be verified.',now(),NULL, :'device_id'::uuid,1),
('0192f0c4-0000-7000-8000-000000000502'::uuid, :'user_id','Noida Boys PG','Noida, Uttar Pradesh','pg','vacated','2026-08-20','2026-09-19',NULL,'unconfigured','month_start',NULL,0,0,NULL,800000,400000,NULL,15,2,'INR','Historical PG agreement; vacated 2026-09-19.',now(),NULL, :'device_id'::uuid,1)
ON CONFLICT(id) DO NOTHING;

INSERT INTO housing_charge_definitions
(id,user_id,agreement_id,code,name,pricing_mode,unit_code,rate_minor,category_id,is_active,effective_from,effective_to,service_period_offset_months,notes,updated_at,deleted_at,device_id,version)
VALUES
('0192f0c4-0000-7000-8000-000000000511'::uuid, :'user_id','0192f0c4-0000-7000-8000-000000000501'::uuid,'RENT','Monthly Rent','fixed','month',1600000,'0192f0c4-0000-7000-8000-000000000301'::uuid,true,NULL,NULL,0,'Gurugram monthly rent ₹16,000.',now(),NULL, :'device_id'::uuid,1),
('0192f0c4-0000-7000-8000-000000000512'::uuid, :'user_id','0192f0c4-0000-7000-8000-000000000501'::uuid,'ELECTRICITY','Electricity','metered','unit',1100,'0192f0c4-0000-7000-8000-000000000303'::uuid,true,NULL,NULL,-1,'₹11 per meter unit; rate snapshot per bill.',now(),NULL, :'device_id'::uuid,1),
('0192f0c4-0000-7000-8000-000000000521'::uuid, :'user_id','0192f0c4-0000-7000-8000-000000000502'::uuid,'RENT','Monthly Rent','fixed','month',800000,'0192f0c4-0000-7000-8000-000000000301'::uuid,false,'2026-08-20','2026-09-19',NULL,'Noida PG monthly rent ₹8,000.',now(),NULL, :'device_id'::uuid,1),
('0192f0c4-0000-7000-8000-000000000522'::uuid, :'user_id','0192f0c4-0000-7000-8000-000000000502'::uuid,'ELECTRICITY','Electricity','metered','unit',1200,'0192f0c4-0000-7000-8000-000000000303'::uuid,false,'2026-08-20','2026-09-19',NULL,'₹12 per meter unit; meter readings were not supplied.',now(),NULL, :'device_id'::uuid,1)
ON CONFLICT(id) DO NOTHING;

INSERT INTO housing_deposits
(id,user_id,agreement_id,deposit_type,due_minor,paid_minor,refunded_minor,retained_minor,paid_on,refund_on,transaction_group_id,notes,updated_at,deleted_at,device_id,version)
VALUES
('0192f0c4-0000-7000-8000-000000000531'::uuid, :'user_id','0192f0c4-0000-7000-8000-000000000501'::uuid,'security',1600000,0,0,0,NULL,NULL,NULL,'Due amount ₹16,000 per sheet; paid amount is not confirmed in the supplied transaction breakdown.',now(),NULL, :'device_id'::uuid,1),
('0192f0c4-0000-7000-8000-000000000532'::uuid, :'user_id','0192f0c4-0000-7000-8000-000000000502'::uuid,'security',400000,400000,0,0,'2026-08-20',NULL,NULL,'Paid security deposit ₹4,000, derived from the ₹12,000 Noida PG payment split into ₹8,000 rent + ₹4,000 security as specified by the sheet.',now(),NULL, :'device_id'::uuid,1)
ON CONFLICT(id) DO NOTHING;

COMMIT;
