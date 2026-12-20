(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const planKeys = new Set(['founding', 'starter', 'growth', 'enterprise']);
  function setup(plan) {
    if (planKeys.has(plan)) window.location.assign(`${window.location.origin}/dashboard.html?plan=${plan}`);
  }
  document.querySelectorAll('[data-plan]').forEach(button => {
    button.addEventListener('click', () => setup(button.dataset.plan));
  });
  $('onboardingForm').addEventListener('submit', event => {
    event.preventDefault();
    setup($('onboardPlan').value);
  });

  // The public simulator never calls a model, saves a lead, or sends personal data.
  let profile;
  let sampleInquiry = '';
  function configure() {
    profile = Object.fromEntries(['Name', 'Trade', 'Zips', 'Hours', 'Pricing'].map(key => [key.toLowerCase(), $('biz' + key).value.trim()]));
    $('chatHeaderBizName').textContent = profile.name || 'Sample Business';
    $('summaryZips').textContent = profile.zips || 'Not configured';
    $('summaryHours').textContent = profile.hours || 'Not configured';
    $('chatHeaderMeta').textContent = `ZIPs: ${profile.zips || 'Not configured'} • ${profile.hours || 'Not configured'}`;
  }
  function maskPhones(text) {
    return String(text).replace(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, match => '***-***-' + match.replace(/\D/g, '').slice(-4));
  }
  function addMessage(role, text) {
    const message = document.createElement('p');
    message.className = 'demo-message demo-' + role;
    message.textContent = (role === 'user' ? 'You: ' : 'Scripted demo: ') + maskPhones(text);
    $('chatMessages').appendChild(message);
    while ($('chatMessages').children.length > 40) $('chatMessages').firstElementChild.remove();
    $('chatMessages').scrollTop = $('chatMessages').scrollHeight;
  }
  function reset() {
    $('chatMessages').replaceChildren();
    $('chatInput').value = '';
    $('leadFeedContent').textContent = 'Choose the callback scenario to see a fictional inquiry. Nothing here is saved or delivered.';
    $('leadCopyStatus').textContent = '';
    $('copyLeadBtn').disabled = true;
    sampleInquiry = '';
    $('summaryInquiries').textContent = '0';
    addMessage('assistant', `Welcome to the ${profile.name || 'Sample Business'} simulator. Ask about the sample hours, ZIPs, or pricing. No live AI, inquiries, or dispatch. Use fictional details only.`);
  }
  function answer(question) {
    if (/\b(gas|smoke|fire|carbon monoxide|flood|flooding|emergency|sparks)\b/i.test(question)) {
      return 'If there may be immediate danger, leave the area and contact local emergency services from safety. This simulator cannot dispatch help, monitor requests, or confirm anyone is coming.';
    }
    if (/\b(call|callback|phone|name|address|contact)\b/i.test(question) || /\d{3}[-.\s]?\d{3}[-.\s]?\d{4}/.test(question)) {
      return 'No inquiry was saved or sent. The live widget uses a separate consented callback form. Please do not enter personal details in this public demo.';
    }
    if (/\b(price|pricing|cost|quote|fee)\b/i.test(question)) return `Sample pricing policy: ${profile.pricing || 'Contact the business for pricing.'} This is not a real quote.`;
    const zip = question.match(/\b\d{5}\b/)?.[0];
    if (zip) {
      const covered = profile.zips.match(/\b\d{5}\b/g) || [];
      return `Sample ZIP ${zip} is ${covered.includes(zip) ? 'listed' : 'not listed'} in the configured demo service area. Sample hours: ${profile.hours || 'Not configured'}. Confirm actual availability with the business.`;
    }
    if (/\b(zip|zips|area|areas|service|hours|open|weekend)\b/i.test(question)) return `Sample services: ${profile.trade || 'Not configured'}. Sample service area: ${profile.zips || 'Not configured'}. Sample hours: ${profile.hours || 'Not configured'}. This is not live availability.`;
    return `This is a scripted demonstration for ${profile.name || 'Sample Business'}, not a live AI response. Try asking about ZIP codes, hours, or pricing. Nothing is saved or dispatched.`;
  }
  function chat(question) {
    const value = question.trim().slice(0, 2000);
    if (!value) return;
    addMessage('user', value);
    addMessage('assistant', answer(value));
  }
  $('businessConfigForm').addEventListener('submit', event => {
    event.preventDefault();
    configure();
    reset();
    $('configStatusMsg').textContent = 'Demo updated in this tab only. No business profile was saved.';
  });
  $('chatForm').addEventListener('submit', event => {
    event.preventDefault();
    chat($('chatInput').value);
    $('chatInput').value = '';
  });
  $('resetChatBtn').addEventListener('click', reset);
  document.querySelectorAll('[data-scenario]').forEach(button => {
    button.addEventListener('click', () => {
      const scenario = button.dataset.scenario;
      const questions = {
        'zip-hours': `What are your service ZIP codes and hours?`,
        pricing: 'What is your pricing policy?',
        lead: 'How does a callback inquiry work?',
        emergency: 'What should I do if I smell gas?'
      };
      chat(questions[scenario] || 'How does this demo work?');
      if (scenario === 'lead') {
        sampleInquiry = `FICTIONAL SAMPLE — NOT SAVED OR DELIVERED\nBusiness: ${profile.name || 'Sample Business'}\nName: Fictional Customer\nPhone: ***-***-0194\nAddress: Example address (not a service request)\nMessage: Sample callback question\nA real inquiry needs consent in the separate live form. No booking or dispatch is confirmed.`;
        $('leadFeedContent').textContent = sampleInquiry;
        $('summaryInquiries').textContent = '1';
        $('copyLeadBtn').disabled = false;
      }
    });
  });
  $('copyLeadBtn').addEventListener('click', async () => {
    if (!sampleInquiry) return;
    try {
      await navigator.clipboard.writeText(sampleInquiry);
      $('leadCopyStatus').textContent = 'Fictional sample copied. Nothing sent to a business.';
    } catch {
      $('leadCopyStatus').textContent = 'Clipboard unavailable. Select and copy the fictional sample text above.';
    }
  });
  function updateROI() {
    const inquiries = Number($('missedLeadsSlider').value);
    const job = Number($('avgJobSlider').value);
    const capture = Number($('closeRateSlider').value);
    const usd = amount => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
    const monthly = inquiries * job * capture / 100;
    $('missedLeadsValue').textContent = String(inquiries);
    $('avgJobValue').textContent = usd(job);
    $('closeRateValue').textContent = capture + '%';
    $('monthlyRecoveryOutput').textContent = usd(monthly);
    $('annualRecoveryOutput').textContent = usd(monthly * 12);
  }
  ['missedLeadsSlider', 'avgJobSlider', 'closeRateSlider'].forEach(id => $(id).addEventListener('input', updateROI));
  configure();
  reset();
  updateROI();
})();
