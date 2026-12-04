CREATE TABLE public.shop_vouchers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE,
 seller_id uuid NOT NULL, buyer_id uuid, amount_cents integer NOT NULL CHECK(amount_cents>0 AND amount_cents<=10000000),
 balance_cents integer NOT NULL CHECK(balance_cents>=0), active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(balance_cents<=amount_cents)
);
GRANT SELECT ON public.shop_vouchers TO authenticated;
GRANT ALL ON public.shop_vouchers TO service_role;
ALTER TABLE public.shop_vouchers ENABLE ROW LEVEL SECURITY;
CREATE POLICY voucher_parties ON public.shop_vouchers FOR SELECT TO authenticated USING(public.is_account_active() AND auth.uid() IN(seller_id,buyer_id));
CREATE TABLE public.shop_credit_reservations (
 order_id uuid NOT NULL REFERENCES public.orders(id), voucher_id uuid NOT NULL REFERENCES public.shop_vouchers(id),
 amount_cents integer NOT NULL CHECK(amount_cents>0), expires_at timestamptz NOT NULL DEFAULT(now()+interval '24 hours'),
 PRIMARY KEY(order_id,voucher_id)
);
GRANT ALL ON public.shop_credit_reservations TO service_role;
ALTER TABLE public.shop_credit_reservations ENABLE ROW LEVEL SECURITY;
CREATE INDEX credit_reservation_voucher ON public.shop_credit_reservations(voucher_id);
CREATE TABLE public.shop_credit_spends (
 order_id uuid NOT NULL REFERENCES public.orders(id), voucher_id uuid NOT NULL REFERENCES public.shop_vouchers(id),
 amount_cents integer NOT NULL CHECK(amount_cents>0), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(order_id,voucher_id)
);
GRANT SELECT ON public.shop_credit_spends TO authenticated;
GRANT ALL ON public.shop_credit_spends TO service_role;
ALTER TABLE public.shop_credit_spends ENABLE ROW LEVEL SECURITY;
CREATE POLICY credit_spend_parties ON public.shop_credit_spends FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.shop_vouchers v WHERE v.id=voucher_id AND auth.uid() IN(v.seller_id,v.buyer_id)));
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS shop_credit_cents integer NOT NULL DEFAULT 0;

-- Existing permissive policies were OR-ed together; restrictive policies bind them to the actual parties.
CREATE POLICY order_privacy ON public.orders AS RESTRICTIVE FOR SELECT TO authenticated USING(buyer_id=auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'founder'));
CREATE POLICY order_insert_safety ON public.orders AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(buyer_id=auth.uid() AND status='pending' AND stripe_session_id IS NULL AND NOT discount_usage_recorded AND shop_credit_cents=0);
CREATE POLICY item_privacy ON public.order_items AS RESTRICTIVE FOR SELECT TO authenticated USING(seller_id=auth.uid() OR EXISTS(SELECT 1 FROM public.orders o WHERE o.id=order_id AND o.buyer_id=auth.uid()) OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'founder'));
CREATE POLICY discount_privacy ON public.discount_codes AS RESTRICTIVE FOR SELECT TO authenticated USING(owner_id=auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'founder'));
REVOKE INSERT,UPDATE,DELETE ON public.discount_codes FROM authenticated;

CREATE OR REPLACE FUNCTION public.guard_blocked_purchase() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE buyer uuid;
BEGIN
 SELECT buyer_id INTO buyer FROM public.orders WHERE id=NEW.order_id;
 IF EXISTS(SELECT 1 FROM public.user_blocks WHERE blocker_id=NEW.seller_id AND blocked_id=buyer) THEN RAISE EXCEPTION 'Ein oder mehrere Verkäufer in deinem Warenkorb akzeptieren keine Bestellungen von deinem Konto.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER blocked_purchase BEFORE INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.guard_blocked_purchase();

CREATE OR REPLACE FUNCTION public.redeem_shop_voucher(_code text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v public.shop_vouchers%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_account_active() THEN RAISE EXCEPTION 'Bitte mit einem aktiven Konto anmelden.'; END IF;
 SELECT * INTO v FROM public.shop_vouchers WHERE code=upper(trim(_code)) FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT v.active OR v.balance_cents<=0 OR v.seller_id=auth.uid() OR (v.buyer_id IS NOT NULL AND v.buyer_id<>auth.uid()) THEN RAISE EXCEPTION 'Dieser Wertgutschein ist nicht verfügbar.'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_blocks WHERE blocker_id=v.seller_id AND blocked_id=auth.uid()) THEN RAISE EXCEPTION 'Dieser Shop nimmt keine neuen Bestellungen von dir an.'; END IF;
 UPDATE public.shop_vouchers SET buyer_id=auth.uid() WHERE id=v.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.redeem_shop_voucher(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.redeem_shop_voucher(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.prepare_shop_credit(_order_id uuid,_code text,_use_credit boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.orders%ROWTYPE; v public.shop_vouchers%ROWTYPE; item record; available integer; spent integer; total_spent integer:=0; held integer; take integer;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=_order_id FOR UPDATE;
 IF NOT FOUND OR o.status<>'pending' OR o.stripe_session_id IS NOT NULL THEN RAISE EXCEPTION 'Bestellung nicht verfügbar.'; END IF;
 IF EXISTS(SELECT 1 FROM public.shop_credit_reservations WHERE order_id=o.id) THEN RAISE EXCEPTION 'Guthaben bereits reserviert.'; END IF;
 IF coalesce(_code,'')<>'' THEN
  SELECT * INTO v FROM public.shop_vouchers WHERE code=upper(trim(_code)) FOR UPDATE;
  IF NOT FOUND OR NOT v.active OR v.balance_cents<=0 OR (v.buyer_id IS NOT NULL AND v.buyer_id<>o.buyer_id) OR v.seller_id=o.buyer_id THEN RAISE EXCEPTION 'Der Wertgutschein ist ungültig oder bereits eingelöst.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id AND seller_id=v.seller_id) THEN RAISE EXCEPTION 'Der Wertgutschein gilt nur für Produkte seines Shops.'; END IF;
  UPDATE public.shop_vouchers SET buyer_id=o.buyer_id WHERE id=v.id;
 END IF;
 IF NOT _use_credit AND coalesce(_code,'')='' THEN RETURN 0; END IF;
 FOR v IN SELECT * FROM public.shop_vouchers WHERE buyer_id=o.buyer_id AND active AND balance_cents>0 AND (coalesce(_code,'')='' OR code=upper(trim(_code))) ORDER BY id FOR UPDATE LOOP
  IF EXISTS(SELECT 1 FROM public.user_blocks WHERE blocker_id=v.seller_id AND blocked_id=o.buyer_id) THEN RAISE EXCEPTION 'Dieser Shop nimmt keine neuen Bestellungen von dir an.'; END IF;
  SELECT coalesce(sum(amount_cents),0)::integer INTO held FROM public.shop_credit_reservations WHERE voucher_id=v.id AND expires_at>now();
  available:=greatest(0,v.balance_cents-held); spent:=0;
  FOR item IN SELECT * FROM public.order_items WHERE order_id=o.id AND seller_id=v.seller_id ORDER BY id LOOP
   IF item.qty<>1 THEN RAISE EXCEPTION 'Shop-Guthaben gilt derzeit ausschließlich für digitale Produkte mit Menge 1.'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.listings WHERE id=item.listing_id AND kind='digital') THEN RAISE EXCEPTION 'Shop-Guthaben gilt ausschließlich für digitale Produkte.'; END IF;
   take:=least(available,item.unit_price_cents);
   IF take>0 THEN UPDATE public.order_items SET unit_price_cents=unit_price_cents-take WHERE id=item.id; available:=available-take; spent:=spent+take; END IF;
  END LOOP;
  IF spent>0 THEN INSERT INTO public.shop_credit_reservations(order_id,voucher_id,amount_cents) VALUES(o.id,v.id,spent); total_spent:=total_spent+spent; END IF;
 END LOOP;
 IF coalesce(_code,'')<>'' AND total_spent=0 THEN RAISE EXCEPTION 'Dieses Guthaben ist aufgebraucht oder für einen anderen Kauf reserviert.'; END IF;
 UPDATE public.orders SET total_cents=total_cents-total_spent,shop_credit_cents=total_spent WHERE id=o.id;
 RETURN total_spent;
END $$;
REVOKE ALL ON FUNCTION public.prepare_shop_credit(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_shop_credit(uuid,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.settle_shop_credit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; recorded integer:=0;
BEGIN
 IF OLD.status='pending' AND NEW.status IN('paid','fulfilled') THEN
  FOR r IN SELECT * FROM public.shop_credit_reservations WHERE order_id=NEW.id ORDER BY voucher_id FOR UPDATE LOOP
   IF r.expires_at<=now() THEN RAISE EXCEPTION 'Guthabenreservierung abgelaufen.'; END IF;
   UPDATE public.shop_vouchers SET balance_cents=balance_cents-r.amount_cents WHERE id=r.voucher_id AND buyer_id=NEW.buyer_id AND balance_cents>=r.amount_cents;
   IF NOT FOUND THEN RAISE EXCEPTION 'Guthaben nicht verfügbar.'; END IF;
   INSERT INTO public.shop_credit_spends(order_id,voucher_id,amount_cents) VALUES(NEW.id,r.voucher_id,r.amount_cents);
   recorded:=recorded+r.amount_cents;
  END LOOP;
  IF recorded<>NEW.shop_credit_cents THEN RAISE EXCEPTION 'Guthabenabrechnung unvollständig.'; END IF;
 END IF;
 IF OLD.status='pending' AND NEW.status IN('paid','fulfilled','cancelled') THEN DELETE FROM public.shop_credit_reservations WHERE order_id=NEW.id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER settle_shop_credit BEFORE UPDATE OF status ON public.orders FOR EACH ROW EXECUTE FUNCTION public.settle_shop_credit();

CREATE OR REPLACE FUNCTION public.reserve_discount_code(_code_id uuid,_order_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.discount_codes%ROWTYPE; held integer;
BEGIN
 SELECT * INTO c FROM public.discount_codes WHERE id=_code_id FOR UPDATE;
 IF NOT FOUND OR NOT c.active OR c.scope NOT IN('global','shop') OR c.kind NOT IN('percent','fixed') OR (c.kind='percent' AND c.amount NOT BETWEEN 1 AND 100) OR c.amount<=0 OR c.valid_from>now() OR (c.valid_until IS NOT NULL AND c.valid_until<=now()) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.orders WHERE id=_order_id AND discount_code_id=_code_id AND status='pending') THEN RETURN false; END IF;
 DELETE FROM public.discount_code_reservations WHERE expires_at<=now();
 SELECT count(*) INTO held FROM public.discount_code_reservations WHERE discount_code_id=_code_id AND expires_at>now() AND order_id<>_order_id;
 IF c.max_uses IS NOT NULL AND c.used_count+held>=c.max_uses THEN RETURN false; END IF;
 INSERT INTO public.discount_code_reservations(order_id,discount_code_id,expires_at) VALUES(_order_id,_code_id,now()+interval '24 hours') ON CONFLICT(order_id) DO NOTHING;
 RETURN EXISTS(SELECT 1 FROM public.discount_code_reservations WHERE order_id=_order_id AND discount_code_id=_code_id);
END $$;
REVOKE ALL ON FUNCTION public.reserve_discount_code(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_discount_code(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.complete_free_checkout(_order_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=_order_id FOR UPDATE;
 IF NOT FOUND OR o.total_cents<>0 OR o.stripe_session_id IS NOT NULL THEN RETURN false; END IF;
 IF o.status IN('paid','fulfilled') THEN RETURN true; END IF;
 IF o.status<>'pending' THEN RETURN false; END IF;
 IF o.discount_code_id IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.discount_code_reservations WHERE order_id=o.id AND discount_code_id=o.discount_code_id AND expires_at>now() FOR UPDATE) THEN RETURN false; END IF;
  UPDATE public.discount_codes SET used_count=used_count+1 WHERE id=o.discount_code_id;
 END IF;
 UPDATE public.orders SET status='paid',discount_usage_recorded=(discount_code_id IS NOT NULL) WHERE id=o.id;
 DELETE FROM public.discount_code_reservations WHERE order_id=o.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.complete_free_checkout(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.complete_free_checkout(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_shop_code_access() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF current_user NOT IN('postgres','service_role') AND (TG_OP='INSERT' OR NEW.shop_theme IS DISTINCT FROM OLD.shop_theme) AND NOT(NEW.is_pro AND (NEW.pro_expires_at IS NULL OR NEW.pro_expires_at>now())) AND (coalesce(NEW.shop_theme->>'customHtml','')<>'' OR coalesce(NEW.shop_theme->>'customCss','')<>'' OR coalesce(NEW.shop_theme->>'mode','code')='blocks' OR coalesce(jsonb_array_length(NEW.shop_theme->'blocks'),0)>0) THEN RAISE EXCEPTION 'Eigener Code und Bausteine benötigen aktives Pro.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER shop_code_access BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_shop_code_access();