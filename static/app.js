// Lunar Project site script: real-time auth & chat sync (Supabase),
// chat playground, code tabs, header menu, and hero field lines.
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  // ---------- helpers ----------
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function md(src) {
    const blocks = [];
    const inlineFmt = (str) =>
      str
        .replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
        .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener nofollow">$1</a>');

    let s = esc(src).replace(/```([\w.+-]*)\n?([\s\S]*?)(```|$)/g, (_, lang, code) => {
      const cleanLang = (lang || "").trim();
      const cleanCode = code.replace(/\n$/, "");
      blocks.push(
        `<div class="code-block"><div class="code-head"><span class="code-lang">${cleanLang || "code"}</span><button type="button" class="code-copy" data-copy-code>Copy</button></div><pre><code>${cleanCode}</code></pre></div>`
      );
      return `\n\n\u0000${blocks.length - 1}\u0000\n\n`;
    });

    const splitRow = (line) => {
      let t = line.trim();
      if (t.startsWith("|")) t = t.slice(1);
      if (t.endsWith("|")) t = t.slice(0, -1);
      return t.split("|").map((c) => inlineFmt(c.trim()));
    };
    const isTableSep = (line) =>
      /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*\|?)?\s*$/.test(line) && line.includes("-");

    // Extract GFM pipe tables even if preceded by a single newline
    const rawLines = s.split("\n");
    const rebuilt = [];
    for (let idx = 0; idx < rawLines.length; idx++) {
      const line = rawLines[idx];
      const next = rawLines[idx + 1];
      if (next !== undefined && line.includes("|") && isTableSep(next)) {
        const headers = splitRow(line);
        const bodyRows = [];
        idx += 2;
        while (idx < rawLines.length && rawLines[idx].includes("|") && rawLines[idx].trim() !== "") {
          bodyRows.push(rawLines[idx]);
          idx++;
        }
        idx--;
        const thead = `<thead><tr>${headers.map((h) => `<th>${h}</th>`).join("")}</tr></thead>`;
        const tbody = `<tbody>${bodyRows
          .map((r) => {
            const cells = splitRow(r);
            return `<tr>${headers.map((_, cIdx) => `<td>${cells[cIdx] ?? ""}</td>`).join("")}</tr>`;
          })
          .join("")}</tbody>`;
        blocks.push(`<div class="chat-table-wrap"><table>${thead}${tbody}</table></div>`);
        rebuilt.push("", `\u0000${blocks.length - 1}\u0000`, "");
      } else {
        rebuilt.push(line);
      }
    }
    s = rebuilt.join("\n");

    const out = [];
    for (const rawPara of s.split(/\n{2,}/)) {
      const para = rawPara.trim();
      if (!para) continue;
      if (/^\u0000\d+\u0000$/.test(para)) {
        out.push(para);
        continue;
      }
      const lines = para.split("\n");
      if (lines.every((l) => /^\s*[-*_]{3,}\s*$/.test(l))) {
        out.push("<hr>");
      } else if (lines.every((l) => /^\s*&gt;\s?/.test(l))) {
        out.push("<blockquote>" + lines.map((l) => inlineFmt(l.replace(/^\s*&gt;\s?/, ""))).join("<br>") + "</blockquote>");
      } else if (lines.every((l) => /^\s*[-*] /.test(l))) {
        out.push("<ul>" + lines.map((l) => "<li>" + inlineFmt(l.replace(/^\s*[-*] /, "")) + "</li>").join("") + "</ul>");
      } else if (lines.every((l) => /^\s*\d+[.)] /.test(l))) {
        out.push("<ol>" + lines.map((l) => "<li>" + inlineFmt(l.replace(/^\s*\d+[.)] /, "")) + "</li>").join("") + "</ol>");
      } else if (/^#{1,4} /.test(lines[0])) {
        const lvl = Math.min(4, lines[0].match(/^#+/)[0].length);
        const [head, ...rest] = lines;
        out.push(
          `<h${lvl + 1}>${inlineFmt(head.replace(/^#+ /, ""))}</h${lvl + 1}>` +
            (rest.length ? "<p>" + rest.map(inlineFmt).join("<br>") + "</p>" : "")
        );
      } else {
        out.push("<p>" + lines.map(inlineFmt).join("<br>") + "</p>");
      }
    }
    return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
  }

  // ---------- theme toggle (Auto / Light / Dark) & PWA Service Worker ----------
  const THEME_KEY = "lunar.theme.v1";
  const THEME_MODES = ["auto", "light", "dark"];
  function applyTheme(mode) {
    const m = THEME_MODES.includes(mode) ? mode : "auto";
    if (m === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = m;
    $$("[data-theme-toggle]").forEach((btn) => {
      btn.textContent = `Theme: ${m.charAt(0).toUpperCase() + m.slice(1)}`;
    });
  }
  try {
    applyTheme(localStorage.getItem(THEME_KEY) || "auto");
  } catch (_) {
    applyTheme("auto");
  }
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-theme-toggle]");
    if (!btn) return;
    const curMode = document.documentElement.dataset.theme || "auto";
    const next = THEME_MODES[(THEME_MODES.indexOf(curMode) + 1) % THEME_MODES.length];
    try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
    applyTheme(next);
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  function copyTextWithFallback(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.setAttribute("readonly", "");
      helper.style.position = "fixed";
      helper.style.opacity = "0";
      document.body.appendChild(helper);
      helper.select();
      const ok = document.execCommand("copy");
      helper.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function parseZipFiles(buffer) {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    const dec = new TextDecoder("utf-8", { fatal: false });
    let eocd = -1;
    for (let i = Math.max(0, bytes.length - 65557); i <= bytes.length - 22; i++) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; }
    }
    if (eocd < 0) throw new Error("Invalid ZIP archive.");
    const totalEntries = view.getUint16(eocd + 10, true);
    let offset = view.getUint32(eocd + 16, true);
    const files = [];
    const TEXT_EXT = /\.(md|txt|json|ya?ml|js|ts|tsx|jsx|py|html|css|sql|csv)$/i;
    for (let n = 0; n < totalEntries && offset + 46 <= bytes.length; n++) {
      if (view.getUint32(offset, true) !== 0x02014b50) break;
      const method = view.getUint16(offset + 10, true);
      const compSize = view.getUint32(offset + 20, true);
      const nameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const localHdrOff = view.getUint32(offset + 42, true);
      const name = dec.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
      offset += 46 + nameLen + extraLen + commentLen;
      if (name.endsWith("/") || name.includes("__MACOSX/") || !TEXT_EXT.test(name)) continue;
      if (localHdrOff + 30 > bytes.length || view.getUint32(localHdrOff, true) !== 0x04034b50) continue;
      const lNameLen = view.getUint16(localHdrOff + 26, true);
      const lExtraLen = view.getUint16(localHdrOff + 28, true);
      const dataStart = localHdrOff + 30 + lNameLen + lExtraLen;
      const compData = bytes.subarray(dataStart, dataStart + compSize);
      let rawText = "";
      if (method === 0) {
        rawText = dec.decode(compData);
      } else if (method === 8 && typeof DecompressionStream !== "undefined") {
        const ds = new DecompressionStream("deflate-raw");
        const writer = ds.writable.getWriter();
        writer.write(compData);
        writer.close();
        const outBuf = await new Response(ds.readable).arrayBuffer();
        rawText = dec.decode(outBuf);
      } else {
        continue;
      }
      files.push({ path: name, content: rawText.slice(0, 8000) });
    }
    return files;
  }

  function errorBubble(err) {
    const b = Object.assign(document.createElement("div"), { className: "bubble bot err" });
    const title = Object.assign(document.createElement("div"), {
      className: "err-title",
      textContent: "Unable to complete request",
    });
    const msg = Object.assign(document.createElement("p"), {
      className: "err-text",
      textContent: (err && err.message) || "Something went wrong. Please try again.",
    });
    b.append(title, msg);
    return b;
  }

  // ---------- real-time auth state (Supabase) ----------
  const authState = {
    enabled: false,
    ready: false,
    client: null,
    session: null,
    listeners: [],
    onChange(fn) {
      this.listeners.push(fn);
      if (this.ready) fn(this);
    },
    emit() {
      this.listeners.forEach((fn) => fn(this));
    },
  };

  let openAuthDialog = () => {};

  function buildAuthDialog() {
    const dlg = document.createElement("dialog");
    dlg.className = "auth-dialog";
    dlg.setAttribute("aria-labelledby", "auth-dialog-title");
    dlg.innerHTML = `
      <div class="auth-dialog-head">
        <h2 class="auth-dialog-title" id="auth-dialog-title">Sign in to Lunar Project</h2>
        <button type="button" class="auth-close" data-auth-close aria-label="Close sign in dialog">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
        </button>
      </div>
      <button type="button" class="auth-google-btn" data-auth-google>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z"/><path fill="#FBBC05" d="M5.3 14.2A7.2 7.2 0 0 1 4.9 12c0-.8.1-1.5.4-2.2V6.7H1.3A12 12 0 0 0 0 12c0 1.9.5 3.8 1.3 5.3l4-3.1Z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5C18 1.1 15.2 0 12 0A12 12 0 0 0 1.3 6.7l4 3.1c.9-2.9 3.6-5 6.7-5Z"/></svg>
        <span>Continue with Google</span>
      </button>
      <div class="auth-divider"><span>or use email</span></div>
      <div class="auth-tabs" role="tablist" aria-label="Authentication mode">
        <button type="button" role="tab" class="auth-tab" data-auth-mode="signin" aria-selected="true">Sign In</button>
        <button type="button" role="tab" class="auth-tab" data-auth-mode="signup" aria-selected="false">Sign Up</button>
      </div>
      <form class="auth-form" data-auth-form>
        <div class="auth-field">
          <label for="auth-email">Email</label>
          <input id="auth-email" name="email" type="email" autocomplete="email" required placeholder="you@example.com">
        </div>
        <div class="auth-field">
          <label for="auth-password">Password</label>
          <input id="auth-password" name="password" type="password" autocomplete="current-password" required minlength="6" placeholder="Minimum 6 characters">
        </div>
        <p class="auth-feedback" data-auth-feedback role="status" aria-live="polite"></p>
        <button type="submit" class="d-btn lg-btn" data-auth-submit>Sign In</button>
      </form>
    `;
    document.body.appendChild(dlg);

    let mode = "signin";
    const closeBtn = $("[data-auth-close]", dlg);
    const googleBtn = $("[data-auth-google]", dlg);
    const tabs = $$("[data-auth-mode]", dlg);
    const form = $("[data-auth-form]", dlg);
    const emailInput = $("#auth-email", dlg);
    const passInput = $("#auth-password", dlg);
    const submitBtn = $("[data-auth-submit]", dlg);
    const feedback = $("[data-auth-feedback]", dlg);

    const setFeedback = (msg, kind = "") => {
      feedback.textContent = msg;
      feedback.className = "auth-feedback" + (kind ? ` is-${kind}` : "");
    };

    const setMode = (next) => {
      mode = next;
      tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.authMode === next)));
      submitBtn.textContent = next === "signup" ? "Create Account" : "Sign In";
      passInput.autocomplete = next === "signup" ? "new-password" : "current-password";
      setFeedback("");
    };

    tabs.forEach((t) => t.addEventListener("click", () => setMode(t.dataset.authMode)));
    closeBtn.addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });

    googleBtn.addEventListener("click", async () => {
      if (!authState.client) return;
      setFeedback("Redirecting to Google...");
      googleBtn.disabled = true;
      const { error } = await authState.client.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin + "/chat" },
      });
      if (error) {
        googleBtn.disabled = false;
        setFeedback(error.message, "error");
      }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!authState.client) return;
      const email = emailInput.value.trim();
      const password = passInput.value;
      if (!email || password.length < 6) {
        setFeedback("Enter a valid email and a password of at least 6 characters.", "error");
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = mode === "signup" ? "Creating account..." : "Signing in...";
      setFeedback("");
      try {
        if (mode === "signup") {
          const { data, error } = await authState.client.auth.signUp({
            email,
            password,
            options: { emailRedirectTo: window.location.origin + "/chat" },
          });
          if (error) throw error;
          if (data.session) {
            dlg.close();
          } else {
            setFeedback("Account created. Check your email inbox to confirm your address, then sign in.", "ok");
          }
        } else {
          const { error } = await authState.client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          dlg.close();
        }
      } catch (err) {
        setFeedback(err.message || "Authentication failed.", "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = mode === "signup" ? "Create Account" : "Sign In";
      }
    });

    return () => {
      setFeedback("");
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
      emailInput.focus();
    };
  }

  function safeNextPath(raw) {
    if (!raw || typeof raw !== "string") return "/chat";
    if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
    return "/chat";
  }

  function renderAuthSlots() {
    const slots = $$("[data-auth-slot]");
    slots.forEach((slot) => {
      slot.innerHTML = "";
      if (!authState.enabled) return;
      if (authState.session && authState.session.user) {
        const user = authState.session.user;
        const name =
          (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) ||
          (user.email ? user.email.split("@")[0] : "Account");
        const wrap = document.createElement("div");
        wrap.className = "auth-user";
        const link = document.createElement("a");
        link.className = "auth-user-name";
        link.href = "/account";
        link.textContent = name;
        link.title = user.email || name;
        const outBtn = document.createElement("button");
        outBtn.type = "button";
        outBtn.className = "d-btn d-btn-sm d-btn-ghost lg-btn-ghost";
        outBtn.textContent = "Sign Out";
        outBtn.addEventListener("click", async () => {
          if (authState.client) await authState.client.auth.signOut();
        });
        wrap.append(link, outBtn);
        slot.append(wrap);
      } else {
        const inLink = document.createElement("a");
        inLink.className = "d-btn d-btn-sm d-btn-ghost lg-btn-ghost";
        inLink.href = "/login?next=/chat";
        inLink.textContent = "Sign In";
        slot.append(inLink);
      }
    });
  }

  // Intercept "Try It Now Free" and /chat links when logged out -> send to /login first
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="/chat"]') : null;
    if (!a) return;
    if (authState.enabled && !(authState.session && authState.session.user)) {
      e.preventDefault();
      const target = a.getAttribute("href") || "/chat";
      window.location.href = `/login?next=${encodeURIComponent(safeNextPath(target))}`;
    }
  });

  // Dedicated /login page handler
  const authPage = $("[data-auth-page]");
  if (authPage) {
    const lp = new URLSearchParams(window.location.search);
    const nextPath = safeNextPath(lp.get("next"));
    let mode = lp.get("mode") === "signup" ? "signup" : "signin";

    const heading = $("[data-auth-heading]", authPage);
    const form = $("[data-auth-form]", authPage);
    const emailInput = $("#login-email", authPage);
    const passInput = $("#login-password", authPage);
    const feedback = $("[data-auth-feedback]", authPage);
    const submitBtn = $("[data-auth-submit]", authPage);
    const googleBtn = $("[data-auth-google]", authPage);
    const switchLabel = $("[data-auth-switch-label]", authPage);
    const switchBtn = $("[data-auth-switch]", authPage);

    const setFeedback = (msg, kind = "") => {
      if (!feedback) return;
      feedback.textContent = msg;
      feedback.className = "auth-feedback" + (kind ? ` is-${kind}` : "");
    };

    const applyMode = (next) => {
      mode = next;
      if (heading) heading.textContent = next === "signup" ? "Create account" : "Sign in";
      if (submitBtn) submitBtn.textContent = next === "signup" ? "Create account with email" : "Continue with email";
      if (passInput) passInput.autocomplete = next === "signup" ? "new-password" : "current-password";
      if (switchLabel) switchLabel.textContent = next === "signup" ? "Already have an account?" : "Don't have an account?";
      if (switchBtn) switchBtn.textContent = next === "signup" ? "Sign in" : "Sign up";
      setFeedback("");
    };

    applyMode(mode);
    if (switchBtn) {
      switchBtn.addEventListener("click", () => applyMode(mode === "signup" ? "signin" : "signup"));
    }

    if (googleBtn) {
      googleBtn.addEventListener("click", async () => {
        if (!authState.ready) return;
        if (!authState.enabled || !authState.client) {
          setFeedback("Authentication is not configured yet in Vercel Environment Variables.", "error");
          return;
        }
        setFeedback("Redirecting to Google...");
        googleBtn.disabled = true;
        const { error } = await authState.client.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: window.location.origin + nextPath },
        });
        if (error) {
          googleBtn.disabled = false;
          setFeedback(error.message, "error");
        }
      });
    }

    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!authState.enabled || !authState.client) {
          setFeedback("Authentication is not configured yet in Vercel Environment Variables.", "error");
          return;
        }
        const email = emailInput.value.trim();
        const password = passInput.value;
        if (!email || password.length < 6) {
          setFeedback("Enter a valid email and a password of at least 6 characters.", "error");
          return;
        }
        submitBtn.disabled = true;
        submitBtn.textContent = mode === "signup" ? "Creating account..." : "Signing in...";
        setFeedback("");
        try {
          if (mode === "signup") {
            const { data, error } = await authState.client.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: window.location.origin + nextPath },
            });
            if (error) throw error;
            if (data && data.session) {
              window.location.href = nextPath;
              return;
            }
            setFeedback("Account created. Check your email inbox to confirm your address, then sign in.", "ok");
          } else {
            const { error } = await authState.client.auth.signInWithPassword({ email, password });
            if (error) throw error;
            window.location.href = nextPath;
            return;
          }
        } catch (err) {
          setFeedback(err.message || "Authentication failed.", "error");
        } finally {
          submitBtn.disabled = false;
          if (submitBtn) submitBtn.textContent = mode === "signup" ? "Create account with email" : "Continue with email";
        }
      });
    }

    authState.onChange((state) => {
      if (state.enabled && state.session && state.session.user) {
        window.location.replace(nextPath);
      }
    });
  }

  async function fetchAccountQuota(session) {
    if (!session || !session.access_token) return null;
    try {
      const res = await fetch("/api/playground/chat", {
        method: "GET",
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  // Dedicated /account page handler
  const accountPage = $("[data-account-page]");
  if (accountPage) {
    const loadingBox = $("[data-account-loading]", accountPage);
    const outBox = $("[data-account-logged-out]", accountPage);
    const inBox = $("[data-account-logged-in]", accountPage);
    const identityEl = $("[data-account-identity]", accountPage);
    const emailEl = $("[data-account-email]", accountPage);
    const providerEl = $("[data-account-provider]", accountPage);
    const quotaEl = $("[data-account-quota]", accountPage);
    const signOutBtn = $("[data-account-signout]", accountPage);
    const feedbackEl = $("[data-account-feedback]", accountPage);

    if (signOutBtn) {
      signOutBtn.addEventListener("click", async () => {
        if (!authState.client) return;
        signOutBtn.disabled = true;
        signOutBtn.textContent = "Signing out...";
        if (feedbackEl) {
          feedbackEl.textContent = "";
          feedbackEl.className = "auth-feedback";
        }
        try {
          const { error } = await authState.client.auth.signOut();
          if (error) throw error;
        } catch (err) {
          if (feedbackEl) {
            feedbackEl.textContent = err.message || "Could not sign out. Please try again.";
            feedbackEl.className = "auth-feedback is-error";
          }
        } finally {
          signOutBtn.disabled = false;
          signOutBtn.textContent = "Sign out";
        }
      });
    }

    authState.onChange((state) => {
      if (!state.ready) {
        accountPage.dataset.state = "loading";
        if (loadingBox) loadingBox.hidden = false;
        if (outBox) outBox.hidden = true;
        if (inBox) inBox.hidden = true;
        return;
      }
      if (loadingBox) loadingBox.hidden = true;
      if (state.session && state.session.user) {
        const u = state.session.user;
        const name = (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || (u.email ? u.email.split("@")[0] : "Account");
        const identity = u.email ? `${name} · ${u.email}` : name;
        if (identityEl) identityEl.textContent = identity;
        if (emailEl) emailEl.textContent = u.email || "-";
        if (providerEl) {
          const rawProv = (u.app_metadata && u.app_metadata.provider) ? String(u.app_metadata.provider) : "email";
          providerEl.textContent = rawProv.charAt(0).toUpperCase() + rawProv.slice(1);
        }
        if (quotaEl) {
          quotaEl.textContent = "Checking...";
          fetchAccountQuota(state.session).then((q) => {
            if (!quotaEl) return;
            if (!q) { quotaEl.textContent = "Unavailable"; return; }
            quotaEl.textContent = (q.isDeveloper || q.limit === "unlimited")
              ? "Unlimited (Developer)"
              : `${q.remaining} / ${q.limit} remaining today (${q.used || 0} used)`;
          });
        }
        accountPage.dataset.state = "logged-in";
        if (outBox) outBox.hidden = true;
        if (inBox) inBox.hidden = false;
      } else {
        accountPage.dataset.state = "logged-out";
        if (outBox) outBox.hidden = false;
        if (inBox) inBox.hidden = true;
      }
    });
  }

  async function initAuth() {
    try {
      const res = await fetch("/api/auth/config", { cache: "no-store" });
      if (!res.ok) throw new Error("Config unavailable");
      const cfg = await res.json();
      if (cfg && cfg.authEnabled && cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase) {
        authState.enabled = true;
        authState.client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
        openAuthDialog = buildAuthDialog();
        const { data } = await authState.client.auth.getSession();
        authState.session = (data && data.session) || null;
        authState.client.auth.onAuthStateChange((_event, session) => {
          authState.session = session || null;
          renderAuthSlots();
          authState.emit();
        });
      }
    } catch (_) {
      authState.enabled = false;
    } finally {
      authState.ready = true;
      renderAuthSlots();
      authState.emit();
    }
  }

  async function streamChat({ model, messages, effort, skillsContext, onStart, onDelta, onReasoning, onQuota, signal }) {
    const headers = { "Content-Type": "application/json" };
    if (authState.session && authState.session.access_token) {
      headers.Authorization = `Bearer ${authState.session.access_token}`;
    }

    const res = await fetch("/api/playground/chat", {
      method: "POST",
      headers,
      body: JSON.stringify({ model, messages, reasoning_effort: effort, skills_context: skillsContext || undefined }),
      signal,
    }).catch((err) => {
      if (err.name === "AbortError") throw err;
      throw new Error("Couldn't reach Lunar Project. Check your connection and try again.");
    });

    if (!res.ok) {
      let msg = "";
      try {
        const raw = await res.text();
        try {
          const j = JSON.parse(raw);
          msg = (j && ((j.error && j.error.message) || j.message || j.detail)) || "";
        } catch (_) {
          if (res.status === 504) {
            msg = "Server timed out waiting for AI response (HTTP 504). Please try again.";
          } else if (raw && raw.length < 180 && !raw.trim().startsWith("<")) {
            msg = `${raw.trim()} (HTTP ${res.status})`;
          }
        }
      } catch (_) {}
      if (!msg) msg = `Request failed (HTTP ${res.status}). Please try again.`;
      throw Object.assign(new Error(msg), { status: res.status });
    }

    if (onQuota) {
      const rem = res.headers.get("X-Lunar-Quota-Remaining");
      const lim = res.headers.get("X-Lunar-Quota-Limit");
      if (rem || lim) onQuota({ remaining: rem, limit: lim });
    }
    if (onStart) onStart(res);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "", usage = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        let j;
        try {
          j = JSON.parse(data);
        } catch (_) {
          continue;
        }
        if (j.error) throw new Error(j.error.message || "The model stopped unexpectedly.");
        const d = (j.choices && j.choices[0] && j.choices[0].delta) || {};
        const r = d.reasoning_content || d.reasoning;
        if (r && onReasoning) onReasoning(r);
        if (d.content) onDelta(d.content);
        if (j.usage) usage = j.usage;
      }
    }
    return usage;
  }

  // ---------- chat playground (Claude-inspired UI + Skills + Checklist Delete) ----------
  const chat = $("[data-chat]");
  if (chat) {
    const KEY = "lunar.chats.v1";
    const SKILLS_KEY = "lunar.skills.v1";
    const log = $("[data-chat-log]", chat);
    const empty = $("[data-chat-empty]", chat);
    const greetingEl = $("[data-chat-greeting]", chat);
    const form = $("[data-chat-form]", chat);
    const ta = $("textarea", form);
    const send = $("[data-chat-send]", chat);
    const histEl = $("[data-chat-history]", chat);
    const histSearchEl = $("[data-history-search]", chat);
    const histDefaultBar = $("[data-history-default-bar]", chat);
    const histEditBar = $("[data-history-edit-bar]", chat);
    const histDeleteModeBtn = $("[data-history-delete-mode]", chat);
    const histRenameBtn = $("[data-history-rename-cur]", chat);
    const histDeleteSelBtn = $("[data-history-delete-selected]", chat);
    const histClearAllBtn = $("[data-history-clear-all]", chat);
    const histCancelEditBtn = $("[data-history-cancel-edit]", chat);
    const modelBtns = $$("[data-model]", chat);
    const effortBtns = $$("[data-effort]", chat);
    const chatLabel = $("[data-chat-label]", chat);
    const modelPill = $("[data-model-sheet-open]", chat);
    const modelSheet = $("[data-model-sheet]", chat);
    const skillsSheet = $("[data-skills-sheet]", chat);
    const skillsOpenBtn = $("[data-skills-sheet-open]", chat);
    const skillsListEl = $("[data-skills-list]", chat);
    const skillsUploadBtn = $("[data-skills-upload-btn]", chat);
    const skillsClearBtn = $("[data-skills-clear-btn]", chat);
    const quotaBadge = $("[data-quota-badge]", chat);
    const scrollBottomBtn = $("[data-scroll-bottom]", chat);
    const drawerToggle = $("[data-drawer-toggle]", chat);
    const drawerClose = $("[data-drawer-close]", chat);
    const drawerBackdrop = $("[data-drawer-backdrop]", chat);
    const attachToggle = $("[data-attach-toggle]", chat);
    const attachMenu = $("[data-attach-menu]", chat);
    const attachPhotoBtn = $("[data-attach-photo]", chat);
    const attachFileBtn = $("[data-attach-file]", chat);
    const attachSkillBtn = $("[data-attach-skill]", chat);
    const photoInput = $("[data-file-photo]", chat);
    const docInput = $("[data-file-doc]", chat);
    const skillInput = $("[data-file-skill]", chat);
    const attachListEl = $("[data-chat-attachments]", chat);

    let chats = [];
    let cur = null;
    let controller = null;
    let isSubmitting = false;
    let realtimeChan = null;
    let pendingAttachments = [];
    let effort = "none";
    let historyEditMode = false;
    let selectedHistoryIds = new Set();
    let historyQuery = "";
    let skills = [];

    const EFFORT_LABELS = { none: "Instant", low: "Think", high: "Think hard" };
    const MODEL_LABELS = { "lunar-apex": "Lunar Apex", "lunar-plus": "Lunar Plus", "lunar-pro": "Lunar Pro" };

    const loadSkills = () => {
      try { skills = JSON.parse(localStorage.getItem(SKILLS_KEY) || "[]"); } catch (_) { skills = []; }
    };
    const saveSkills = () => {
      try { localStorage.setItem(SKILLS_KEY, JSON.stringify(skills.slice(0, 25))); } catch (_) {}
    };
    loadSkills();

    const loadLocalChats = () => {
      try { chats = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (_) { chats = []; }
    };
    const saveLocal = () => {
      if (authState.enabled) return;
      try { localStorage.setItem(KEY, JSON.stringify(chats.slice(0, 30))); } catch (_) {}
    };

    const params = new URLSearchParams(location.search);
    let model = params.get("model") || (modelBtns[0] && modelBtns[0].dataset.model) || "lunar-apex";
    if (!MODEL_LABELS[model]) model = "lunar-apex";

    function updateModelPill() {
      const mLabel = MODEL_LABELS[model] || "Lunar Apex";
      const eLabel = EFFORT_LABELS[effort] || "Instant";
      if (modelPill) modelPill.textContent = `${mLabel} · ${eLabel}`;
    }

    function setModel(m, syncUrl = false) {
      model = MODEL_LABELS[m] ? m : "lunar-apex";
      modelBtns.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.model === model)));
      const label = MODEL_LABELS[model];
      if (ta) ta.placeholder = `Message ${label}...`;
      if (chatLabel) chatLabel.textContent = `Message ${label}`;
      if (cur) cur.model = model;
      updateModelPill();
      if (syncUrl && window.history && window.history.replaceState) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("model", model);
        window.history.replaceState(null, "", nextUrl.pathname + nextUrl.search);
      }
    }

    function setEffort(next) {
      effort = EFFORT_LABELS[next] ? next : "none";
      effortBtns.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.effort === effort)));
      updateModelPill();
    }

    modelBtns.forEach((b) => b.addEventListener("click", () => setModel(b.dataset.model, true)));
    effortBtns.forEach((b) => b.addEventListener("click", () => setEffort(b.dataset.effort)));
    setModel(model);
    setEffort(effort);

    function updateGreeting() {
      if (!greetingEl) return;
      const u = authState.session && authState.session.user;
      if (!u) { greetingEl.textContent = "Lunar AI Chat"; return; }
      const h = new Date().getHours();
      const salutation = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
      const name = (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) || (u.email ? u.email.split("@")[0] : "");
      greetingEl.textContent = name ? `${salutation}, ${name}` : "Lunar AI Chat";
    }

    function setDrawerOpen(open) {
      const isMobile = window.matchMedia("(max-width: 900px)").matches;
      if (isMobile) {
        chat.classList.toggle("is-drawer-open", open);
        if (drawerBackdrop) drawerBackdrop.hidden = !open;
        if (drawerToggle) drawerToggle.setAttribute("aria-expanded", String(open));
      } else {
        const collapsed = !open;
        chat.classList.toggle("is-sidebar-collapsed", collapsed);
        if (drawerToggle) drawerToggle.setAttribute("aria-expanded", String(open));
      }
    }
    if (drawerToggle) {
      drawerToggle.addEventListener("click", () => {
        const isMobile = window.matchMedia("(max-width: 900px)").matches;
        const open = isMobile ? !chat.classList.contains("is-drawer-open") : chat.classList.contains("is-sidebar-collapsed");
        setDrawerOpen(open);
      });
    }
    if (drawerClose) drawerClose.addEventListener("click", () => setDrawerOpen(false));
    if (drawerBackdrop) drawerBackdrop.addEventListener("click", () => setDrawerOpen(false));

    function makeSheetToggle(sheetEl, triggerBtn) {
      let timer = 0;
      return (open) => {
        if (!sheetEl) return;
        clearTimeout(timer);
        if (open) {
          sheetEl.hidden = false;
          requestAnimationFrame(() => requestAnimationFrame(() => sheetEl.classList.add("is-open")));
        } else {
          sheetEl.classList.remove("is-open");
          timer = setTimeout(() => { sheetEl.hidden = true; }, 230);
        }
        if (triggerBtn) triggerBtn.setAttribute("aria-expanded", String(open));
      };
    }

    const setModelSheetOpen = makeSheetToggle(modelSheet, modelPill);
    const setSkillsSheetOpen = makeSheetToggle(skillsSheet, skillsOpenBtn);

    if (modelPill) modelPill.addEventListener("click", () => setModelSheetOpen(true));
    $$("[data-model-sheet-close]", chat).forEach((b) => b.addEventListener("click", () => setModelSheetOpen(false)));
    if (modelSheet) modelSheet.addEventListener("click", (e) => { if (e.target === modelSheet) setModelSheetOpen(false); });

    if (skillsOpenBtn) skillsOpenBtn.addEventListener("click", () => setSkillsSheetOpen(true));
    $$("[data-skills-sheet-close]", chat).forEach((b) => b.addEventListener("click", () => setSkillsSheetOpen(false)));
    if (skillsSheet) skillsSheet.addEventListener("click", (e) => { if (e.target === skillsSheet) setSkillsSheetOpen(false); });

    function renderSkills() {
      const activeCount = skills.filter((s) => s.active).length;
      if (skillsOpenBtn) skillsOpenBtn.textContent = `Skills (${activeCount})`;
      if (!skillsListEl) return;
      skillsListEl.innerHTML = "";
      if (!skills.length) {
        const p = document.createElement("p");
        p.className = "chat-history-empty";
        p.textContent = "No skills uploaded yet. Upload .md files or a .zip skill folder.";
        skillsListEl.appendChild(p);
        return;
      }
      skills.forEach((sk, idx) => {
        const card = document.createElement("div");
        card.className = "chat-skill-card";
        const info = document.createElement("div");
        info.className = "chat-skill-info";
        const nm = document.createElement("span");
        nm.className = "chat-skill-name";
        nm.textContent = sk.name;
        const mt = document.createElement("span");
        mt.className = "chat-skill-meta";
        mt.textContent = `${sk.files.length} file(s)`;
        info.append(nm, mt);

        const ctrls = document.createElement("div");
        ctrls.className = "chat-skill-controls";
        const tog = document.createElement("button");
        tog.type = "button";
        tog.className = "chat-skill-toggle";
        tog.setAttribute("aria-pressed", String(Boolean(sk.active)));
        tog.textContent = sk.active ? "Active" : "Off";
        tog.addEventListener("click", () => {
          sk.active = !sk.active;
          saveSkills();
          renderSkills();
        });
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "chat-text-btn is-danger";
        rm.textContent = "Remove";
        rm.addEventListener("click", () => {
          skills.splice(idx, 1);
          saveSkills();
          renderSkills();
        });
        ctrls.append(tog, rm);
        card.append(info, ctrls);
        skillsListEl.appendChild(card);
      });
    }
    renderSkills();

    function buildActiveSkillsContext() {
      const active = skills.filter((s) => s.active);
      if (!active.length) return "";
      return active
        .map((sk) => {
          const filesText = sk.files.map((f) => `[File: ${f.path}]\n${f.content}`).join("\n\n");
          return `### Skill: ${sk.name}\n${filesText}`;
        })
        .join("\n\n")
        .slice(0, 12000);
    }

    async function handleSkillFiles(fileList) {
      const arr = Array.from(fileList || []);
      if (!arr.length) return;
      for (const file of arr) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".zip")) {
          try {
            const buf = await file.arrayBuffer();
            const parsed = await parseZipFiles(buf);
            if (!parsed.length) {
              announce(`No readable .md or text files found in ${file.name}.`);
              continue;
            }
            const skillName = file.name.replace(/\.zip$/i, "");
            skills.push({ id: String(Date.now()) + Math.random(), name: skillName, active: true, files: parsed });
          } catch (err) {
            announce(err.message || `Failed to read ${file.name}`);
          }
        } else {
          try {
            const text = await file.text();
            skills.push({
              id: String(Date.now()) + Math.random(),
              name: file.name,
              active: true,
              files: [{ path: file.name, content: text.slice(0, 8000) }],
            });
          } catch (_) {}
        }
      }
      saveSkills();
      renderSkills();
      setSkillsSheetOpen(true);
    }

    if (skillsUploadBtn && skillInput) skillsUploadBtn.addEventListener("click", () => skillInput.click());
    if (skillsClearBtn) {
      skillsClearBtn.addEventListener("click", () => {
        skills = [];
        saveSkills();
        renderSkills();
      });
    }
    if (attachSkillBtn && skillInput) {
      attachSkillBtn.addEventListener("click", () => {
        setAttachMenuOpen(false);
        skillInput.click();
      });
    }
    if (skillInput) {
      skillInput.addEventListener("change", async () => {
        const files = skillInput.files;
        await handleSkillFiles(files);
        skillInput.value = "";
      });
    }

    let attachCloseTimer = 0;
    function setAttachMenuOpen(open) {
      if (!attachMenu) return;
      clearTimeout(attachCloseTimer);
      if (open) {
        attachMenu.classList.add("is-animating-out");
        attachMenu.hidden = false;
        requestAnimationFrame(() => attachMenu.classList.remove("is-animating-out"));
      } else {
        attachMenu.classList.add("is-animating-out");
        attachCloseTimer = setTimeout(() => {
          attachMenu.hidden = true;
          attachMenu.classList.remove("is-animating-out");
        }, 180);
      }
      if (attachToggle) attachToggle.setAttribute("aria-expanded", String(open));
    }
    if (attachToggle) {
      attachToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        setAttachMenuOpen(attachMenu ? attachMenu.hidden : false);
      });
    }
    document.addEventListener("click", (e) => {
      if (attachMenu && !attachMenu.hidden && !e.target.closest(".chat-attach-wrap")) setAttachMenuOpen(false);
    });

    function renderAttachments() {
      if (!attachListEl) return;
      attachListEl.innerHTML = "";
      attachListEl.hidden = pendingAttachments.length === 0;
      pendingAttachments.forEach((att, idx) => {
        const chip = document.createElement("div");
        chip.className = "chat-att-chip";
        if (att.type === "image") {
          const img = document.createElement("img");
          img.className = "chat-att-thumb";
          img.src = att.dataUrl;
          img.alt = att.name;
          chip.appendChild(img);
        }
        const name = document.createElement("span");
        name.className = "chat-att-name";
        name.textContent = att.name;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "chat-att-remove";
        rm.setAttribute("aria-label", `Remove ${att.name}`);
        rm.textContent = "x";
        rm.addEventListener("click", () => { pendingAttachments.splice(idx, 1); renderAttachments(); });
        chip.append(name, rm);
        attachListEl.appendChild(chip);
      });
    }

    function readImageResized(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read image."));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => resolve(String(reader.result));
          img.onload = () => {
            const maxDim = 1280;
            const { width, height } = img;
            if (width <= maxDim && height <= maxDim) { resolve(String(reader.result)); return; }
            const scale = maxDim / Math.max(width, height);
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.85));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });
    }

    if (attachPhotoBtn && photoInput) {
      attachPhotoBtn.addEventListener("click", () => { setAttachMenuOpen(false); photoInput.click(); });
      photoInput.addEventListener("change", async () => {
        const file = photoInput.files && photoInput.files[0];
        photoInput.value = "";
        if (!file) return;
        try {
          const dataUrl = await readImageResized(file);
          pendingAttachments.push({ type: "image", name: file.name, dataUrl });
          renderAttachments();
        } catch (err) { announce(err.message); }
      });
    }

    if (attachFileBtn && docInput) {
      attachFileBtn.addEventListener("click", () => { setAttachMenuOpen(false); docInput.click(); });
      docInput.addEventListener("change", async () => {
        const file = docInput.files && docInput.files[0];
        docInput.value = "";
        if (!file) return;
        try {
          const text = await file.text();
          pendingAttachments.push({ type: "file", name: file.name, text: text.slice(0, 12000) });
          renderAttachments();
        } catch (_) { announce("Could not read file."); }
      });
    }

    function renderEmptyGate() {
      let gateBtn = $("[data-chat-signin-gate]", empty);
      if (authState.enabled && !(authState.session && authState.session.user)) {
        if (!gateBtn) {
          gateBtn = document.createElement("button");
          gateBtn.type = "button";
          gateBtn.className = "d-btn lg-btn auth-gate-btn";
          gateBtn.setAttribute("data-chat-signin-gate", "");
          gateBtn.textContent = "Sign In to Sync & Chat";
          gateBtn.addEventListener("click", () => openAuthDialog());
          empty.appendChild(gateBtn);
        }
      } else if (gateBtn) {
        gateBtn.remove();
      }
    }

    function updateHistoryEditControls() {
      if (histDefaultBar) histDefaultBar.hidden = historyEditMode;
      if (histEditBar) histEditBar.hidden = !historyEditMode;
      if (histDeleteSelBtn) {
        histDeleteSelBtn.textContent = `Delete (${selectedHistoryIds.size})`;
        histDeleteSelBtn.disabled = selectedHistoryIds.size === 0;
      }
    }

    async function deleteChatsByIds(ids) {
      if (!ids.length) return;
      const idSet = new Set(ids);
      if (cur && idSet.has(cur.id)) {
        stop();
        cur = null;
      }
      chats = chats.filter((c) => !idSet.has(c.id));
      selectedHistoryIds.clear();
      historyEditMode = false;
      saveLocal();
      renderHistory();
      renderLog();
      if (authState.enabled && authState.client && authState.session && authState.session.user) {
        try {
          await authState.client.from("conversations").delete().in("id", ids);
        } catch (_) {}
      }
      announce("Selected chats deleted.");
    }

    if (histDeleteModeBtn) {
      histDeleteModeBtn.addEventListener("click", () => {
        historyEditMode = true;
        selectedHistoryIds.clear();
        renderHistory();
      });
    }
    if (histCancelEditBtn) {
      histCancelEditBtn.addEventListener("click", () => {
        historyEditMode = false;
        selectedHistoryIds.clear();
        renderHistory();
      });
    }
    if (histDeleteSelBtn) {
      histDeleteSelBtn.addEventListener("click", () => deleteChatsByIds(Array.from(selectedHistoryIds)));
    }
    if (histClearAllBtn) {
      histClearAllBtn.addEventListener("click", () => {
        if (!chats.length) return;
        if (window.confirm("Delete all chat history?")) {
          deleteChatsByIds(chats.map((c) => c.id));
        }
      });
    }
    if (histRenameBtn) {
      histRenameBtn.addEventListener("click", async () => {
        if (!cur) return;
        const nextTitle = window.prompt("Rename chat:", cur.title || "New chat");
        if (!nextTitle || !nextTitle.trim()) return;
        cur.title = nextTitle.trim().slice(0, 60);
        saveLocal();
        renderHistory();
        if (authState.enabled && authState.client && authState.session && authState.session.user) {
          try { await authState.client.from("conversations").update({ title: cur.title }).eq("id", cur.id); } catch (_) {}
        }
      });
    }
    if (histSearchEl) {
      histSearchEl.addEventListener("input", () => {
        historyQuery = histSearchEl.value.trim().toLowerCase();
        renderHistory();
      });
    }

    function renderHistory() {
      histEl.innerHTML = "";
      updateHistoryEditControls();
      const filtered = historyQuery
        ? chats.filter((c) => (c.title || "New chat").toLowerCase().includes(historyQuery))
        : chats;
      if (!filtered.length) {
        const note = document.createElement("p");
        note.className = "chat-history-empty";
        note.textContent = historyQuery ? "No matching chats." : "No recent chats yet.";
        histEl.appendChild(note);
        return;
      }
      filtered.forEach((c) => {
        const row = document.createElement("div");
        row.className = "chat-history-item" + (cur && c.id === cur.id ? " on" : "");

        if (historyEditMode) {
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "chat-history-check";
          cb.checked = selectedHistoryIds.has(c.id);
          cb.setAttribute("aria-label", `Select ${c.title || "chat"}`);
          cb.addEventListener("change", () => {
            if (cb.checked) selectedHistoryIds.add(c.id);
            else selectedHistoryIds.delete(c.id);
            updateHistoryEditControls();
          });
          row.appendChild(cb);
        }

        const b = document.createElement("button");
        b.type = "button";
        b.className = "chat-history-open";
        b.textContent = c.title || "New chat";
        b.title = c.title || "";
        b.addEventListener("click", () => {
          if (historyEditMode) {
            if (selectedHistoryIds.has(c.id)) selectedHistoryIds.delete(c.id);
            else selectedHistoryIds.add(c.id);
            renderHistory();
            return;
          }
          open(c.id);
          if (window.matchMedia("(max-width: 900px)").matches) setDrawerOpen(false);
        });
        row.appendChild(b);
        histEl.appendChild(row);
      });
    }

    function extractThinkTags(raw) {
      const s = String(raw || "");
      const m = s.match(/^\s*<think>([\s\S]*?)(?:<\/think>|$)/i);
      if (!m) return { reasoning: "", content: s };
      return { reasoning: m[1].trim(), content: s.slice(m[0].length).replace(/^\s+/, "") };
    }

    function msgEl(m, idx) {
      const b = document.createElement("div");
      b.className = "bubble " + (m.role === "user" ? "user" : "bot");
      if (m.role === "user") {
        if (Array.isArray(m.attachments) && m.attachments.length) {
          const wrap = document.createElement("div");
          wrap.className = "msg-attachments";
          m.attachments.forEach((att) => {
            if (att.type === "image" && att.dataUrl) {
              const img = document.createElement("img");
              img.className = "msg-att-img";
              img.src = att.dataUrl;
              img.alt = att.name || "Uploaded image";
              wrap.appendChild(img);
            } else {
              const tag = document.createElement("span");
              tag.className = "msg-att-file";
              tag.textContent = att.name || "Attached file";
              wrap.appendChild(tag);
            }
          });
          b.appendChild(wrap);
        }
        const txt = document.createElement("div");
        txt.textContent = m.displayContent != null ? m.displayContent : m.content;
        b.appendChild(txt);

        if (typeof idx === "number") {
          const acts = document.createElement("div");
          acts.className = "msg-actions";
          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "msg-action-btn";
          editBtn.dataset.msgEdit = String(idx);
          editBtn.textContent = "Edit";
          acts.appendChild(editBtn);
          b.appendChild(acts);
        }
      } else {
        const splitThink = extractThinkTags(m.content || "");
        const finalReasoning = m.reasoning || splitThink.reasoning;
        const finalContent = splitThink.content;
        b.innerHTML =
          (finalReasoning ? `<details class="thinking"><summary>Thought process</summary>${esc(finalReasoning)}</details>` : "") +
          md(finalContent);
        if (m.meta) {
          const meta = document.createElement("div");
          meta.className = "msg-meta";
          meta.textContent = m.meta;
          b.appendChild(meta);
        }
        if (typeof idx === "number" && m.content) {
          const acts = document.createElement("div");
          acts.className = "msg-actions";
          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "msg-action-btn";
          copyBtn.dataset.msgCopy = String(idx);
          copyBtn.textContent = "Copy";
          acts.appendChild(copyBtn);
          if (cur && idx === cur.messages.length - 1) {
            const retryBtn = document.createElement("button");
            retryBtn.type = "button";
            retryBtn.className = "msg-action-btn";
            retryBtn.dataset.msgRetry = "1";
            retryBtn.textContent = "Retry";
            acts.appendChild(retryBtn);
          }
          b.appendChild(acts);
        }
      }
      return b;
    }

    function updateScrollBtn() {
      if (!scrollBottomBtn) return;
      const dist = log.scrollHeight - log.scrollTop - log.clientHeight;
      scrollBottomBtn.hidden = dist < 140;
    }
    log.addEventListener("scroll", updateScrollBtn, { passive: true });
    if (scrollBottomBtn) {
      scrollBottomBtn.addEventListener("click", () => {
        log.scrollTo({ top: log.scrollHeight, behavior: "smooth" });
      });
    }

    function renderLog() {
      $$(".bubble", log).forEach((b) => b.remove());
      const has = cur && Array.isArray(cur.messages) && cur.messages.length > 0;
      empty.hidden = has;
      renderEmptyGate();
      updateGreeting();
      if (has) cur.messages.forEach((m, idx) => log.appendChild(msgEl(m, idx)));
      log.scrollTop = has ? log.scrollHeight : 0;
      updateScrollBtn();
    }

    // Delegated clicks: code copy, full message copy, edit user prompt, retry last reply
    log.addEventListener("click", async (e) => {
      const codeBtn = e.target.closest("[data-copy-code]");
      if (codeBtn) {
        const block = codeBtn.closest(".code-block");
        const codeEl = block && block.querySelector("pre code");
        if (!codeEl) return;
        const ok = await copyTextWithFallback(codeEl.textContent || "");
        codeBtn.textContent = ok ? "Copied" : "Failed";
        codeBtn.classList.toggle("is-copied", ok);
        setTimeout(() => { codeBtn.textContent = "Copy"; codeBtn.classList.remove("is-copied"); }, 1800);
        return;
      }

      const msgCopyBtn = e.target.closest("[data-msg-copy]");
      if (msgCopyBtn && cur) {
        const idx = parseInt(msgCopyBtn.dataset.msgCopy, 10);
        const m = cur.messages[idx];
        if (!m) return;
        const clean = extractThinkTags(m.content || "").content || m.content || "";
        const ok = await copyTextWithFallback(clean);
        msgCopyBtn.textContent = ok ? "Copied" : "Failed";
        setTimeout(() => { msgCopyBtn.textContent = "Copy"; }, 1800);
        return;
      }

      const editBtn = e.target.closest("[data-msg-edit]");
      if (editBtn && cur && !controller && !isSubmitting) {
        const idx = parseInt(editBtn.dataset.msgEdit, 10);
        const m = cur.messages[idx];
        if (!m) return;
        ta.value = m.displayContent != null ? m.displayContent : m.content;
        ta.style.height = "auto";
        ta.style.height = Math.min(ta.scrollHeight, 180) + "px";
        cur.messages = cur.messages.slice(0, idx);
        saveLocal();
        renderLog();
        ta.focus();
        return;
      }

      const retryBtn = e.target.closest("[data-msg-retry]");
      if (retryBtn && cur && !controller && !isSubmitting) {
        if (cur.messages.length && cur.messages[cur.messages.length - 1].role === "assistant") {
          cur.messages.pop();
        }
        const lastUser = cur.messages[cur.messages.length - 1];
        if (!lastUser || lastUser.role !== "user") return;
        cur.messages.pop();
        renderLog();
        submit(lastUser.displayContent != null ? lastUser.displayContent : lastUser.content, lastUser.attachments || []);
      }
    });

    const statusEl = $("[data-chat-status]", chat);
    const announce = (t) => { if (statusEl) statusEl.textContent = t; };
    function stop() { if (controller) controller.abort(); }

    async function loadRemoteMessages(conv) {
      if (!authState.client || !conv || conv.loaded) return;
      const { data, error } = await authState.client
        .from("messages")
        .select("id, role, content, reasoning, meta, created_at")
        .eq("conversation_id", conv.id)
        .order("created_at", { ascending: true });
      if (!error && Array.isArray(data)) {
        conv.messages = data;
        conv.loaded = true;
      }
    }

    async function open(id) {
      stop();
      cur = chats.find((c) => c.id === id) || null;
      if (cur && cur.model) setModel(cur.model);
      if (authState.enabled && cur && !cur.loaded) await loadRemoteMessages(cur);
      renderHistory();
      renderLog();
    }

    function newChat() {
      stop();
      cur = null;
      pendingAttachments = [];
      renderAttachments();
      renderHistory();
      renderLog();
      if (window.matchMedia("(max-width: 900px)").matches) setDrawerOpen(false);
      ta.focus();
    }
    $$("[data-chat-new]", chat).forEach((b) => b.addEventListener("click", newChat));

    async function syncFromSupabase() {
      if (!authState.client || !(authState.session && authState.session.user)) {
        chats = []; cur = null; renderHistory(); renderLog(); return;
      }
      const userId = authState.session.user.id;
      const { data, error } = await authState.client
        .from("conversations")
        .select("id, title, model, updated_at")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(30);
      if (!error && Array.isArray(data)) {
        const prevMap = new Map(chats.map((c) => [c.id, c]));
        chats = data.map((row) => {
          const old = prevMap.get(row.id);
          return {
            id: row.id, title: row.title, model: row.model,
            messages: old ? old.messages : [], loaded: old ? old.loaded : false,
          };
        });
        if (cur) {
          cur = chats.find((c) => c.id === cur.id) || null;
          if (cur && !cur.loaded) await loadRemoteMessages(cur);
        }
        renderHistory();
        renderLog();
      }
    }

    function teardownRealtime() {
      if (realtimeChan && authState.client) {
        authState.client.removeChannel(realtimeChan);
        realtimeChan = null;
      }
    }

    function setupRealtime(userId) {
      teardownRealtime();
      if (!authState.client || !userId) return;
      realtimeChan = authState.client
        .channel(`lunar-sync-${userId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "conversations", filter: `user_id=eq.${userId}` }, () => {
          if (!isSubmitting && !controller) syncFromSupabase();
        })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `user_id=eq.${userId}` }, (payload) => {
          if (isSubmitting || controller) return;
          const row = payload.new;
          if (cur && row && row.conversation_id === cur.id) {
            const exists = cur.messages.some(
              (m) => (m.id && m.id === row.id) || (m._local && m.role === row.role && m.content === row.content)
            );
            if (!exists) { cur.messages.push(row); renderLog(); }
          }
        })
        .subscribe();
    }

    authState.onChange(async (state) => {
      updateGreeting();
      if (!state.enabled) { loadLocalChats(); renderHistory(); renderLog(); return; }
      if (state.session && state.session.user) {
        fetchAccountQuota(state.session).then((q) => {
          if (!quotaBadge || !q) return;
          quotaBadge.hidden = false;
          quotaBadge.textContent = (q.isDeveloper || q.limit === "unlimited")
            ? "Unlimited"
            : `${q.remaining}/${q.limit} left`;
        });
        await syncFromSupabase();
        setupRealtime(state.session.user.id);
      } else {
        teardownRealtime();
        chats = []; cur = null;
        const nextUrl = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.replace(`/login?next=${nextUrl}`);
      }
    });

    async function persistRemoteMessage(convId, userId, msg) {
      if (!authState.enabled || !authState.client || !userId) return;
      const { data } = await authState.client
        .from("messages")
        .insert({
          conversation_id: convId, user_id: userId, role: msg.role,
          content: typeof msg.content === "string" ? msg.content : msg.displayContent || "",
          reasoning: msg.reasoning || null, meta: msg.meta || null,
        })
        .select("id")
        .single();
      if (data && data.id) msg.id = data.id;
      await authState.client.from("conversations").update({ model, updated_at: new Date().toISOString() }).eq("id", convId);
    }

    async function submit(q, overrideAttachments = null) {
      q = (q || "").trim();
      const attachments = overrideAttachments || pendingAttachments.slice();
      if ((!q && attachments.length === 0) || controller || isSubmitting) return;

      if (authState.enabled && !(authState.session && authState.session.user)) {
        ta.value = q;
        openAuthDialog();
        return;
      }

      isSubmitting = true;
      if (!overrideAttachments) {
        pendingAttachments = [];
        renderAttachments();
      }

      const fileNotes = attachments
        .filter((a) => a.type === "file")
        .map((a) => `[Attached file: ${a.name}]\n\`\`\`\n${a.text}\n\`\`\``)
        .join("\n\n");
      const textBody = [q, fileNotes].filter(Boolean).join("\n\n") || "Please analyze the attached image.";
      const imageParts = attachments
        .filter((a) => a.type === "image")
        .map((a) => ({ type: "image_url", image_url: { url: a.dataUrl } }));
      const apiContent = imageParts.length ? [{ type: "text", text: textBody }, ...imageParts] : textBody;

      const userId = authState.session && authState.session.user ? authState.session.user.id : null;
      const titleSeed = q || (attachments[0] && attachments[0].name) || "New chat";

      try {
        if (!cur) {
          if (authState.enabled && authState.client && userId) {
            const { data, error } = await authState.client
              .from("conversations")
              .insert({ user_id: userId, title: titleSeed.slice(0, 60), model })
              .select("id, title, model")
              .single();
            if (error || !data) { announce("Could not create conversation."); return; }
            cur = { id: data.id, title: data.title, model: data.model, messages: [], loaded: true };
            chats.unshift(cur);
          } else {
            cur = { id: String(Date.now()), title: titleSeed.slice(0, 60), model, messages: [], loaded: true };
            chats.unshift(cur);
          }
        }

        const conv = cur;
        conv.model = model;
        const userMsg = { role: "user", content: textBody, displayContent: q, attachments, apiContent, _local: true };
        conv.messages.push(userMsg);
        renderHistory();
        renderLog();

        controller = new AbortController();
        send.textContent = "Stop";
        log.setAttribute("aria-busy", "true");

        if (authState.enabled && userId) await persistRemoteMessage(conv.id, userId, userMsg);

        const reply = { role: "assistant", content: "", reasoning: "", _local: true };
        const el = msgEl(reply);
        el.classList.add("typing", "is-entering");
        log.appendChild(el);
        const started = performance.now();
        const paint = () => {
          if (cur !== conv) return;
          const splitThink = extractThinkTags(reply.content);
          const liveReasoning = reply.reasoning || splitThink.reasoning;
          const liveContent = splitThink.content;
          el.innerHTML =
            (liveReasoning ? `<details class="thinking" open><summary>Thinking...</summary>${esc(liveReasoning)}</details>` : "") +
            md(liveContent);
          log.scrollTop = log.scrollHeight;
        };
        let saved = false;
        try {
          const history = conv.messages.map((m) => ({ role: m.role, content: m.apiContent || m.content })).slice(-20);
          const usage = await streamChat({
            model: conv.model,
            messages: history,
            effort,
            skillsContext: buildActiveSkillsContext(),
            signal: controller.signal,
            onQuota: ({ remaining, limit }) => {
              if (!quotaBadge) return;
              quotaBadge.hidden = false;
              quotaBadge.textContent = limit === "unlimited" ? "Unlimited" : `${remaining}/${limit} left`;
            },
            onDelta: (t) => { reply.content += t; paint(); },
            onReasoning: (t) => { reply.reasoning += t; paint(); },
          });
          const splitFinal = extractThinkTags(reply.content);
          if (!reply.reasoning && splitFinal.reasoning) {
            reply.reasoning = splitFinal.reasoning;
            reply.content = splitFinal.content;
          }
          const secs = ((performance.now() - started) / 1000).toFixed(1);
          const name = MODEL_LABELS[conv.model] || conv.model;
          reply.meta = `${name} · ${secs}s` + (usage && usage.completion_tokens ? ` · ${usage.completion_tokens} tokens` : "");
          if (!reply.content) reply.content = reply.reasoning ? "_(Reasoning reached token limit before writing a final answer. Try retrying or switching to Lunar Plus.)_" : "_(no reply)_";
          conv.messages.push(reply);
          if (authState.enabled && userId) await persistRemoteMessage(conv.id, userId, reply);
          saved = true;
          announce("Reply complete.");
        } catch (err) {
          if (err.name === "AbortError") {
            if (reply.content) {
              reply.meta = "Stopped";
              conv.messages.push(reply);
              if (authState.enabled && userId) await persistRemoteMessage(conv.id, userId, reply);
              saved = true;
            }
            announce("Stopped.");
          } else {
            conv.messages.pop();
            if (cur === conv) {
              const eb = errorBubble(err);
              const acts = document.createElement("div");
              acts.className = "msg-actions";
              const retryBtn = document.createElement("button");
              retryBtn.type = "button";
              retryBtn.className = "msg-action-btn";
              retryBtn.textContent = "Retry";
              retryBtn.addEventListener("click", () => submit(q, attachments));
              acts.appendChild(retryBtn);
              eb.appendChild(acts);
              el.replaceWith(eb);
              ta.value = q;
              log.scrollTop = log.scrollHeight;
            }
            if (err.status === 401 && authState.enabled) openAuthDialog();
            announce(err.message);
          }
        } finally {
          controller = null;
          send.textContent = "Send";
          log.removeAttribute("aria-busy");
          saveLocal();
          if (cur === conv) {
            if (saved) renderLog();
            else el.classList.toggle("typing", false);
          }
          renderHistory();
        }
      } finally {
        isSubmitting = false;
      }
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (controller) { stop(); return; }
      if (isSubmitting) return;
      const q = ta.value;
      ta.value = "";
      ta.style.height = "";
      submit(q);
    });
    send.addEventListener("click", (e) => { if (controller) { e.preventDefault(); stop(); } });
    chat.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (attachMenu && !attachMenu.hidden) { setAttachMenuOpen(false); return; }
        if (modelSheet && !modelSheet.hidden) { setModelSheetOpen(false); return; }
        if (skillsSheet && !skillsSheet.hidden) { setSkillsSheetOpen(false); return; }
        if (chat.classList.contains("is-drawer-open")) { setDrawerOpen(false); return; }
        if (controller) { e.preventDefault(); stop(); }
      }
    });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
    });
    ta.addEventListener("input", () => {
      ta.style.height = "auto";
      ta.style.height = Math.min(ta.scrollHeight, 180) + "px";
    });
    $$(".chat-empty .chip", chat).forEach((c) => c.addEventListener("click", () => submit(c.textContent)));
  }

  // ---------- home: code tabs and copy ----------
  $$("[data-hcode]").forEach((box) => {
    const tabs = $$('[role="tab"]', box);
    const btn = $(".hcopy", box);
    const select = (tab, focus) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        const panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) panel.hidden = !on;
      });
      if (focus) tab.focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => select(t));
      t.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        e.preventDefault();
        select(tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length], true);
      });
    });
    if (btn) {
      btn.addEventListener("click", async () => {
        const on = tabs.find((t) => t.getAttribute("aria-selected") === "true");
        if (!on) return;
        const target = document.getElementById(on.getAttribute("aria-controls"));
        if (!target) return;
        try {
          await navigator.clipboard.writeText(target.textContent);
        } catch (_) {}
        btn.classList.add("done");
        setTimeout(() => btn.classList.remove("done"), 1600);
      });
    }
  });

  // ---------- header: phone menu ----------
  const menu = $(".site-header .menu");
  if (menu) {
    const close = () => {
      if (menu.open) menu.open = false;
    };
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menu.open) {
        close();
        $("summary", menu).focus();
      }
    });
    document.addEventListener("click", (e) => {
      if (!menu.contains(e.target)) close();
    });
    menu.addEventListener("focusout", (e) => {
      if (e.relatedTarget && !menu.contains(e.relatedTarget)) close();
    });
    $$(".menu-panel a", menu).forEach((a) => a.addEventListener("click", close));
  }

  // ---------- field lines: sway under the mouse ----------
  const fieldSway = (svg, host, wait) => {
    if (!svg || !host) return () => {};
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};

    const paths = $$(".lines path", svg).map((p) => {
      const d = p.getAttribute("d");
      const nums = d.match(/-?[\d.]+/g).map(Number);
      return { el: p, x0: +p.dataset.x0, d, nums };
    });
    if (!paths.length) return () => {};
    const ys = [];
    for (let i = 1; i < paths[0].nums.length; i += 2) ys.push(paths[0].nums[i]);
    const yMax = ys[ys.length - 1] || 360;

    let ready = !wait;
    let mx = 0, my = 0, on = false, raf = 0;

    const frame = () => {
      raf = 0;
      if (!on) {
        paths.forEach((p) => p.el.setAttribute("d", p.d));
        return;
      }
      const r = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      const sx = ((mx - r.left) / r.width) * vb.width;
      const sy = ((my - r.top) / r.height) * vb.height;
      paths.forEach((p) => {
        const dx = p.x0 - sx;
        const w = Math.exp(-(dx * dx) / 22000);
        let s = "";
        for (let i = 0; i < p.nums.length; i += 2) {
          const x = p.nums[i];
          const y = p.nums[i + 1];
          const vy = Math.exp(-Math.pow(y - sy, 2) / 14000);
          const pull = (sx - x) * 0.14 * w * vy * (1 - y / (yMax * 1.15));
          s += (i ? "L" : "M") + (Math.round((x + pull) * 10) / 10) + " " + y;
        }
        p.el.setAttribute("d", s);
      });
    };

    const kick = () => {
      if (ready && !raf) raf = requestAnimationFrame(frame);
    };
    host.addEventListener("pointermove", (e) => {
      mx = e.clientX;
      my = e.clientY;
      on = true;
      kick();
    });
    host.addEventListener("pointerleave", () => {
      on = false;
      kick();
    });

    return () => {
      ready = true;
    };
  };

  // ---------- home hero: field lines ----------
  (() => {
    const shown = (el) => getComputedStyle(el).display !== "none";
    const svg = $$(".hero .fl").filter(shown)[0];
    const mint = $$(".hero .mint-svg").filter(shown)[0];
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const intro = document.visibilityState === "visible" && "IntersectionObserver" in window;
    const paths = $$(".lines path", svg).map((p) => {
      const d = p.getAttribute("d");
      return { el: p, x0: +p.dataset.x0, d, nums: d.match(/-?[\d.]+/g).map(Number) };
    });
    const sways = $$(".hero .fl").map((el) => fieldSway(el, el.closest(".hero"), true));
    const sway = () => sways.forEach((on) => on());
    let raf = 0;
    let onSettled = () => {};
    const build = (p, k) => {
      let s = "";
      for (let i = 0; i < p.nums.length; i += 2) {
        s += (i ? "L" : "M") + (Math.round((p.x0 + (p.nums[i] - p.x0) * k) * 10) / 10) + " " + p.nums[i + 1];
      }
      return s;
    };
    const settle = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      paths.forEach((p) => p.el.setAttribute("d", p.d));
      if (mint) mint.classList.remove("play");
      onSettled();
    };
    const play = () => {
      let start = 0;
      const DUR = 2200, DELAY = 300, ease = (t) => 1 - Math.pow(1 - t, 3);
      const frame = (now) => {
        if (!start) start = now;
        const t = now - start;
        if (document.visibilityState !== "visible" || t > 5000) {
          settle();
          return;
        }
        const k = ease(Math.min(1, Math.max(0, t - DELAY) / DUR));
        if (k >= 1) {
          paths.forEach((p) => p.el.setAttribute("d", p.d));
          raf = 0;
          onSettled();
          return;
        }
        paths.forEach((p) => p.el.setAttribute("d", build(p, k)));
        raf = requestAnimationFrame(frame);
      };
      paths.forEach((p) => p.el.setAttribute("d", build(p, 0)));
      if (mint) mint.classList.add("play");
      raf = requestAnimationFrame(frame);
    };
    if (intro) {
      const io = new IntersectionObserver(
        (es) => {
          if (es[0].isIntersecting) {
            io.disconnect();
            play();
          }
        },
        { threshold: 0.2 }
      );
      io.observe(svg);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible" && raf) settle();
      });
    }
    if (intro) onSettled = sway;
    else sway();
  })();

  // ---------- uses: interactive tabs with keyboard support ----------
  $$(".ux").forEach((ux) => {
    const its = $$(".ux-it", ux);
    const pns = $$(".ux-pn", ux);
    const list = $(".ux-list", ux);
    if (!its.length || !pns.length) return;
    let i = 0;
    const show = (j, focus) => {
      i = j;
      its.forEach((b, n) => {
        const on = n === j;
        b.setAttribute("aria-selected", String(on));
        b.tabIndex = on ? 0 : -1;
      });
      pns.forEach((p, n) => {
        p.hidden = n !== j;
      });
      if (list && list.scrollWidth > list.clientWidth) {
        list.scrollTo({ left: its[j].offsetLeft - 16, behavior: "smooth" });
      }
      const bar = $(".ux-bar", its[j]);
      if (bar) {
        bar.style.display = "none";
        void bar.offsetHeight;
        bar.style.display = "";
      }
      if (focus) its[j].focus();
    };
    its.forEach((b, n) => {
      b.tabIndex = n === 0 ? 0 : -1;
      b.addEventListener("click", () => show(n));
      b.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") {
          e.preventDefault();
          show((i + 1) % its.length, true);
        } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
          e.preventDefault();
          show((i + its.length - 1) % its.length, true);
        }
      });
    });
  });

  // ---------- blog/cover-grid: load more pagination ----------
  $$("[data-more]").forEach((grid) => {
    const batch = parseInt(grid.dataset.more, 10) || 6;
    const cards = Array.from(grid.children);
    const wrap = grid.parentElement;
    const btn = wrap ? wrap.querySelector(".more-btn") : null;
    if (!btn || cards.length <= batch) return;
    cards.slice(batch).forEach((card) => card.classList.add("is-hidden"));
    btn.hidden = false;
    btn.addEventListener("click", () => {
      const hidden = cards.filter((c) => c.classList.contains("is-hidden"));
      hidden.slice(0, batch).forEach((card, idx) => {
        card.style.setProperty("--i", String(idx));
        card.classList.remove("is-hidden");
        card.classList.add("is-new");
      });
      if (!cards.some((c) => c.classList.contains("is-hidden"))) {
        btn.hidden = true;
      }
    });
  });

  // Boot auth
  initAuth();
})();
