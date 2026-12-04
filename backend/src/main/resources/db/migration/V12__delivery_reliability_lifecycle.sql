-- V12: Phases 2-7 — Autonomous Software Delivery & Reliability Lifecycle Artifacts

ALTER TABLE incidents ADD COLUMN IF NOT EXISTS rca_analysis_json TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS impact_analysis_json TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS fix_proposal_json TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS verification_report_json TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS safety_report_json TEXT;
ALTER TABLE incidents ADD COLUMN IF NOT EXISTS release_plan_json TEXT;
