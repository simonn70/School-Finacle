CREATE INDEX adjustments_charge ON adjustments(charge_id);
CREATE INDEX charges_period_due ON charges(period_id,due_on);
CREATE INDEX guardians_name ON guardians(name);
CREATE INDEX student_guardians_guardian ON student_guardians(guardian_id);
CREATE UNIQUE INDEX unique_posted_external_reference ON payments(method,reference) WHERE method IN ('BANK','MOBILE_MONEY') AND reference<>'' AND status='POSTED';
