-- Regeln, die auch dann gelten, wenn die Anwendung einen Fehler macht.

-- Anbieter, Umgebung, Projekt, Betrag und Währung stehen beim Anlegen fest.
CREATE FUNCTION ayvo_payment_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW."provider" IS DISTINCT FROM OLD."provider" OR NEW."environment" IS DISTINCT FROM OLD."environment" THEN
    RAISE EXCEPTION 'provider und environment sind unveränderlich';
  END IF;
  IF TG_TABLE_NAME = 'Payment' THEN
    IF NEW."projectId" IS DISTINCT FROM OLD."projectId" OR NEW."amountMinor" IS DISTINCT FROM OLD."amountMinor" OR NEW."currency" IS DISTINCT FROM OLD."currency" THEN
      RAISE EXCEPTION 'Projekt, Betrag und Währung einer Zahlung sind unveränderlich';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER payment_immutable BEFORE UPDATE ON "Payment" FOR EACH ROW EXECUTE FUNCTION ayvo_payment_immutable();
CREATE TRIGGER subscription_immutable BEFORE UPDATE ON "Subscription" FOR EACH ROW EXECUTE FUNCTION ayvo_payment_immutable();
CREATE TRIGGER refund_immutable BEFORE UPDATE ON "Refund" FOR EACH ROW EXECUTE FUNCTION ayvo_payment_immutable();
CREATE TRIGGER attempt_immutable BEFORE UPDATE ON "ProviderAttempt" FOR EACH ROW EXECUTE FUNCTION ayvo_payment_immutable();

-- DEMO gehört immer zum Demo-Anbieter, TEST und LIVE immer zu Mollie.
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_provider_env" CHECK (("environment" = 'DEMO') = ("provider" = 'DEMO'));
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_provider_env" CHECK (("environment" = 'DEMO') = ("provider" = 'DEMO'));
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_provider_env" CHECK (("environment" = 'DEMO') = ("provider" = 'DEMO'));
ALTER TABLE "ProviderAttempt" ADD CONSTRAINT "ProviderAttempt_provider_env" CHECK (("environment" = 'DEMO') = ("provider" = 'DEMO'));

-- Beträge
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amount" CHECK ("amountMinor" > 0 AND "refundedMinor" >= 0 AND "refundedMinor" <= "amountMinor");
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_amount" CHECK ("amountMinor" > 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_amount" CHECK ("amountMinor" > 0);
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_amount" CHECK ("amountMinor" > 0);
