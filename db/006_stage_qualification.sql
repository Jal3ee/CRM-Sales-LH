CREATE FUNCTION crm_lh.stage_qualification_floor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE required_temperature text;
BEGIN
 IF NEW.type<>'potential' OR NEW.outcome<>'open' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
 required_temperature=CASE WHEN NEW.status IN ('Negotiation','LOI','CS/MoU') THEN 'Hot' WHEN NEW.status IN ('Initial Meeting','Proposal Sent') THEN 'Warm' ELSE NULL END;
 IF required_temperature IS NOT NULL AND (coalesce(NEW.data->>'temperature','Cold')='Cold' OR required_temperature='Hot') THEN NEW.data=jsonb_set(NEW.data,'{temperature}',to_jsonb(required_temperature)); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER pipeline_00qualification BEFORE INSERT OR UPDATE ON crm_lh.records FOR EACH ROW EXECUTE FUNCTION crm_lh.stage_qualification_floor();
