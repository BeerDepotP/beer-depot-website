/* Shared left menu + Back Office look for the standalone Back Office pages (Staff Logins, Computers). */
(function () {
  var LINKS = [["Stock", null], ["Ordering", "Order.dc.html"], ["Receive stock", "Receive.dc.html"],
    ["Business", null], ["Analytics", "Analytics.dc.html"], ["Reports", "Reports.dc.html"], ["Tax report", "TaxReport.dc.html"], ["Receipts", "Receipts.dc.html"], ["Transactions", "Transactions.dc.html"], ["Customers", "Customers.dc.html"], ["Gift cards", "GiftCards.dc.html"], ["Promotions", "Promotions.dc.html"], ["Managers & price log", "Managers.dc.html"], ["Cash drawer", "CashDrawer.dc.html"],
    ["Setup", null], ["Settings", "Settings.dc.html"], ["Card machine", "CardMachine.dc.html"], ["Receipt designer", "ReceiptDesigner.dc.html"], ["Staff logins", "/office/Staff.html"], ["Computers", "/office/Computers.html"], ["Button editor", "Buttons.dc.html"]];
  var css = document.createElement("style");
  css.textContent = ':root{--body:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;--display:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;--kraft:#F5F3EE;--orange:#8A5A14;--orange-deep:#8A5A14;--ink:#1D1B16;--line:#E2DCCB}' +
    'body{background:#F5F3EE;font-size:16px}h2.sec,.pin h2{font-weight:800;letter-spacing:0;font-size:26px}' +
    '#bdwrap{display:flex;min-height:100vh}#bdnav{flex:0 0 240px;background:#2A2118;color:#E9DFCC;padding:18px 12px;display:flex;flex-direction:column;gap:4px;position:sticky;top:0;align-self:flex-start;max-height:100vh;overflow-y:auto;box-sizing:border-box;font-family:Inter,system-ui,sans-serif}' +
    '#bdnav .hd{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#CDBF9F;padding:10px 10px 2px}#bdnav a{color:#E9DFCC;text-decoration:none;padding:8px 10px;border-radius:8px;font-size:15px}#bdnav a:hover{background:#3A2E22}#bdnav a.cur{background:#8A5A14;color:#fff;font-weight:700}' +
    '#bdnav img{width:150px;margin:0 10px 14px}#bdcontent{flex:1 1 auto;min-width:0}#bdcontent main{max-width:980px;margin:0 auto;padding:16px 20px 140px}#bdmenubtn{display:none}' +
    '@media (max-width:820px){#bdwrap{display:block}#bdnav{display:none;position:static;max-height:none;width:100%}#bdnav.open{display:flex}#bdmenubtn{display:block;margin:10px 14px 0;font:700 15px Inter,system-ui,sans-serif;padding:10px 16px;border-radius:10px;border:2px solid #2A2118;background:#2A2118;color:#fff}#bdcontent main{padding:10px 14px 140px}}';
  document.head.appendChild(css);
  function go() {
    var main = document.querySelector("main"); if (!main || document.getElementById("bdwrap")) return;
    var here = location.pathname.toLowerCase(), h = "";
    LINKS.forEach(function (l) { if (!l[1]) { h += '<div class="hd">' + l[0] + '</div>'; return; } var href = l[1].charAt(0) === "/" ? l[1] : "/office/" + l[1], cur = here === href.toLowerCase() || here === href.toLowerCase().replace(/\.html$/, ""); h += '<a href="' + href + '"' + (cur ? ' class="cur" aria-current="page"' : '') + '>' + l[0].replace("&", "&amp;") + '</a>'; });
    var wrap = document.createElement("div"); wrap.id = "bdwrap";
    var nav = document.createElement("nav"); nav.id = "bdnav"; nav.setAttribute("aria-label", "Back office"); nav.innerHTML = '<img src="/img/logo-orange.png" alt="The Beer Depot">' + h;
    var box = document.createElement("div"); box.id = "bdcontent";
    var btn = document.createElement("button"); btn.id = "bdmenubtn"; btn.type = "button"; btn.textContent = "Menu"; btn.setAttribute("aria-expanded", "false");
    btn.onclick = function () { var o = nav.classList.toggle("open"); btn.setAttribute("aria-expanded", o ? "true" : "false"); };
    main.parentNode.insertBefore(wrap, main); wrap.appendChild(nav); wrap.appendChild(box); box.appendChild(btn); box.appendChild(main);
    var back = main.querySelector('a[href="/office/Receive.dc.html"]'); if (back) back.style.display = "none";
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
})();
