
(function () {
  "use strict";
  var originalMarkup = document.documentElement.outerHTML;
  var appOrigin = window.location.origin;
  var chatGeneration = 0;
  var modalOpener = null;
  var previousBodyOverflow = "";
  var $ = function (id) { return document.getElementById(id); };
  var on = function (id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); };

  var previewCfg = {
    name: "Apex Service Pros",
    zips: ["80010", "80011", "80012", "80247"],
    hours: "Mon–Sat 7:00 AM – 7:00 PM"
  };

  var tt;
  function toast(msg) {
    var el = $("toastBanner");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(tt);
    tt = setTimeout(function () { el.classList.add("hidden"); }, 3500);
  }

  function copyText(text, label) {
    var c = String(text || "").trim();
    if (!c) return;
    var fb = function () {
      var ta = document.createElement("textarea");
      ta.value = c;
      ta.style.cssText = "position:fixed;left:-9999px";
      document.body.appendChild(ta);
      ta.select();
      try { toast(document.execCommand("copy") ? label : "Copy unavailable. Select and copy the text manually."); } catch (e) { toast("Copy unavailable. Select and copy the text manually."); }
      ta.remove();
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(c).then(function () { toast(label); }).catch(fb);
    else fb();
  }

  function downloadFile(name, content, mime) {
    var url = URL.createObjectURL(new Blob([content], { type: mime || "text/plain;charset=utf-8" }));
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast("Downloaded " + name);
  }

  on("downloadSecurityBriefBtn", "click", function () {
    var spec = [
      "BEST AI HELPER — HOSTED SERVICE SECURITY DETAILS",
      "Account-confirmed server authorization scopes business profiles and leads.",
      "PayPal subscription checkout is server-created; verified billing, not approval redirects, controls widget activation.",
      "Leads are saved before email notifications. Rate limits and browser-origin restrictions reduce abuse.",
      "Provider configuration, schema migration and real integration testing are required before commercial launch.",
      "No cryptographic domain identity, custom encryption-at-rest, or XSS immunity is claimed."
    ].join("\n");
    downloadFile("BEST-AI-HELPER-Security-Architecture.txt", spec);
  });

  function refreshSampleModal() {
    var biz = previewCfg.name || "Your Company";
    var zipsText = previewCfg.zips.length ? previewCfg.zips.join(", ") : "your service area";
    var link = ($("sampleLinkInput").value || "").trim();
    $("sampleBizLabel").textContent = biz;
    var lines = [
      "Hey " + biz + " team — here is a local scripted business assistant preview customized with ZIPs " + zipsText + " and hours (" + previewCfg.hours + ")."
    ];
    if (link) {
      lines.push("");
      lines.push("Test it live here: " + link);
    }
    lines.push("");
    lines.push("It demonstrates ZIP checks, hours, pricing responses and fictional contact input. No inquiries are saved or dispatched. Live AI, installation and billing arrangements must be confirmed separately with the provider.");
    lines.push("- TOPPPHLYTE INDUSTRIAL LLC");
    var msg = lines.join("\n");
    $("sampleMessageBox").value = msg;
    var subj = "24/7 AI Assistant Sample for " + biz;
    $("emailSampleBtn").href = "mailto:?subject=" + encodeURIComponent(subj) + "&body=" + encodeURIComponent(msg);
  }

  function openSampleModal() {
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      if (!$("sampleLinkInput").value) $("sampleLinkInput").value = window.location.href;
    }
    refreshSampleModal();
    showModal("sampleModal", "closeSampleBtn");
  }
  function closeSampleModal() {
    hideModal("sampleModal");
  }

  on("topSendSampleBtn", "click", openSampleModal);
  on("heroSendSampleBtn", "click", openSampleModal);
  on("builderSendSampleBtn", "click", openSampleModal);
  on("closeSampleBtn", "click", closeSampleModal);
  on("sampleModal", "click", function (e) { if (e.target === $("sampleModal")) closeSampleModal(); });
  on("sampleLinkInput", "input", refreshSampleModal);
  on("copySampleMsgBtn", "click", function () {
    copyText($("sampleMessageBox").value, "Copied client sample message!");
  });
  on("downloadSampleHtmlBtn", "click", async function () {
    var downloadButton = $("downloadSampleHtmlBtn");
    downloadButton.disabled = true;
    try {
    var safeName = (previewCfg.name || "Client-Sample").replace(/[^a-z0-9-_]+/gi, "-");
    // Export from the original clean document, never the live DOM containing orders/chat.
    var doc = new DOMParser().parseFromString(originalMarkup, "text/html");
    [["prevBizName", previewCfg.name], ["prevZips", previewCfg.zips.join(", ")], ["prevHours", previewCfg.hours]].forEach(function (entry) {
      doc.getElementById(entry[0]).setAttribute("value", entry[1]);
    });
    doc.querySelectorAll("input, textarea").forEach(function (el) {
      if (["prevBizName", "prevZips", "prevHours"].indexOf(el.id) !== -1) return;
      el.removeAttribute("value");
      if (el.tagName === "TEXTAREA") el.textContent = "";
    });
    var assets = await Promise.all([fetch(appOrigin + "/original.css"), fetch(appOrigin + "/original.js")]);
    if (assets.some(function (r) { return !r.ok; })) throw new Error("Sample assets unavailable. Please retry from the hosted app.");
    var sources = await Promise.all(assets.map(function (r) { return r.text(); }));
    var style = doc.createElement("style"); style.textContent = sources[0];
    doc.querySelector('link[rel="stylesheet"]').replaceWith(style);
    var script = doc.createElement("script");
    script.textContent = sources[1].replace("var appOrigin = window.location.origin;", "var appOrigin = " + JSON.stringify(appOrigin) + ";");
    doc.querySelector('script[src="/original.js"]').replaceWith(script);
    doc.querySelectorAll('a[href^="/"]').forEach(function (a) { a.href = appOrigin + a.getAttribute("href"); });
    downloadFile(safeName + "-AI-Sample.html", "<!DOCTYPE html>\n" + doc.documentElement.outerHTML, "text/html;charset=utf-8");
    } catch (err) { toast(err.message || "Sample download failed. Please retry."); }
    finally { downloadButton.disabled = false; }
  });

  function resetChat() {
    chatGeneration++;
    var feed = $("demoFeed");
    feed.innerHTML = "";
    var welcome = document.createElement("div");
    welcome.className = "msg bot";
    welcome.textContent = "Hi! Welcome to " + previewCfg.name + ". How can our 24/7 AI assistant help you today?";
    feed.appendChild(welcome);
    var box = $("liveLeadBox");
    box.style.borderColor = "var(--bd)";
    box.style.color = "var(--mu)";
    box.innerHTML = '<strong style="color:var(--am)">LOCAL DEMO CONTACT FEED:</strong> Use fictional information. Nothing is saved or sent.';
  }

  function appendMsg(text, kind) {
    var feed = $("demoFeed");
    var div = document.createElement("div");
    div.className = "msg " + kind;
    div.textContent = text;
    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }

  function demoAsk(raw) {
    var m = String(raw || "").trim();
    if (!m) return;
    appendMsg(m, "usr");
    var ph = m.match(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/);
    var zp = m.match(/\b\d{5}\b/);
    if (ph) {
      var box = $("liveLeadBox");
      box.style.borderColor = "rgba(52,211,153,.65)";
      box.style.color = "#a7f3d0";
      box.textContent = "PREVIEW ONLY — NOT SAVED OR DISPATCHED: " + m;
    }
    var reply = "";
    if (/gas|smell|smoke|fire/i.test(m)) {
      reply = "SAFETY ALERT: Please evacuate immediately and call 911 from outside. Once safe, reply here so " + previewCfg.name + " can assist.";
    } else if (/flood|burst pipe|pipe burst|water pouring|major leak/i.test(m)) {
      reply = "URGENT WATER EMERGENCY: If safe, shut off your main water valve and keep clear of electrical hazards. " + previewCfg.name + " cannot dispatch help. Contact a qualified local professional directly; for immediate danger, call emergency services.";
    } else if (ph) {
      reply = "Preview only: " + previewCfg.name + " has NOT been notified. The number " + ph[0] + " is displayed locally only; no appointment or callback is confirmed.";
    } else {
      var parts = ["Thank you for contacting " + previewCfg.name + "!"];
      if (zp) {
        parts.push((!previewCfg.zips.length || previewCfg.zips.indexOf(zp[0]) > -1)
          ? "Service Area Confirmed: ZIP " + zp[0] + " is inside our active service coverage."
          : "Service Area Note: Our primary listed ZIP codes are " + previewCfg.zips.join(", ") + "; contact the business directly to confirm availability for " + zp[0] + ".");
      } else if (/area|zip|cover|service/i.test(m) && previewCfg.zips.length) {
        parts.push("We actively cover ZIP codes: " + previewCfg.zips.join(", ") + ".");
      }
      if (/hour|open|schedule|when/i.test(m) && previewCfg.hours) {
        parts.push("Business Hours: " + previewCfg.hours + " (24/7 AI lead intake always active).");
      }
      if (/price|cost|much|rate|quote/i.test(m)) {
        parts.push("Upfront Pricing: Example response: contact the business to confirm its actual pricing and inspection policy.");
      }
      parts.push("Use fictional Name, Street Address and Callback Phone Number to test this preview. Contact the business directly to schedule.");
      reply = parts.join("\n\n");
    }
    var generation = chatGeneration;
    setTimeout(function () { if (generation === chatGeneration) appendMsg(reply, "bot"); }, 140);
  }

  on("previewCustomizeForm", "submit", function (e) {
    e.preventDefault();
    var name = $("prevBizName").value.trim() || "Your Company";
    var zipMatches = ($("prevZips").value || "").match(/\b\d{5}\b/g) || [];
    var hours = $("prevHours").value.trim() || "Mon–Fri 8:00 AM – 6:00 PM";
    previewCfg = { name: name, zips: Array.from(new Set(zipMatches)), hours: hours };
    $("chatHeaderBizName").textContent = name;
    resetChat();
    toast("Live preview updated for " + name + "!");
  });

  on("scen1Btn", "click", function () {
    var z = previewCfg.zips[0] || "80011";
    demoAsk("Do you service ZIP " + z + " and what are your hours?");
  });
  on("scen2Btn", "click", function () {
    demoAsk("How much does an emergency service visit cost today?");
  });
  on("scen3Btn", "click", function () {
    demoAsk("Jordan Taylor, 1420 E Colfax Ave, 303-555-0194");
  });
  on("scen4Btn", "click", function () {
    demoAsk("Burst pipe flooding our basement right now!");
  });

  on("demoForm", "submit", function (e) {
    e.preventDefault();
    var inp = $("demoInput");
    var val = inp.value;
    inp.value = "";
    demoAsk(val);
  });
  on("resetDemoBtn", "click", function () {
    resetChat();
    toast("Demo chat reset.");
  });

  function updateRoi() {
    var missed = Math.max(0, Number($("roiMissed").value || 0));
    var ticket = Math.max(0, Number($("roiTicket").value || 0));
    if (!Number.isFinite(missed) || !Number.isFinite(ticket) || !Number.isFinite(missed * ticket * 12)) {
      $("roiMonthlyOut").textContent = "Enter valid amounts";
      $("roiAnnualOut").textContent = "Enter valid amounts";
      return;
    }
    var monthly = missed * ticket;
    $("roiMonthlyOut").textContent = "$" + monthly.toLocaleString() + "/mo";
    $("roiAnnualOut").textContent = "$" + (monthly * 12).toLocaleString() + "/yr";
  }
  on("roiMissed", "input", updateRoi);
  on("roiTicket", "input", updateRoi);

  function showModal(id, focusId) {
    modalOpener = document.activeElement;
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    $(id).classList.add("open"); $(focusId).focus();
  }
  function hideModal(id) {
    $(id).classList.remove("open"); document.body.style.overflow = previousBodyOverflow;
    if (modalOpener && modalOpener.focus) modalOpener.focus();
  }
  [["buyFoundingBtn", "founding"], ["buyTier1Btn", "starter"], ["buyTier2Btn", "growth"], ["buyTier3Btn", "enterprise"]].forEach(function (entry) {
    on(entry[0], "click", function () { window.location.assign(appOrigin + "/dashboard.html?plan=" + entry[1]); });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeSampleModal();
    if (e.key !== "Tab") return;
    var modal = document.querySelector(".modal.open"); if (!modal) return;
    var items = Array.from(modal.querySelectorAll('a[href], button, input, textarea')).filter(function (el) { return !el.disabled && el.getClientRects().length; });
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  fetch(appOrigin + "/api/status", { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (state) {
    $("automationStatus").textContent = state.accountReady && state.checkoutReady && state.emailReady
      ? "Account and payment configuration present. Sign in to set up your business; provider verification is still required."
      : "Automation setup pending: accounts, recurring PayPal checkout and email require provider configuration. Checkout is unavailable until configured. The simulator below remains local.";
  }).catch(function () { $("automationStatus").textContent = "Service status unavailable. Checkout has not been confirmed ready."; });
  previewCfg = {
    name: $("prevBizName").value.trim() || previewCfg.name,
    zips: Array.from(new Set(($("prevZips").value || "").match(/\b\d{5}\b/g) || [])),
    hours: $("prevHours").value.trim() || previewCfg.hours
  };
  $("chatHeaderBizName").textContent = previewCfg.name;
  $("cryptoStatusLine").textContent = "Hosted backend: account ownership, payment verification and provider configuration required.";
  resetChat();
  updateRoi();
})();
