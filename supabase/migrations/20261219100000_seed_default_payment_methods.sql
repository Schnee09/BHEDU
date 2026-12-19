-- Seed default Vietnamese payment methods idempotently if missing.
INSERT INTO public.payment_methods (name, type, description, requires_reference, is_active)
SELECT v.name, v.type, v.description, v.requires_reference, v.is_active
FROM (
  VALUES
    ('Tiền mặt', 'cash'::public.payment_method_type, 'Thu học phí trực tiếp bằng tiền mặt tại trung tâm', false, true),
    ('Chuyển khoản ngân hàng', 'bank_transfer'::public.payment_method_type, 'Thanh toán chuyển khoản ngân hàng và đối soát sao kê', true, true),
    ('Ví điện tử', 'digital_wallet'::public.payment_method_type, 'Thanh toán qua ví điện tử (MoMo, ZaloPay, VNPay...)', true, true)
) AS v(name, type, description, requires_reference, is_active)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.payment_methods pm
  WHERE pm.type = v.type
    AND pm.is_active = true
);
