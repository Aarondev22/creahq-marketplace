ALTER TABLE public.conversations DROP CONSTRAINT IF EXISTS conversations_buyer_id_seller_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS conversations_product_pair_unique ON public.conversations(buyer_id,seller_id,listing_id) NULLS NOT DISTINCT;
ALTER TABLE public.private_offers ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS campaign_opt_in boolean NOT NULL DEFAULT false;
ALTER TABLE public.listing_files ADD COLUMN IF NOT EXISTS sha256 text, ADD COLUMN IF NOT EXISTS size_bytes bigint, ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at timestamptz, ADD COLUMN IF NOT EXISTS download_consent_at timestamptz, ADD COLUMN IF NOT EXISTS download_consent_version text;
ALTER TABLE public.order_items ADD COLUMN IF NOT EXISTS title_snapshot text, ADD COLUMN IF NOT EXISTS platform_fee_cents integer, ADD COLUMN IF NOT EXISTS payout_cents integer, ADD COLUMN IF NOT EXISTS fee_rate integer, ADD COLUMN IF NOT EXISTS offer_id uuid;

CREATE TABLE public.user_blocks (blocker_id uuid NOT NULL, blocked_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(blocker_id,blocked_id), CHECK(blocker_id<>blocked_id));
GRANT SELECT,INSERT,DELETE ON public.user_blocks TO authenticated;
GRANT ALL ON public.user_blocks TO service_role;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_blocks ON public.user_blocks FOR ALL TO authenticated USING(blocker_id=auth.uid()) WITH CHECK(blocker_id=auth.uid() AND public.is_account_active());
CREATE TABLE public.order_files (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES public.orders(id), listing_id uuid NOT NULL, file_path text NOT NULL, file_name text NOT NULL, sha256 text NOT NULL, size_bytes bigint NOT NULL);
GRANT SELECT ON public.order_files TO authenticated;
GRANT ALL ON public.order_files TO service_role;
ALTER TABLE public.order_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY buyer_order_files ON public.order_files FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.orders o WHERE o.id=order_id AND o.buyer_id=auth.uid() AND o.status IN ('paid','fulfilled')));

CREATE OR REPLACE FUNCTION public.guard_profile_pro() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE privileged boolean := current_user IN ('postgres','service_role') OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'founder'); active_pro boolean; max_badges integer;
BEGIN
 IF NOT privileged THEN
  IF TG_OP='INSERT' AND (NEW.is_pro OR NEW.banned OR NEW.is_verified OR NEW.pro_expires_at IS NOT NULL OR NEW.suspended_until IS NOT NULL) THEN RAISE EXCEPTION 'Geschützte Kontofelder.'; END IF;
  IF TG_OP='UPDATE' AND (NEW.is_pro IS DISTINCT FROM OLD.is_pro OR NEW.pro_expires_at IS DISTINCT FROM OLD.pro_expires_at OR NEW.banned IS DISTINCT FROM OLD.banned OR NEW.suspended_until IS DISTINCT FROM OLD.suspended_until OR NEW.is_verified IS DISTINCT FROM OLD.is_verified) THEN RAISE EXCEPTION 'Kontostatus darf nur das CreaHQ-System ändern.'; END IF;
 END IF;
 active_pro := NEW.is_pro AND (NEW.pro_expires_at IS NULL OR NEW.pro_expires_at>now()); max_badges := CASE WHEN active_pro THEN 5 ELSE 3 END;
 IF jsonb_typeof(NEW.shop_badges)<>'array' OR jsonb_array_length(NEW.shop_badges)>max_badges THEN RAISE EXCEPTION 'Maximal % Badges erlaubt.',max_badges; END IF;
 IF NOT active_pro AND NOT privileged AND (coalesce(NEW.shop_theme->>'mode','code')='blocks' OR coalesce(jsonb_array_length(NEW.shop_theme->'blocks'),0)>0 OR NEW.shop_theme->>'template' IS NOT NULL OR coalesce(NEW.shop_theme->>'cardFx','none') NOT IN ('none','lift','tilt')) THEN RAISE EXCEPTION 'Diese Shop-Bausteine benötigen aktives Pro.'; END IF;
 RETURN NEW;
END $$;

REVOKE UPDATE,DELETE ON public.messages FROM authenticated,anon;
REVOKE DELETE ON public.conversations FROM authenticated,anon;
CREATE POLICY immutable_messages_update ON public.messages AS RESTRICTIVE FOR UPDATE TO authenticated USING(false) WITH CHECK(false);
CREATE POLICY immutable_messages_delete ON public.messages AS RESTRICTIVE FOR DELETE TO authenticated USING(false);
CREATE POLICY evidence_conversations_delete ON public.conversations AS RESTRICTIVE FOR DELETE TO authenticated USING(false);
CREATE OR REPLACE FUNCTION public.guard_conversation_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.buyer_id<>auth.uid() AND current_user NOT IN ('postgres','service_role') THEN RAISE EXCEPTION 'Ungültiger Käufer.'; END IF;
  IF NEW.buyer_id=NEW.seller_id OR NOT EXISTS(SELECT 1 FROM public.listings WHERE id=NEW.listing_id AND seller_id=NEW.seller_id AND status='published') THEN RAISE EXCEPTION 'Ungültiger Produkt-Chat.'; END IF;
 ELSE
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.buyer_id IS DISTINCT FROM OLD.buyer_id OR NEW.seller_id IS DISTINCT FROM OLD.seller_id OR NEW.listing_id IS DISTINCT FROM OLD.listing_id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN RAISE EXCEPTION 'Chat-Zuordnung ist unveränderbar.'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER conversation_evidence BEFORE INSERT OR UPDATE ON public.conversations FOR EACH ROW EXECUTE FUNCTION public.guard_conversation_evidence();
CREATE OR REPLACE FUNCTION public.chat_allowed(_a uuid,_b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT NOT EXISTS(SELECT 1 FROM public.user_blocks WHERE (blocker_id=_a AND blocked_id=_b) OR (blocker_id=_b AND blocked_id=_a)); $$;
REVOKE ALL ON FUNCTION public.chat_allowed(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.chat_allowed(uuid,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.guard_message_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE c public.conversations%ROWTYPE; n integer;
BEGIN
 IF current_user IN ('postgres','service_role') THEN RETURN NEW; END IF;
 SELECT * INTO c FROM public.conversations WHERE id=NEW.conversation_id;
 IF NOT FOUND OR NEW.sender_id<>auth.uid() OR auth.uid() NOT IN(c.buyer_id,c.seller_id) OR NOT public.chat_allowed(c.buyer_id,c.seller_id) THEN RAISE EXCEPTION 'Dieser Chat ist gesperrt.'; END IF;
 IF NOT public.is_account_active() OR length(trim(NEW.body)) NOT BETWEEN 1 AND 4000 THEN RAISE EXCEPTION 'Nachricht ungültig.'; END IF;
 IF NEW.kind NOT IN ('text','offer') THEN RAISE EXCEPTION 'Systemnachrichten sind geschützt.'; END IF;
 IF NEW.kind='offer' AND NOT EXISTS(SELECT 1 FROM public.private_offers WHERE id=NEW.offer_id AND created_by=auth.uid() AND conversation_id=c.id) THEN RAISE EXCEPTION 'Ungültiges Angebot.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('chat:'||auth.uid()::text)::bigint);
 SELECT count(*) INTO n FROM public.messages WHERE sender_id=auth.uid() AND created_at>now()-interval '1 minute';
 IF n>=20 THEN RAISE EXCEPTION 'Zu viele Nachrichten. Bitte kurz warten.'; END IF;
 NEW.created_at:=now(); RETURN NEW;
END $$;
CREATE TRIGGER message_evidence BEFORE INSERT ON public.messages FOR EACH ROW EXECUTE FUNCTION public.guard_message_evidence();
CREATE OR REPLACE FUNCTION public.guard_offer_evidence() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE c public.conversations%ROWTYPE; k public.listing_kind; trusted boolean:=current_user IN ('postgres','service_role');
BEGIN
 SELECT * INTO c FROM public.conversations WHERE id=NEW.conversation_id;
 IF NOT FOUND OR c.listing_id IS DISTINCT FROM NEW.listing_id OR c.buyer_id<>NEW.buyer_id OR c.seller_id<>NEW.seller_id THEN RAISE EXCEPTION 'Angebot gehört nicht zu diesem Chat.'; END IF;
 IF NOT trusted AND (auth.uid() NOT IN(c.buyer_id,c.seller_id) OR NOT public.chat_allowed(c.buyer_id,c.seller_id)) THEN RAISE EXCEPTION 'Keine Berechtigung.'; END IF;
 IF TG_OP='INSERT' THEN
  IF NOT trusted AND (NEW.created_by IS DISTINCT FROM auth.uid() OR NEW.accepted_at IS NOT NULL OR NEW.declined_at IS NOT NULL OR NEW.withdrawn_at IS NOT NULL OR NEW.redeemed_at IS NOT NULL) THEN RAISE EXCEPTION 'Ungültiger Angebotsstatus.'; END IF;
  SELECT kind INTO k FROM public.listings WHERE id=NEW.listing_id;
  IF NEW.price_cents<50 OR NEW.qty<1 OR (k='digital' AND NEW.qty<>1) OR NEW.expires_at<=now() OR NEW.expires_at>now()+interval '30 days' OR length(coalesce(NEW.note,''))>1000 THEN RAISE EXCEPTION 'Preisvorschlag ungültig (mindestens 0,50 €, Digitalmenge 1).'; END IF;
  NEW.created_at:=now(); RETURN NEW;
 END IF;
 IF trusted THEN RETURN NEW; END IF;
 IF (to_jsonb(NEW)-ARRAY['accepted_at','declined_at','withdrawn_at','redeemed_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['accepted_at','declined_at','withdrawn_at','redeemed_at']) OR NEW.redeemed_at IS DISTINCT FROM OLD.redeemed_at THEN RAISE EXCEPTION 'Angebotsdaten sind unveränderbar.'; END IF;
 IF OLD.accepted_at IS NOT NULL OR OLD.declined_at IS NOT NULL OR OLD.withdrawn_at IS NOT NULL OR OLD.expires_at<=now() THEN RAISE EXCEPTION 'Angebot ist nicht mehr offen.'; END IF;
 IF NEW.withdrawn_at IS NOT NULL THEN
  IF auth.uid() IS DISTINCT FROM OLD.created_by OR NEW.accepted_at IS NOT NULL OR NEW.declined_at IS NOT NULL THEN RAISE EXCEPTION 'Nur der Ersteller darf zurückziehen.'; END IF; NEW.withdrawn_at:=now();
 ELSE
  IF auth.uid()=OLD.created_by OR (NEW.accepted_at IS NULL)=(NEW.declined_at IS NULL) THEN RAISE EXCEPTION 'Nur der andere Gesprächspartner darf antworten.'; END IF;
  IF NEW.accepted_at IS NOT NULL THEN NEW.accepted_at:=now(); ELSE NEW.declined_at:=now(); END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER offer_evidence BEFORE INSERT OR UPDATE ON public.private_offers FOR EACH ROW EXECUTE FUNCTION public.guard_offer_evidence();
CREATE OR REPLACE FUNCTION public.record_offer_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE body_text text;
BEGIN
 IF TG_OP='INSERT' THEN body_text:='Preisvorschlag: '||to_char(NEW.price_cents/100.0,'FM999999990.00')||' € Gesamtpreis für '||NEW.qty||' Stück';
 ELSIF NEW.withdrawn_at IS DISTINCT FROM OLD.withdrawn_at THEN body_text:='Preisvorschlag zurückgezogen';
 ELSIF NEW.accepted_at IS DISTINCT FROM OLD.accepted_at THEN body_text:='Preisvorschlag angenommen';
 ELSIF NEW.declined_at IS DISTINCT FROM OLD.declined_at THEN body_text:='Preisvorschlag abgelehnt';
 ELSE RETURN NEW; END IF;
 INSERT INTO public.messages(conversation_id,sender_id,body,kind,offer_id) VALUES(NEW.conversation_id,coalesce(auth.uid(),NEW.created_by,NEW.seller_id),body_text,'offer',NEW.id); RETURN NEW;
END $$;
CREATE TRIGGER record_offer_event AFTER INSERT OR UPDATE ON public.private_offers FOR EACH ROW EXECUTE FUNCTION public.record_offer_event();
REVOKE INSERT ON public.orders FROM authenticated,anon;
REVOKE INSERT,UPDATE,DELETE ON public.seller_payment_accounts FROM authenticated,anon;
CREATE POLICY verified_files_insert ON public.listing_files AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(false);
CREATE POLICY immutable_files_update ON public.listing_files AS RESTRICTIVE FOR UPDATE TO authenticated USING(false) WITH CHECK(false);
CREATE POLICY immutable_files_delete ON public.listing_files AS RESTRICTIVE FOR DELETE TO authenticated USING(false);
CREATE POLICY immutable_download_objects_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(bucket_id<>'listing-files') WITH CHECK(bucket_id<>'listing-files');
CREATE POLICY immutable_download_objects_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(bucket_id<>'listing-files');

CREATE OR REPLACE FUNCTION public.record_paid_fees() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item record; pro boolean; sales integer; rate integer; fee integer;
BEGIN
 IF NEW.status IN ('paid','fulfilled') AND OLD.status='pending' THEN
  NEW.paid_at:=now();
  FOR item IN SELECT * FROM public.order_items WHERE order_id=NEW.id ORDER BY seller_id,id LOOP
   PERFORM pg_advisory_xact_lock(hashtext('fees:'||item.seller_id::text)::bigint);
   SELECT is_pro AND (pro_expires_at IS NULL OR pro_expires_at>now()) INTO pro FROM public.profiles WHERE id=item.seller_id;
   SELECT count(*) INTO sales FROM public.order_items i JOIN public.orders o ON o.id=i.order_id WHERE i.seller_id=item.seller_id AND o.status IN ('paid','fulfilled') AND o.paid_at>=date_trunc('month',now());
   rate:=CASE WHEN pro THEN 10 ELSE 15 END-least(4,sales/25);
   fee:=CASE WHEN item.unit_price_cents=0 THEN 0 ELSE least(item.unit_price_cents*item.qty,greatest(CASE WHEN pro THEN 50 ELSE 60 END,round(item.unit_price_cents*item.qty*rate/100.0)::integer+CASE WHEN pro THEN 30 ELSE 40 END)) END;
   UPDATE public.order_items SET platform_fee_cents=fee,payout_cents=unit_price_cents*qty-fee,fee_rate=rate WHERE id=item.id;
  END LOOP;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER record_paid_fees BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.record_paid_fees();
CREATE OR REPLACE FUNCTION public.public_listing_sales() RETURNS TABLE(listing_id uuid,sales bigint,recent_sales bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT i.listing_id,count(*),count(*) FILTER(WHERE o.paid_at>now()-interval '7 days') FROM public.order_items i JOIN public.orders o ON o.id=i.order_id JOIN public.listings l ON l.id=i.listing_id WHERE o.status IN ('paid','fulfilled') AND l.status='published' AND l.moderation_status='approved' GROUP BY i.listing_id;
$$;
REVOKE ALL ON FUNCTION public.public_listing_sales() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_listing_sales() TO anon,authenticated,service_role;
