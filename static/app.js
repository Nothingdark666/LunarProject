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
    let s = esc(src).replace(/```([\w+-]*)\n?([\s\S]*?)(```|$)/g, (_, lang, code) => {
      blocks.push(`<pre><code>${code.replace(/\n$/, "")}</code></pre>`);
      return `\u0000${blocks.length - 1}\u0000`;
    });
    s = s
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener nofollow">$1</a>');
    const out = [];
    for (const para of s.split(/\n{2,}/)) {
      const lines = para.split("\n");
      if (lines.every((l) => /^\s*[-*] /.test(l))) {
        out.push("<ul>" + lines.map((l) => "<li>" + l.replace(/^\s*[-*] /, "") + "</li>").join("") + "</ul>");
      } else if (lines.every((l) => /^\s*\d+[.)] /.test(l))) {
        out.push("<ol>" + lines.map((l) => "<li>" + l.replace(/^\s*\d+[.)] /, "") + "</li>").join("") + "</ol>");
      } else if (/^#{1,3} /.test(para)) {
        const lvl = para.match(/^#+/)[0].length;
        const [head, ...rest] = lines;
        out.push(`<h${lvl + 1}>${head.replace(/^#+ /, "")}</h${lvl + 1}>` + (rest.length ? "<p>" + rest.join("<br>") + "</p>" : ""));
      } else if (/^\u0000\d+\u0000$/.test(para.trim())) {
        out.push(para.trim());
      } else {
        out.push("<p>" + lines.join("<br>") + "</p>");
      }
    }
    return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[+i]);
  }

  function errorBubble(err) {
    const b = Object.assign(document.createElement("div"), { className: "bubble bot err" });
    b.append(Object.assign(document.createElement("p"), { textContent: err.message }));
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

  // Dedicated /account page handler
  const accountPage = $("[data-account-page]");
  if (accountPage) {
    const loadingBox = $("[data-account-loading]", accountPage);
    const outBox = $("[data-account-logged-out]", accountPage);
    const inBox = $("[data-account-logged-in]", accountPage);
    const identityEl = $("[data-account-identity]", accountPage);
    const emailEl = $("[data-account-email]", accountPage);
    const providerEl = $("[data-account-provider]", accountPage);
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

  async function streamChat({ model, messages, effort, onStart, onDelta, onReasoning, signal }) {
    const headers = { "Content-Type": "application/json" };
    if (authState.session && authState.session.access_token) {
      headers.Authorization = `Bearer ${authState.session.access_token}`;
    }

    const res = await fetch("/api/playground/chat", {
      method: "POST",
      headers,
      body: JSON.stringify({ model, messages, reasoning_effort: effort }),
      signal,
    }).catch((err) => {
      if (err.name === "AbortError") throw err;
      throw new Error("Couldn't reach Lunar Project. Check your connection and try again.");
    });

    if (!res.ok) {
      let msg = "Something went wrong. Please try again.";
      try {
        const j = await res.json();
        msg = (j.error && j.error.message) || msg;
      } catch (_) {}
      throw Object.assign(new Error(msg), { status: res.status });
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

  // ---------- chat playground (local fallback + Supabase real-time sync) ----------
  const chat = $("[data-chat]");
  if (chat) {
    const KEY = "lunar.chats.v1";
    const log = $("[data-chat-log]", chat);
    const empty = $("[data-chat-empty]", chat);
    const form = $("[data-chat-form]", chat);
    const ta = $("textarea", form);
    const send = $("[data-chat-send]", chat);
    const effortSel = $("[data-chat-effort]", chat);
    const histEl = $("[data-chat-history]", chat);
    const modelBtns = $$("[data-model]", chat);
    const chatLabel = $("[data-chat-label]", chat);

    let chats = [];
    let cur = null;
    let controller = null;
    let realtimeChan = null;

    const loadLocalChats = () => {
      try {
        chats = JSON.parse(localStorage.getItem(KEY) || "[]");
      } catch (_) {
        chats = [];
      }
    };
    const saveLocal = () => {
      if (authState.enabled) return;
      try {
        localStorage.setItem(KEY, JSON.stringify(chats.slice(0, 30)));
      } catch (_) {}
    };

    const params = new URLSearchParams(location.search);
    let model = params.get("model") || (modelBtns[0] && modelBtns[0].dataset.model);
    if (!modelBtns.some((b) => b.dataset.model === model) && modelBtns[0]) {
      model = modelBtns[0].dataset.model;
    }

    function setModel(m, syncUrl = false) {
      model = m;
      modelBtns.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.model === m)));
      const activeBtn = modelBtns.find((b) => b.dataset.model === m);
      const label = activeBtn ? activeBtn.textContent.trim() : "Lunar Apex";
      if (ta) ta.placeholder = `Message ${label}...`;
      if (chatLabel) chatLabel.textContent = `Message ${label}`;
      if (cur) cur.model = m;
      if (syncUrl && window.history && window.history.replaceState) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("model", m);
        window.history.replaceState(null, "", nextUrl.pathname + nextUrl.search);
      }
    }
    modelBtns.forEach((b) => b.addEventListener("click", () => setModel(b.dataset.model, true)));
    setModel(model);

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

    function renderHistory() {
      histEl.innerHTML = "";
      chats.forEach((c) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = c.title || "New chat";
        b.title = c.title || "";
        if (cur && c.id === cur.id) b.classList.add("on");
        b.addEventListener("click", () => open(c.id));
        histEl.appendChild(b);
      });
    }

    function msgEl(m) {
      const b = document.createElement("div");
      b.className = "bubble " + (m.role === "user" ? "user" : "bot");
      if (m.role === "user") {
        b.textContent = m.content;
      } else {
        b.innerHTML =
          (m.reasoning ? `<details class="thinking"><summary>Thought process</summary>${esc(m.reasoning)}</details>` : "") +
          md(m.content || "");
        if (m.meta) {
          const meta = document.createElement("div");
          meta.className = "msg-meta";
          meta.textContent = m.meta;
          b.appendChild(meta);
        }
      }
      return b;
    }

    function renderLog() {
      $$(".bubble", log).forEach((b) => b.remove());
      const has = cur && Array.isArray(cur.messages) && cur.messages.length > 0;
      empty.hidden = has;
      renderEmptyGate();
      if (has) cur.messages.forEach((m) => log.appendChild(msgEl(m)));
      log.scrollTop = has ? log.scrollHeight : 0;
    }

    const statusEl = $("[data-chat-status]", chat);
    const announce = (t) => {
      if (statusEl) statusEl.textContent = t;
    };
    function stop() {
      if (controller) controller.abort();
    }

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
      if (authState.enabled && cur && !cur.loaded) {
        await loadRemoteMessages(cur);
      }
      renderHistory();
      renderLog();
    }

    function newChat() {
      stop();
      cur = null;
      renderHistory();
      renderLog();
      ta.focus();
    }
    $$("[data-chat-new]", chat).forEach((b) => b.addEventListener("click", newChat));

    async function syncFromSupabase() {
      if (!authState.client || !(authState.session && authState.session.user)) {
        chats = [];
        cur = null;
        renderHistory();
        renderLog();
        return;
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
            id: row.id,
            title: row.title,
            model: row.model,
            messages: old ? old.messages : [],
            loaded: old ? old.loaded : false,
          };
        });
        if (cur) {
          const updatedCur = chats.find((c) => c.id === cur.id) || null;
          cur = updatedCur;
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
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "conversations", filter: `user_id=eq.${userId}` },
          () => {
            if (!controller) syncFromSupabase();
          }
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `user_id=eq.${userId}` },
          (payload) => {
            if (controller) return;
            const row = payload.new;
            if (cur && row && row.conversation_id === cur.id) {
              const exists = cur.messages.some((m) => m.id && m.id === row.id);
              if (!exists) {
                cur.messages.push(row);
                renderLog();
              }
            }
          }
        )
        .subscribe();
    }

    authState.onChange(async (state) => {
      if (!state.enabled) {
        loadLocalChats();
        renderHistory();
        renderLog();
        return;
      }
      if (state.session && state.session.user) {
        await syncFromSupabase();
        setupRealtime(state.session.user.id);
      } else {
        teardownRealtime();
        chats = [];
        cur = null;
        const nextUrl = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.replace(`/login?next=${nextUrl}`);
      }
    });

    async function persistRemoteMessage(convId, userId, msg) {
      if (!authState.enabled || !authState.client || !userId) return;
      const { data } = await authState.client
        .from("messages")
        .insert({
          conversation_id: convId,
          user_id: userId,
          role: msg.role,
          content: msg.content,
          reasoning: msg.reasoning || null,
          meta: msg.meta || null,
        })
        .select("id")
        .single();
      if (data && data.id) msg.id = data.id;
      await authState.client
        .from("conversations")
        .update({ model, updated_at: new Date().toISOString() })
        .eq("id", convId);
    }

    async function submit(q) {
      q = q.trim();
      if (!q || controller) return;

      if (authState.enabled && !(authState.session && authState.session.user)) {
        ta.value = q;
        openAuthDialog();
        return;
      }

      const userId = authState.session && authState.session.user ? authState.session.user.id : null;

      if (!cur) {
        if (authState.enabled && authState.client && userId) {
          const { data, error } = await authState.client
            .from("conversations")
            .insert({ user_id: userId, title: q.slice(0, 60), model })
            .select("id, title, model")
            .single();
          if (error || !data) {
            announce("Could not create conversation.");
            return;
          }
          cur = { id: data.id, title: data.title, model: data.model, messages: [], loaded: true };
          chats.unshift(cur);
        } else {
          cur = { id: String(Date.now()), title: q.slice(0, 60), model, messages: [], loaded: true };
          chats.unshift(cur);
        }
      }

      const conv = cur;
      conv.model = model;
      const userMsg = { role: "user", content: q };
      conv.messages.push(userMsg);
      renderHistory();
      renderLog();

      if (authState.enabled && userId) {
        await persistRemoteMessage(conv.id, userId, userMsg);
      }

      const reply = { role: "assistant", content: "", reasoning: "" };
      const el = msgEl(reply);
      el.classList.add("typing");
      log.appendChild(el);
      controller = new AbortController();
      send.textContent = "Stop";
      log.setAttribute("aria-busy", "true");
      const started = performance.now();
      const paint = () => {
        if (cur !== conv) return;
        el.innerHTML =
          (reply.reasoning ? `<details class="thinking" open><summary>Thinking...</summary>${esc(reply.reasoning)}</details>` : "") +
          md(reply.content);
        log.scrollTop = log.scrollHeight;
      };
      let saved = false;
      try {
        const history = conv.messages.map((m) => ({ role: m.role, content: m.content })).slice(-20);
        const usage = await streamChat({
          model: conv.model,
          messages: history,
          effort: effortSel.value,
          signal: controller.signal,
          onDelta: (t) => {
            reply.content += t;
            paint();
          },
          onReasoning: (t) => {
            reply.reasoning += t;
            paint();
          },
        });
        const secs = ((performance.now() - started) / 1000).toFixed(1);
        const name = (modelBtns.find((b) => b.dataset.model === conv.model) || {}).textContent || conv.model;
        reply.meta = `${name} · ${secs}s` + (usage && usage.completion_tokens ? ` · ${usage.completion_tokens} tokens` : "");
        if (!reply.content) reply.content = "_(no reply)_";
        conv.messages.push(reply);
        if (authState.enabled && userId) {
          await persistRemoteMessage(conv.id, userId, reply);
        }
        saved = true;
        announce("Reply complete.");
      } catch (err) {
        if (err.name === "AbortError") {
          if (reply.content) {
            reply.meta = "Stopped";
            conv.messages.push(reply);
            if (authState.enabled && userId) {
              await persistRemoteMessage(conv.id, userId, reply);
            }
            saved = true;
          }
          announce("Stopped.");
        } else {
          conv.messages.pop();
          if (cur === conv) {
            el.replaceWith(errorBubble(err));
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
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (controller) {
        stop();
        return;
      }
      const q = ta.value;
      ta.value = "";
      ta.style.height = "";
      submit(q);
    });
    send.addEventListener("click", (e) => {
      if (controller) {
        e.preventDefault();
        stop();
      }
    });
    chat.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && controller) {
        e.preventDefault();
        stop();
      }
    });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    ta.addEventListener("input", () => {
      ta.style.height = "auto";
      ta.style.height = Math.min(ta.scrollHeight, 220) + "px";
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
