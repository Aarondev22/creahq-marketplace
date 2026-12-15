-- Eigene Shop-Codes: Gültigkeitsdauer und maximale Einlösungen für Wertgutscheine.
ALTER TABLE public.shop_vouchers
  ADD COLUMN IF NOT EXISTS max_uses integer,
  ADD COLUMN IF NOT EXISTS used_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS valid_until timestamptz;

ALTER TABLE public.shop_vouchers DROP CONSTRAINT IF EXISTS shop_vouchers_max_uses_check;
ALTER TABLE public.shop_vouchers
  ADD CONSTRAINT shop_vouchers_max_uses_check CHECK (max_uses IS NULL OR max_uses >= 1);

ALTER TABLE public.shop_vouchers DROP CONSTRAINT IF EXISTS shop_vouchers_used_count_check;
ALTER TABLE public.shop_vouchers
  ADD CONSTRAINT shop_vouchers_used_count_check CHECK (used_count >= 0);

CREATE OR REPLACE FUNCTION public.redeem_shop_voucher(_code text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v public.shop_vouchers%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_account_active() THEN RAISE EXCEPTION 'Bitte mit einem aktiven Konto anmelden.'; END IF;
 SELECT * INTO v FROM public.shop_vouchers WHERE code=upper(trim(_code)) FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT v.active OR v.balance_cents<=0 OR v.seller_id=auth.uid() OR (v.buyer_id IS NOT NULL AND v.buyer_id<>auth.uid()) THEN RAISE EXCEPTION 'Dieser Wertgutschein ist nicht verfügbar.'; END IF;
 IF v.valid_until IS NOT NULL AND v.valid_until<=now() THEN RAISE EXCEPTION 'Dieser Wertgutschein ist abgelaufen.'; END IF;
 IF v.max_uses IS NOT NULL AND v.used_count>=v.max_uses THEN RAISE EXCEPTION 'Dieser Wertgutschein wurde bereits zu oft eingelöst.'; END IF;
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
  IF v.valid_until IS NOT NULL AND v.valid_until<=now() THEN RAISE EXCEPTION 'Der Wertgutschein ist abgelaufen.'; END IF;
  IF v.max_uses IS NOT NULL AND v.used_count>=v.max_uses THEN RAISE EXCEPTION 'Der Wertgutschein wurde bereits zu oft eingelöst.'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.order_items WHERE order_id=o.id AND seller_id=v.seller_id) THEN RAISE EXCEPTION 'Der Wertgutschein gilt nur für Produkte seines Shops.'; END IF;
  UPDATE public.shop_vouchers SET buyer_id=o.buyer_id WHERE id=v.id;
 END IF;
 IF NOT _use_credit AND coalesce(_code,'')='' THEN RETURN 0; END IF;
 FOR v IN SELECT * FROM public.shop_vouchers
   WHERE buyer_id=o.buyer_id AND active AND balance_cents>0
     AND (valid_until IS NULL OR valid_until>now())
     AND (max_uses IS NULL OR used_count<max_uses)
     AND (coalesce(_code,'')='' OR code=upper(trim(_code)))
   ORDER BY id FOR UPDATE LOOP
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
   UPDATE public.shop_vouchers SET used_count=used_count+1 WHERE id=r.voucher_id;
   recorded:=recorded+r.amount_cents;
  END LOOP;
  IF recorded<>NEW.shop_credit_cents THEN RAISE EXCEPTION 'Guthabenabrechnung unvollständig.'; END IF;
 END IF;
 IF OLD.status='pending' AND NEW.status IN('paid','fulfilled','cancelled') THEN DELETE FROM public.shop_credit_reservations WHERE order_id=NEW.id; END IF;
 RETURN NEW;
END $$;
