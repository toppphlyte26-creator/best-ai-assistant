export const PLANS = Object.freeze({
  founding: { name: 'Founding Local Partner — Starter Launch', monthly: 149, firstMonth: 299, setup: 0, env: 'PAYPAL_PLAN_FOUNDING' },
  starter: { name: 'Tier 1 Starter', monthly: 149, setup: 299, env: 'PAYPAL_PLAN_STARTER' },
  growth: { name: 'Tier 2 Growth', monthly: 299, setup: 499, env: 'PAYPAL_PLAN_GROWTH' },
  enterprise: { name: 'Tier 3 Enterprise', monthly: 599, setup: 999, env: 'PAYPAL_PLAN_ENTERPRISE' }
});
// Preserve historical paid-intro terms for existing subscriptions; new sales have no intro.
export const SALES_PLANS = Object.freeze({
  ...PLANS,
  founding: { name: 'Founding Local Partner', monthly: 149, setup: 0, env: 'PAYPAL_PLAN_FOUNDING' }
});
export function planFor(key) { return Object.hasOwn(PLANS, key || '') ? PLANS[key] : null; }
export function validProviderPlan(provider, expected) {
  const cycles = provider.billing_cycles || [];
  const introductory = expected.firstMonth !== undefined;
  const regular = cycles[introductory ? 1 : 0];
  const fee = provider.payment_preferences?.setup_fee;
  const monthlyCycle = (cycle, type, sequence, total, price) => cycle?.tenure_type === type
    && cycle.sequence === sequence && cycle.total_cycles === total
    && cycle.frequency?.interval_unit === 'MONTH' && cycle.frequency.interval_count === 1
    && cycle.pricing_scheme?.fixed_price?.currency_code === 'USD'
    && Number(cycle.pricing_scheme.fixed_price.value) === price;
  return provider.status === 'ACTIVE' && cycles.length === (introductory ? 2 : 1)
    && (!introductory || monthlyCycle(cycles[0], 'TRIAL', 1, 1, expected.firstMonth))
    && monthlyCycle(regular, 'REGULAR', introductory ? 2 : 1, 0, expected.monthly)
    && Number(fee?.value || 0) === expected.setup && (!fee || fee.currency_code === 'USD')
    && (!provider.taxes || Number(provider.taxes.percentage || 0) === 0)
    && !provider.quantity_supported;
}
