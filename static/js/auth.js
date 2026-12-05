/**
 * AuthModule: 帳號登入 / 註冊與雲端同步
 * 登入後，生字本與片語本會自動同步到伺服器，換裝置也不會消失。
 */
function authEscapeHtml(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

const AuthModule = {
  currentUser: null,
  currentProvider: null,
  currentPicture: null,
  isGoogleConfigured: false,
  googleClientId: null,
  googleRedirectUri: null,
  _pushTimer: null,
  _mode: 'login',

  async init() {
    document.getElementById('authForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
    await this.checkGoogleStatus();
    this.handleAuthRedirect();
    await this.refreshSession();
  },

  /** 檢查後端 Google OAuth 憑證設定狀態 */
  async checkGoogleStatus() {
    try {
      const res = await fetch('/api/auth/google/status');
      const data = await res.json();
      if (data && data.success) {
        this.isGoogleConfigured = !!data.configured;
        this.googleClientId = data.clientId || null;
        this.googleRedirectUri = data.redirectUri || null;
        if (this.isGoogleConfigured && this.googleClientId) {
          this.initGoogleIdentityServices();
        }
      }
    } catch (e) {
      console.warn('Google status check failed:', e);
    }
  },

  /** 初始化 Google Identity Services (GIS) */
  initGoogleIdentityServices() {
    if (typeof window.google !== 'undefined' && window.google.accounts?.id && this.googleClientId) {
      try {
        window.google.accounts.id.initialize({
          client_id: this.googleClientId,
          callback: (response) => this.handleGoogleCredentialResponse(response),
          auto_select: false
        });
      } catch (err) {
        console.warn('GIS initialization error:', err);
      }
    }
  },

  /** 點擊 Google 登入入口：已設定直接跳轉 Google 授權，未設定則開啟精靈引導 */
  loginWithGoogle() {
    if (this.isGoogleConfigured) {
      window.location.href = '/api/auth/google/start';
    } else {
      this.openGoogleConfigModal();
    }
  },

  /** 處理從 Google 登入導回時的網址參數（?login=google 或 ?auth_error=...） */
  handleAuthRedirect() {
    let url;
    try {
      url = new URL(window.location.href);
    } catch (e) {
      return;
    }
    const login = url.searchParams.get('login');
    const errorCode = url.searchParams.get('auth_error');
    const openConfig = url.searchParams.get('open_google_config');

    if (!login && !errorCode && !openConfig) return;

    url.searchParams.delete('login');
    url.searchParams.delete('auth_error');
    url.searchParams.delete('open_google_config');
    const clean = url.pathname + (url.search ? url.search : '') + url.hash;
    window.history.replaceState({}, '', clean);

    if (login === 'google') {
      showToast('✅ 已使用 Google 帳號登入，收藏已同步到雲端！', 3600);
      return;
    }

    if (openConfig === '1' || errorCode === 'google_not_configured') {
      this.openGoogleConfigModal();
      return;
    }

    const messages = {
      google_not_configured: '⚠️ Google 登入尚未啟用（請設定 GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET）',
      google_cancelled: '已取消 Google 登入',
      google_state: '登入驗證逾時，請再試一次',
      google_token: 'Google 驗證失敗，請再試一次',
      google_audience: 'Google 驗證失敗（金鑰不符）',
      google_email: '此 Google 帳號的信箱尚未驗證',
      google_no_code: 'Google 未回傳授權碼，請再試一次'
    };
    showToast(messages[errorCode] || 'Google 登入失敗，請再試一次', 4200);
  },

  /* ---------- Google 登入設定與快速體驗彈窗 ---------- */

  openGoogleConfigModal() {
    const modal = document.getElementById('googleConfigModal');
    if (!modal) return;
    const uriEl = document.getElementById('googleRedirectUriCode');
    if (uriEl) {
      uriEl.textContent = this.googleRedirectUri || (window.location.origin + '/api/auth/google/callback');
    }
    const errEl = document.getElementById('googleConfigError');
    if (errEl) errEl.style.display = 'none';
    modal.style.display = 'flex';
  },

  closeGoogleConfigModal() {
    const modal = document.getElementById('googleConfigModal');
    if (modal) modal.style.display = 'none';
  },

  /** 免金鑰一鍵快速體驗 Google 登入 */
  async devGoogleLogin() {
    const btn = event?.currentTarget;
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⏳ 體驗帳號登入中…</span>';
    }
    try {
      const res = await fetch('/api/auth/google/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'student.google@gmail.com',
          name: 'Google 體驗學員'
        })
      });
      const data = await res.json();
      if (!data || !data.success) {
        showToast((data && data.message) || '登入失敗', 3500);
        return;
      }
      this.currentUser = data.username;
      this.currentProvider = 'google';
      await this.applyServerState(data.state || {});
      this.renderUserUI();
      this.refreshLocalViews();
      this.closeGoogleConfigModal();
      this.closeModal();
      showToast('✅ 已成功以 Google 體驗帳號登入，生字雲端同步已開啟！', 4000);
    } catch (err) {
      showToast('連線失敗，請檢查伺服器狀態', 3500);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<span>✨ 一鍵以 Google 帳號登入 (體驗模式)</span>';
      }
    }
  },

  /** 儲存正式 Google Cloud 憑證 */
  async saveGoogleConfig() {
    const clientId = (document.getElementById('googleClientIdInput')?.value || '').trim();
    const clientSecret = (document.getElementById('googleClientSecretInput')?.value || '').trim();
    const errEl = document.getElementById('googleConfigError');
    const saveBtn = document.getElementById('btnSaveGoogleConfig');

    if (!clientId || !clientSecret) {
      if (errEl) {
        errEl.textContent = '請完整輸入 Client ID 與 Client Secret';
        errEl.style.display = 'block';
      }
      return;
    }

    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = '儲存憑證中…';
    }

    try {
      const res = await fetch('/api/auth/google/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, clientSecret })
      });
      const data = await res.json();
      if (!data || !data.success) {
        if (errEl) {
          errEl.textContent = (data && data.message) || '儲存失敗';
          errEl.style.display = 'block';
        }
        return;
      }

      this.isGoogleConfigured = true;
      this.googleClientId = clientId;
      showToast('🎉 Google 登入憑證已成功保存！即刻為您導向 Google 登入…', 3500);
      this.closeGoogleConfigModal();
      setTimeout(() => {
        window.location.href = '/api/auth/google/start';
      }, 800);
    } catch (err) {
      if (errEl) {
        errEl.textContent = '網路連線失敗，請稍後再試';
        errEl.style.display = 'block';
      }
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = '💾 儲存並正式啟用 Google 登入';
      }
    }
  },

  /** 處理 Google Identity Services ID Token 回傳 */
  async handleGoogleCredentialResponse(response) {
    if (!response || !response.credential) return;
    try {
      const res = await fetch('/api/auth/google/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: response.credential })
      });
      const data = await res.json();
      if (!data || !data.success) {
        showToast((data && data.message) || 'Google 驗證失敗', 3500);
        return;
      }
      this.currentUser = data.username;
      this.currentProvider = 'google';
      this.currentPicture = data.picture || null;
      await this.applyServerState(data.state || {});
      this.renderUserUI();
      this.refreshLocalViews();
      this.closeModal();
      showToast(`✅ 歡迎【${data.username}】，已透過 Google 帳號登入！`, 3600);
    } catch (e) {
      showToast('Google 登入驗證過程發生錯誤', 3500);
    }
  },

  /* ---------- 彈窗控制 ---------- */

  openModal(mode = 'login') {
    const modal = document.getElementById('authModal');
    if (!modal) return;
    this.setMode(mode);
    const errorEl = document.getElementById('authError');
    if (errorEl) errorEl.style.display = 'none';
    modal.style.display = 'flex';
    setTimeout(() => document.getElementById('authUsername')?.focus(), 60);
  },

  closeModal() {
    const modal = document.getElementById('authModal');
    if (modal) modal.style.display = 'none';
  },

  setMode(mode) {
    this._mode = mode === 'register' ? 'register' : 'login';
    const isRegister = this._mode === 'register';

    document.getElementById('authTabLogin')?.classList.toggle('active', !isRegister);
    document.getElementById('authTabRegister')?.classList.toggle('active', isRegister);

    const title = document.getElementById('authModalTitle');
    if (title) title.textContent = isRegister ? '✨ 註冊新帳號' : '👤 登入帳號';

    const submitBtn = document.getElementById('authSubmitBtn');
    if (submitBtn) submitBtn.textContent = isRegister ? '註冊並登入' : '登入';

    const passwordEl = document.getElementById('authPassword');
    if (passwordEl) {
      passwordEl.autocomplete = isRegister ? 'new-password' : 'current-password';
    }

    const errorEl = document.getElementById('authError');
    if (errorEl) errorEl.style.display = 'none';
  },

  mobileAccountClick() {
    if (this.currentUser) {
      this.logout();
    } else {
      this.openModal('login');
    }
  },

  /* ---------- 登入 / 註冊 ---------- */

  async submit() {
    const username = (document.getElementById('authUsername')?.value || '').trim();
    const password = document.getElementById('authPassword')?.value || '';
    const submitBtn = document.getElementById('authSubmitBtn');

    if (!username || !password) {
      this.showError('請輸入帳號與密碼');
      return;
    }
    if (this._mode === 'register' && password.length < 4) {
      this.showError('密碼至少需要 4 個字元');
      return;
    }

    const endpoint = this._mode === 'register' ? '/api/auth/register' : '/api/auth/login';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = this._mode === 'register' ? '註冊中…' : '登入中…';
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      let data = null;
      try { data = await res.json(); } catch (_) { data = null; }

      if (!data || !data.success) {
        this.showError((data && data.message) || `操作失敗（HTTP ${res.status}）`);
        return;
      }

      this.currentUser = data.username;
      await this.applyServerState(data.state || {});
      this.renderUserUI();
      this.refreshLocalViews();
      this.closeModal();
      showToast(`👤 已登入【${data.username}】，收藏已同步到雲端！`, 3200);
    } catch (e) {
      this.showError('連線失敗，請檢查網路後再試一次');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = this._mode === 'register' ? '註冊並登入' : '登入';
      }
    }
  },

  async logout() {
    if (!confirm('確定要登出嗎？\n\n登出後這台裝置的收藏仍會保留，但將停止雲端同步。')) return;
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) { /* 忽略網路錯誤 */ }
    this.currentUser = null;
    this.renderUserUI();
    this.refreshLocalViews();
    showToast('👋 已登出帳號');
  },

  showError(message) {
    const errorEl = document.getElementById('authError');
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.style.display = 'block';
  },

  /* ---------- 雲端同步 ---------- */

  async refreshSession() {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let data = null;
      try {
        const res = await fetch('/api/auth/me', { signal: controller.signal });
        data = await res.json();
      } finally {
        clearTimeout(timer);
      }
      if (data && data.loggedIn) {
        this.currentUser = data.username;
        this.currentProvider = data.provider || 'local';
        this.currentPicture = data.picture || null;
        await this.applyServerState(data.state || {});
      }
    } catch (e) {
      // 未登入、逾時或離線時維持訪客模式，不影響其他功能
      this.currentUser = null;
    }
    this.renderUserUI();
  },

  /** 以單字為鍵合併本機與雲端資料，任何一邊的收藏都不會消失 */
  mergeEntries(localList, serverList) {
    const map = new Map();
    const add = (item) => {
      if (!item || !item.word) return;
      const key = String(item.word).trim().toLowerCase();
      if (!key) return;
      const prev = map.get(key) || {};
      const merged = { ...prev, ...item };
      ['phonetic', 'pos', 'definition', 'example', 'exampleTranslation', 'dateAdded', 'kind', 'category'].forEach((field) => {
        if (!merged[field] && prev[field]) merged[field] = prev[field];
      });
      map.set(key, merged);
    };
    (serverList || []).forEach(add);
    (localList || []).forEach(add);
    return Array.from(map.values());
  },

  async applyServerState(state) {
    // AppState 以 const 宣告，不會掛在 window 上，需用全域變數直接判斷
    if (typeof AppState === 'undefined') return;

    const mergedWords = this.mergeEntries(AppState.getStarredWords(), state.wordbook || []);
    localStorage.setItem(AppState.STARRED_KEY, JSON.stringify(mergedWords));

    const mergedPhrases = this.mergeEntries(AppState.getPhrases(), state.phrases || []);
    localStorage.setItem(AppState.PHRASES_KEY, JSON.stringify(mergedPhrases));

    const mastered = Array.from(new Set([
      ...(AppState.getMasteredIds() || []),
      ...((state.mastered || []).map(String))
    ]));
    localStorage.setItem(AppState.MASTERED_KEY, JSON.stringify(mastered));

    if (typeof AppState.getWordbookCategories === 'function' && AppState.WB_CATEGORIES_KEY) {
      const mergedCats = Array.from(new Set([
        ...(AppState.getWordbookCategories() || []),
        ...((state.wbCategories || []).map(c => String(c).trim()).filter(Boolean))
      ]));
      localStorage.setItem(AppState.WB_CATEGORIES_KEY, JSON.stringify(mergedCats));
    }

    const localStats = AppState.getStats();
    const mergedStats = { ...localStats };
    Object.keys(state.stats || {}).forEach((key) => {
      const value = state.stats[key];
      if (typeof value === 'number') {
        mergedStats[key] = Math.max(mergedStats[key] || 0, value);
      } else if (value && !mergedStats[key]) {
        mergedStats[key] = value;
      }
    });
    localStorage.setItem(AppState.STATS_KEY, JSON.stringify(mergedStats));

    // 把合併後的結果推回伺服器，讓兩邊保持一致（merge 模式不會刪掉任何一邊的資料）
    await this.pushState(true);
  },

  /** 收藏變動後延遲推送，避免連續操作產生大量請求 */
  schedulePush() {
    if (!this.currentUser) return;
    clearTimeout(this._pushTimer);
    this._pushTimer = setTimeout(() => this.pushState(), 800);
  },

  async pushState(mergeMode = false) {
    if (!this.currentUser || typeof AppState === 'undefined') return;
    try {
      await fetch('/api/user/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wordbook: AppState.getStarredWords(),
          phrases: AppState.getPhrases(),
          mastered: AppState.getMasteredIds(),
          wbCategories: typeof AppState.getWordbookCategories === 'function' ? AppState.getWordbookCategories() : [],
          stats: AppState.getStats(),
          merge: !!mergeMode
        })
      });
    } catch (e) {
      console.warn('Cloud sync failed:', e);
    }
  },

  /* ---------- 介面更新 ---------- */

  refreshLocalViews() {
    if (typeof AppState !== 'undefined') AppState.updateStarredBadge();
    if (typeof renderWordbook === 'function') {
      renderWordbook(document.getElementById('wbSearchInput')?.value || '');
    }
    if (window.VocabModule) VocabModule.applyFilter(VocabModule.currentFilter);
  },

  renderUserUI() {
    const container = document.getElementById('sidebarAccount');
    if (container) {
      if (this.currentUser) {
        const isGoogle = this.currentProvider === 'google';
        const avatarHtml = this.currentPicture
          ? `<img src="${authEscapeHtml(this.currentPicture)}" class="avatar-img" alt="avatar" />`
          : (isGoogle
              ? `<span class="google-avatar-icon">
                  <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
                 </span>`
              : '👤');
        container.innerHTML = `
          <div class="account-card logged-in ${isGoogle ? 'google-account' : ''}">
            <span class="account-avatar">${avatarHtml}</span>
            <span class="account-info">
              <strong>${authEscapeHtml(this.currentUser)}</strong>
              <small>${isGoogle ? '🔵 Google 雲端同步中' : '☁️ 收藏已雲端同步'}</small>
            </span>
            <button type="button" class="account-action-btn" onclick="AuthModule.logout()">登出</button>
          </div>`;
      } else {
        container.innerHTML = `
          <button type="button" class="btn-google-sidebar" onclick="AuthModule.loginWithGoogle()" title="使用 Google 帳號快速登入">
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
            <span>Google 快速登入</span>
          </button>
          <button type="button" class="account-card logged-out" onclick="AuthModule.openModal('login')" style="margin-top: 6px;">
            <span class="account-avatar">👤</span>
            <span class="account-info">
              <strong>帳號密碼登入</strong>
              <small>自訂帳號 / 註冊</small>
            </span>
            <span class="account-chevron">›</span>
          </button>`;
      }
    }

    const mobileBtn = document.getElementById('mobileAccountBtn');
    if (mobileBtn) mobileBtn.textContent = this.currentUser ? (this.currentProvider === 'google' ? 'G' : '👤') : '登入';

    const syncHint = document.getElementById('wbSyncHint');
    if (syncHint) syncHint.style.display = this.currentUser ? 'none' : 'flex';
  }
};

window.AuthModule = AuthModule;
