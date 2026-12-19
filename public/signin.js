/* Sign-in box shared by Store Tools, Stock Check and the Back Office.
   BDSignIn.mount(element, { title, sub, allowPin, onToken(info), onPin(pin), message })
   Asks for a username and password (and the phone code for the owner). Calls onToken({token,name,owner,boss,tabs,days}) when it works.
   A small "Use my PIN" link shows only while the website says old PINs are still allowed (owner has no password yet, or someone still has only a PIN). */
(function () {
  var CSS = '.bdsi{max-width:380px;margin:0 auto;padding:22px;background:#fff;border-radius:16px;box-shadow:0 2px 14px rgba(0,0,0,.08);font-family:Inter,system-ui,sans-serif;color:#1D1B16;text-align:left}' +
    '.bdsi h2{font-size:22px;margin:0 0 6px}.bdsi p{margin:0 0 12px;color:#4A443A;font-size:15px}.bdsi label{display:block;font-weight:700;font-size:15px;margin:12px 0 4px}' +
    '.bdsi input[type=text],.bdsi input[type=password]{width:100%;box-sizing:border-box;font:inherit;font-size:18px;padding:12px;border:2px solid #8F8574;border-radius:10px;background:#fff;color:#1D1B16}' +
    '.bdsi .bdsi-show{display:flex;gap:8px;align-items:center;font-weight:400;margin:8px 0 0;font-size:15px}.bdsi .bdsi-show input{width:22px;height:22px}' +
    '.bdsi button.bdsi-go{margin-top:16px;width:100%;min-height:52px;font:inherit;font-size:18px;font-weight:700;border:0;border-radius:10px;background:#BD490B;color:#fff;cursor:pointer}.bdsi button.bdsi-go:disabled{opacity:.6}' +
    '.bdsi button.bdsi-link{margin-top:14px;background:none;border:0;color:#4A443A;text-decoration:underline;font:inherit;font-size:15px;cursor:pointer;padding:6px 0}' +
    '.bdsi .bdsi-msg{color:#8C1D14;font-size:15px;margin-top:10px;min-height:20px}';
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function mount(box, o) {
    o = o || {};
    if (!document.getElementById("bdsi-css")) { var st = document.createElement("style"); st.id = "bdsi-css"; st.textContent = CSS; document.head.appendChild(st); }
    var pinOk = false, mode = "login", needCode = false;
    function draw(msg) {
      var h = '<form class="bdsi" id="bdsi-f" novalidate><h2>' + esc(o.title || "Sign In") + '</h2>' + (o.sub ? '<p>' + esc(o.sub) + '</p>' : '');
      if (mode === "pin") {
        h += '<label for="bdsi-pin">Your PIN</label><input id="bdsi-pin" type="password" inputmode="numeric" autocomplete="off">';
      } else {
        h += '<label for="bdsi-u">Username</label><input id="bdsi-u" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false">' +
          '<label for="bdsi-p">Password</label><input id="bdsi-p" type="password" autocomplete="current-password">' +
          '<label class="bdsi-show"><input type="checkbox" id="bdsi-s"> Show my password</label>';
        if (needCode) h += '<label for="bdsi-c">6-Number Code From Your Phone</label><input id="bdsi-c" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7">';
      }
      h += '<button class="bdsi-go" id="bdsi-go" type="submit">' + (mode === "pin" ? "Open" : "Sign In") + '</button>';
      if (pinOk && o.allowPin) h += '<br><button class="bdsi-link" id="bdsi-sw" type="button">' + (mode === "pin" ? "Use my username instead" : "I only have a PIN") + '</button>';
      h += '<div class="bdsi-msg" id="bdsi-m" role="alert">' + esc(msg || o.message || "") + '</div></form>';
      box.innerHTML = h;
      var f = document.getElementById("bdsi-f"), m = document.getElementById("bdsi-m"), go = document.getElementById("bdsi-go");
      var first = document.getElementById(mode === "pin" ? "bdsi-pin" : needCode ? "bdsi-c" : "bdsi-u"); if (first) try { first.focus(); } catch (e) { }
      var sh = document.getElementById("bdsi-s"); if (sh) sh.onchange = function () { document.getElementById("bdsi-p").type = sh.checked ? "text" : "password"; };
      var sw = document.getElementById("bdsi-sw"); if (sw) sw.onclick = function () { mode = mode === "pin" ? "login" : "pin"; needCode = false; draw(""); };
      f.onsubmit = function (e) {
        e.preventDefault(); m.textContent = ""; go.disabled = true;
        if (mode === "pin") { var p = document.getElementById("bdsi-pin").value.trim(); go.disabled = false; if (!p) { m.textContent = "Type your PIN."; return; } if (o.onPin) o.onPin(p); return; }
        var u = document.getElementById("bdsi-u").value, pw = document.getElementById("bdsi-p").value, c = document.getElementById("bdsi-c");
        if (!u.trim() || !pw) { m.textContent = "Type your username and password."; go.disabled = false; return; }
        fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", username: u, password: pw, code: c ? c.value : "", site: o.site || "" }) })
          .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }, function () { return { s: r.status, j: {} }; }); })
          .then(function (x) {
            if (x.j.needCode) { var keepU = u, keepP = pw; needCode = true; draw(x.j.error || "Now type the 6-number code from your phone."); document.getElementById("bdsi-u").value = keepU; document.getElementById("bdsi-p").value = keepP; document.getElementById("bdsi-c").focus(); return; }
            if (x.s !== 200 || !x.j.token) { m.textContent = x.j.error || "Couldn't sign in. Try again."; go.disabled = false; return; }
            if (o.onToken) o.onToken(x.j);
          }).catch(function () { m.textContent = "Couldn't reach the website. Check your connection."; go.disabled = false; });
      };
    }
    draw("");
    fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "status" }) })
      .then(function (r) { return r.json(); }).then(function (j) { if (j && j.pinOk && o.allowPin) { pinOk = true; var cur = document.getElementById("bdsi-u"), had = cur && cur.value; if (!had) draw(o.message || ""); } }).catch(function () { });
  }
  window.BDSignIn = { mount: mount };
})();
