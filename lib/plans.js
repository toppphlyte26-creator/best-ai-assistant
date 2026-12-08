export const PLANS = Object.freeze({
  founding: { name: 'Founding Local Partner', monthly: 299, setup: 0, env: 'PAYPAL_PLAN_FOUNDING' },
  starter: { name: 'Tier 1 Starter', monthly: 149, setup: 299, env: 'PAYPAL_PLAN_STARTER' },
  growth: { name: 'Tier 2 Growth', monthly: 299, setup: 499, env: 'PAYPAL_PLAN_GROWTH' },
  enterprise: { name: 'Tier 3 Enterprise', monthly: 599, setup: 999, env: 'PAYPAL_PLAN_ENTERPRISE' }
});
export function planFor(key) { return Object.hasOwn(PLANS, key || '') ? PLANS[key] : null; }
export function validProviderPlan(provider, expected) {
  const cycles = provider.billing_cycles || [];
  const regular = cycles[0]; const fee = provider.payment_preferences?.setup_fee;
  return provider.status === 'ACTIVE' && cycles.length === 1 && regular.tenure_type === 'REGULAR'
    && regular.frequency?.interval_unit === 'MONTH' && regular.frequency.interval_count === 1
    && regular.total_cycles === 0 && regular.pricing_scheme?.fixed_price?.currency_code === 'USD'
    && Number(regular.pricing_scheme.fixed_price.value) === expected.monthly
    && Number(fee?.value || 0) === expected.setup && (!fee || fee.currency_code === 'USD')
    && (!provider.taxes || Number(provider.taxes.percentage || 0) === 0)
    && !provider.quantity_supported;
}
