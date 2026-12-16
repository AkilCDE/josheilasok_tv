/* ============================================================
   Josulasok TV — Frontend Client (Pure Vanilla JavaScript)
   Zero database URLs, zero API keys, zero storage secrets in browser.
   All operations go through same-origin /api/* with HttpOnly cookies.
   ============================================================ */

(() => {
  'use strict';

  const MAX_VIDEO_SIZE_MB = 100;

  // ==================== SECURE API CLIENT ====================
  async function apiRequest(path, { method = 'GET', body } = {}) {
    const headers = { 'X-Requested-With': 'JosulasokTV' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body !== undefined ? JSON.stringify(body) : undefined
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // ==================== STATE ====================
  const state = {
    user: null,
    profile: null,
    allVideos: [],
    shorts: [],
    recommended: [],
    likedVideoIds: new Set(),
    subscribedChannels: new Set(),
    activeCategory: 'All',
    searchQuery: '',
    currentWatchVideo: null,
    shortsModalIndex: 0,
    channelTab: 'uploads',
    authMode: 'signin',
    pendingAction: null,
    selectedVideoFile: null,
    selectedVideoDuration: 0,
    selectedThumbFile: null,
    isUploading: false
  };

  // ==================== DOM REFERENCES ====================
  const $ = (id) => document.getElementById(id);

  const dom = {
    brandHomeBtn: $('brandHomeBtn'),
    desktopSearchForm: $('desktopSearchForm'),
    searchInput: $('searchInput'),
    clearSearchBtn: $('clearSearchBtn'),
    mobileSearchToggle: $('mobileSearchToggle'),
    mobileSearchBar: $('mobileSearchBar'),
    mobileSearchForm: $('mobileSearchForm'),
    mobileSearchInput: $('mobileSearchInput'),
    closeMobileSearchBtn: $('closeMobileSearchBtn'),

    notifBtn: $('notifBtn'),
    notifDot: $('notifDot'),
    notifPopover: $('notifPopover'),
    notifList: $('notifList'),

    userAvatarBtn: $('userAvatarBtn'),
    userAvatarInitial: $('userAvatarInitial'),
    userPopover: $('userPopover'),
    userPopoverAvatar: $('userPopoverAvatar'),
    userPopoverName: $('userPopoverName'),
    userPopoverEmail: $('userPopoverEmail'),
    userPopoverMenu: $('userPopoverMenu'),
    openUploadBtn: $('openUploadBtn'),

    filterBanner: $('filterBanner'),
    filterBannerLabel: $('filterBannerLabel'),
    resetFilterBtn: $('resetFilterBtn'),

    homeView: $('homeView'),
    shortsSection: $('shortsSection'),
    shortsHeadingBtn: $('shortsHeadingBtn'),
    seeAllShortsBtn: $('seeAllShortsBtn'),
    shortsGrid: $('shortsGrid'),
    categoryChips: $('categoryChips'),
    videosGrid: $('videosGrid'),

    watchView: $('watchView'),
    watchBackBtn: $('watchBackBtn'),
    watchLayout: $('watchLayout'),
    mainVideoPlayer: $('mainVideoPlayer'),
    playbackRateSelect: $('playbackRateSelect'),
    theaterModeBtn: $('theaterModeBtn'),
    pipModeBtn: $('pipModeBtn'),
    watchTitle: $('watchTitle'),
    watchChannelAvatar: $('watchChannelAvatar'),
    watchChannelName: $('watchChannelName'),
    watchChannelMeta: $('watchChannelMeta'),
    subscribeBtn: $('subscribeBtn'),
    likeVideoBtn: $('likeVideoBtn'),
    likeVideoCount: $('likeVideoCount'),
    shareVideoBtn: $('shareVideoBtn'),
    deleteVideoBtn: $('deleteVideoBtn'),
    watchViewsCount: $('watchViewsCount'),
    watchUploadDate: $('watchUploadDate'),
    watchCategory: $('watchCategory'),
    watchDescription: $('watchDescription'),
    commentsCount: $('commentsCount'),
    commentForm: $('commentForm'),
    commentComposerAvatar: $('commentComposerAvatar'),
    commentInput: $('commentInput'),
    postCommentBtn: $('postCommentBtn'),
    commentsList: $('commentsList'),
    upNextList: $('upNextList'),

    channelView: $('channelView'),
    channelBackBtn: $('channelBackBtn'),
    channelHeroAvatar: $('channelHeroAvatar'),
    channelHeroName: $('channelHeroName'),
    channelHeroMeta: $('channelHeroMeta'),
    channelHeroBio: $('channelHeroBio'),
    editProfileBtn: $('editProfileBtn'),
    channelUploadBtn: $('channelUploadBtn'),
    channelVideosGrid: $('channelVideosGrid'),

    shortsModal: $('shortsModal'),
    closeShortsModal: $('closeShortsModal'),
    shortsVideoPlayer: $('shortsVideoPlayer'),
    shortsPlayerTitle: $('shortsPlayerTitle'),
    shortsPlayerMeta: $('shortsPlayerMeta'),
    shortsLikeBtn: $('shortsLikeBtn'),
    shortsLikeCount: $('shortsLikeCount'),
    shortsOpenFullBtn: $('shortsOpenFullBtn'),
    shortsShareBtn: $('shortsShareBtn'),
    shortsPrevBtn: $('shortsPrevBtn'),
    shortsNextBtn: $('shortsNextBtn'),
    shortsCounter: $('shortsCounter'),

    uploadModal: $('uploadModal'),
    closeUploadModal: $('closeUploadModal'),
    cancelUploadBtn: $('cancelUploadBtn'),
    uploadForm: $('uploadForm'),
    videoDropzone: $('videoDropzone'),
    videoFileInput: $('videoFileInput'),
    selectVideoBtn: $('selectVideoBtn'),
    dropzonePlaceholder: $('dropzonePlaceholder'),
    dropzonePreview: $('dropzonePreview'),
    uploadPreviewVideo: $('uploadPreviewVideo'),
    selectedFileName: $('selectedFileName'),
    selectedFileStats: $('selectedFileStats'),
    changeVideoBtn: $('changeVideoBtn'),
    videoTitleInput: $('videoTitleInput'),
    videoCategorySelect: $('videoCategorySelect'),
    videoDescInput: $('videoDescInput'),
    thumbnailFileInput: $('thumbnailFileInput'),
    thumbPreviewImg: $('thumbPreviewImg'),
    uploadProgressBox: $('uploadProgressBox'),
    uploadStatusLabel: $('uploadStatusLabel'),
    uploadPercentLabel: $('uploadPercentLabel'),
    uploadProgressFill: $('uploadProgressFill'),
    submitUploadBtn: $('submitUploadBtn'),

    authModal: $('authModal'),
    closeAuthModal: $('closeAuthModal'),
    authForm: $('authForm'),
    authNameGroup: $('authNameGroup'),
    authDisplayName: $('authDisplayName'),
    authEmail: $('authEmail'),
    authPassword: $('authPassword'),
    authFeedback: $('authFeedback'),
    authSubmitBtn: $('authSubmitBtn'),

    profileModal: $('profileModal'),
    closeProfileModal: $('closeProfileModal'),
    cancelProfileBtn: $('cancelProfileBtn'),
    profileForm: $('profileForm'),
    profileDisplayName: $('profileDisplayName'),
    profileBio: $('profileBio'),
    saveProfileBtn: $('saveProfileBtn'),

    toastContainer: $('toastContainer')
  };

  // ==================== UTILITIES ====================
  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatViews(num = 0) {
    const n = Number(num) || 0;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K views`;
    return `${n} ${n === 1 ? 'view' : 'views'}`;
  }

  function formatCompactCount(num = 0) {
    const n = Number(num) || 0;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return String(n);
  }

  function formatDuration(seconds = 0, isShort = false) {
    const sec = Math.max(0, Math.round(Number(seconds) || 0));
    if (isShort && sec < 60) return `${sec || 15}s`;
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const rem = sec % 60;
    const pad = (v) => String(v).padStart(2, '0');
    if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(rem)}`;
    return `${pad(mins)}:${pad(rem)}`;
  }

  function timeAgo(dateInput) {
    if (!dateInput) return 'Just now';
    const diffSec = Math.max(1, Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000));
    if (diffSec < 60) return 'Just now';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} ago`;
    const days = Math.floor(hrs / 24);
    if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} ${months === 1 ? 'month' : 'months'} ago`;
    const years = Math.floor(days / 365);
    return `${years} ${years === 1 ? 'year' : 'years'} ago`;
  }

  function getInitial(name = 'J') {
    const cleaned = String(name || 'J').trim();
    return (cleaned[0] || 'J').toUpperCase();
  }

  function showToast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type === 'error' ? 'error' : ''}`;
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = '0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  // ==================== AUTH & PROFILE ====================
  async function loadSession() {
    try {
      const data = await apiRequest('/api/auth/me');
      state.user = data.user || null;
      state.profile = data.profile || null;
      state.likedVideoIds = new Set(data.likedVideoIds || []);
      state.subscribedChannels = new Set(data.subscribedChannels || []);
    } catch (_e) {
      state.user = null;
      state.profile = null;
      state.likedVideoIds.clear();
      state.subscribedChannels.clear();
    }

    renderUserUI();
    if (state.currentWatchVideo) updateWatchActionStates();
  }

  function renderUserUI() {
    const displayName =
      state.profile?.display_name || state.user?.email?.split('@')[0] || 'Guest Viewer';
    const initial = state.user ? getInitial(displayName) : 'J';

    dom.userAvatarInitial.textContent = initial;
    dom.userAvatarBtn.classList.toggle('is-signed-in', Boolean(state.user));
    dom.userPopoverAvatar.textContent = initial;
    dom.commentComposerAvatar.textContent = initial;

    if (state.user) {
      dom.userPopoverName.textContent = displayName;
      dom.userPopoverEmail.textContent = state.user.email || '';
      dom.userPopoverMenu.innerHTML = `
        <button type="button" class="popover-menu-item" data-menu-action="channel">My Channel &amp; Studio</button>
        <button type="button" class="popover-menu-item" data-menu-action="upload">Upload Video</button>
        <button type="button" class="popover-menu-item" data-menu-action="edit-profile">Edit Profile</button>
        <button type="button" class="popover-menu-item danger" data-menu-action="signout">Sign Out</button>
      `;
    } else {
      dom.userPopoverName.textContent = 'Guest Viewer';
      dom.userPopoverEmail.textContent = 'Sign in to upload, like & comment';
      dom.userPopoverMenu.innerHTML = `
        <button type="button" class="popover-menu-item" data-menu-action="signin">Sign In</button>
        <button type="button" class="popover-menu-item" data-menu-action="signup">Create Account</button>
      `;
    }
  }

  function openAuthModal(mode = 'signin', message = '') {
    state.authMode = mode;
    dom.authModal.classList.remove('hidden');
    dom.authFeedback.classList.add('hidden');
    dom.authFeedback.textContent = '';

    document.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.authMode === mode);
    });

    const isSignUp = mode === 'signup';
    dom.authNameGroup.classList.toggle('hidden', !isSignUp);
    dom.authDisplayName.required = isSignUp;
    dom.authSubmitBtn.textContent = isSignUp ? 'Create Account' : 'Sign In';

    if (message) {
      dom.authFeedback.className = 'auth-feedback success';
      dom.authFeedback.textContent = message;
      dom.authFeedback.classList.remove('hidden');
    }

    setTimeout(() => {
      (isSignUp ? dom.authDisplayName : dom.authEmail).focus();
    }, 50);
  }

  function closeAuthModal() {
    dom.authModal.classList.add('hidden');
    dom.authForm.reset();
    state.pendingAction = null;
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    const email = dom.authEmail.value.trim();
    const password = dom.authPassword.value;
    const display_name = dom.authDisplayName.value.trim();

    dom.authSubmitBtn.disabled = true;
    dom.authFeedback.classList.add('hidden');

    try {
      if (state.authMode === 'signup') {
        const res = await apiRequest('/api/auth/signup', {
          method: 'POST',
          body: { email, password, display_name }
        });

        if (res.signedIn) {
          await loadSession();
          await fetchVideos();
          showToast('Account created! Welcome to Josulasok TV.');
          const next = state.pendingAction;
          closeAuthModal();
          if (next === 'upload') openUploadModal();
        } else {
          dom.authFeedback.className = 'auth-feedback success';
          dom.authFeedback.textContent =
            res.message || 'Account created! Please check your email to confirm, then sign in.';
          dom.authFeedback.classList.remove('hidden');
        }
      } else {
        await apiRequest('/api/auth/signin', {
          method: 'POST',
          body: { email, password }
        });

        await loadSession();
        await fetchVideos();
        showToast('Signed in successfully!');
        const next = state.pendingAction;
        closeAuthModal();
        if (next === 'upload') openUploadModal();
      }
    } catch (err) {
      dom.authFeedback.className = 'auth-feedback error';
      dom.authFeedback.textContent = err.message || 'Authentication failed. Please try again.';
      dom.authFeedback.classList.remove('hidden');
    } finally {
      dom.authSubmitBtn.disabled = false;
    }
  }

  // ==================== FETCH & RENDER VIDEOS ====================
  function renderLoadingSkeletons() {
    dom.shortsGrid.innerHTML = Array.from({ length: 5 })
      .map(
        () => `
        <div class="skeleton-card">
          <div class="skeleton-thumb skeleton-short"></div>
          <div class="skeleton-line"></div>
        </div>`
      )
      .join('');

    dom.videosGrid.innerHTML = Array.from({ length: 8 })
      .map(
        () => `
        <div class="skeleton-card">
          <div class="skeleton-thumb"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line short"></div>
        </div>`
      )
      .join('');
  }

  async function fetchVideos() {
    renderLoadingSkeletons();
    try {
      const data = await apiRequest('/api/videos');
      state.allVideos = data.videos || [];
      state.shorts = state.allVideos.filter((v) => v.is_short);
      state.recommended = state.allVideos.filter((v) => !v.is_short);
      renderHomeFeed();
      renderNotifications();
    } catch (err) {
      console.error('Error loading videos:', err);
      const isWrongOrigin =
        window.location.protocol === 'file:' ||
        (err.message && err.message.includes('404'));
      const hint = isWrongOrigin
        ? 'Run "node server.js" (or double-click start.bat) and open http://localhost:5179 — do not open index.html directly or via Live Server.'
        : err.message;
      showToast('Could not load videos from server.', 'error');
      dom.videosGrid.innerHTML = `
        <div class="empty-state">
          <h3>Unable to load feed</h3>
          <p>${escapeHtml(hint)}</p>
        </div>`;
      dom.shortsGrid.innerHTML = '';
    }
  }

  function getFilteredLists() {
    const q = state.searchQuery.trim().toLowerCase();
    const cat = state.activeCategory;

    const match = (v) => {
      const catOk = cat === 'All' || (v.category || '').toLowerCase() === cat.toLowerCase();
      if (!catOk) return false;
      if (!q) return true;
      return (
        (v.title || '').toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        (v.channel_name || '').toLowerCase().includes(q) ||
        (v.category || '').toLowerCase().includes(q)
      );
    };

    return {
      shorts: state.shorts.filter(match),
      recommended: state.recommended.filter(match)
    };
  }

  function renderHomeFeed() {
    const { shorts, recommended } = getFilteredLists();
    const hasFilter = Boolean(state.searchQuery.trim()) || state.activeCategory !== 'All';

    if (hasFilter) {
      const parts = [];
      if (state.searchQuery.trim()) parts.push(`search "${state.searchQuery.trim()}"`);
      if (state.activeCategory !== 'All') parts.push(`category "${state.activeCategory}"`);
      dom.filterBannerLabel.textContent = `Showing ${shorts.length + recommended.length} results for ${parts.join(' in ')}`;
      dom.filterBanner.classList.remove('hidden');
    } else {
      dom.filterBanner.classList.add('hidden');
    }

    if (shorts.length === 0) {
      dom.shortsSection.classList.toggle('hidden', hasFilter);
      dom.shortsGrid.innerHTML = `
        <div class="empty-state">
          <h3>No Shorts yet</h3>
          <p>Click Upload and toggle "Short" to post the first vertical clip!</p>
        </div>`;
    } else {
      dom.shortsSection.classList.remove('hidden');
      dom.shortsGrid.innerHTML = shorts
        .map(
          (v, idx) => `
          <article class="short-card" data-short-id="${escapeHtml(v.id)}" data-short-index="${idx}" tabindex="0" role="button" aria-label="Play Short: ${escapeHtml(v.title)}">
            <div class="short-thumb-wrap">
              <img class="short-thumb" src="${escapeHtml(v.thumbnail_url)}" alt="${escapeHtml(v.title)}" loading="lazy" />
              <span class="short-duration-desktop">${escapeHtml(formatDuration(v.duration_seconds, true))}</span>
              <span class="short-badge-mobile">SHORTS</span>
            </div>
            <h3 class="short-title">${escapeHtml(v.title)}</h3>
            <div class="short-views-mobile">${escapeHtml(formatViews(v.views_count))}</div>
          </article>`
        )
        .join('');
    }

    if (recommended.length === 0) {
      dom.videosGrid.innerHTML = `
        <div class="empty-state">
          <h3>No matching videos found</h3>
          <p>Try a different search keyword or upload a new video to Josulasok TV.</p>
        </div>`;
    } else {
      dom.videosGrid.innerHTML = recommended.map((v) => buildVideoCardHTML(v)).join('');
    }
  }

  function buildVideoCardHTML(v) {
    return `
      <article class="video-card" data-video-id="${escapeHtml(v.id)}" tabindex="0" role="button" aria-label="Watch: ${escapeHtml(v.title)}">
        <div class="video-thumb-wrap">
          <img class="video-thumb" src="${escapeHtml(v.thumbnail_url)}" alt="${escapeHtml(v.title)}" loading="lazy" />
          <div class="video-play-hover" aria-hidden="true"><span>&#9654;</span></div>
          <span class="video-duration">${escapeHtml(formatDuration(v.duration_seconds, v.is_short))}</span>
        </div>
        <div class="video-info">
          <h3 class="video-title">${escapeHtml(v.title)}</h3>
          <p class="video-meta">${escapeHtml(v.channel_name || 'Josulasok TV')} &bull; ${escapeHtml(formatViews(v.views_count))} &bull; ${escapeHtml(timeAgo(v.created_at))}</p>
        </div>
      </article>
    `;
  }

  function renderNotifications() {
    const recent = state.allVideos.slice(0, 6);
    if (!recent.length) {
      dom.notifList.innerHTML =
        '<div style="padding:16px;color:var(--text-muted);font-size:0.85rem;">No recent uploads yet.</div>';
      return;
    }
    dom.notifList.innerHTML = recent
      .map(
        (v) => `
        <div class="notif-item" data-notif-video-id="${escapeHtml(v.id)}">
          <img class="notif-thumb" src="${escapeHtml(v.thumbnail_url)}" alt="" />
          <div class="notif-text">
            <div class="notif-title">${escapeHtml(v.title)}</div>
            <div class="notif-meta">${escapeHtml(v.channel_name)} &bull; ${escapeHtml(timeAgo(v.created_at))}</div>
          </div>
        </div>`
      )
      .join('');
  }

  // ==================== NAVIGATION & VIEWS ====================
  function showView(viewName) {
    dom.homeView.classList.toggle('hidden', viewName !== 'home');
    dom.watchView.classList.toggle('hidden', viewName !== 'watch');
    dom.channelView.classList.toggle('hidden', viewName !== 'channel');

    if (viewName !== 'watch') {
      dom.mainVideoPlayer.pause();
      state.currentWatchVideo = null;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function goHome() {
    if (window.location.hash && window.location.hash !== '#home') {
      history.pushState(null, '', '#home');
    }
    showView('home');
    renderHomeFeed();
  }

  // ==================== WATCH VIDEO VIEW ====================
  async function openWatchVideo(videoId, updateHash = true) {
    let video = state.allVideos.find((v) => v.id === videoId);
    if (!video) {
      try {
        const res = await apiRequest(`/api/videos/${encodeURIComponent(videoId)}`);
        video = res.video;
      } catch (_e) {
        video = null;
      }
    }

    if (!video) {
      showToast('Video not found.', 'error');
      goHome();
      return;
    }

    state.currentWatchVideo = video;
    if (updateHash) history.pushState(null, '', `#watch/${video.id}`);

    showView('watch');

    dom.mainVideoPlayer.pause();
    dom.mainVideoPlayer.poster = video.thumbnail_url || '';
    dom.mainVideoPlayer.src = video.video_url;
    dom.mainVideoPlayer.playbackRate = Number(dom.playbackRateSelect.value) || 1;
    dom.mainVideoPlayer.load();
    dom.mainVideoPlayer.play().catch(() => {});

    dom.watchTitle.textContent = video.title;
    dom.watchChannelName.textContent = video.channel_name || 'Josulasok TV';
    dom.watchChannelAvatar.textContent = getInitial(video.channel_name || 'J');
    dom.watchChannelMeta.textContent = video.is_short
      ? 'Josulasok Shorts Creator'
      : 'Verified Creator Channel';
    dom.watchViewsCount.textContent = formatViews(video.views_count);
    dom.watchUploadDate.textContent = timeAgo(video.created_at);
    dom.watchCategory.textContent = video.category || 'General';
    dom.watchDescription.textContent =
      video.description || 'No description provided for this video.';

    updateWatchActionStates();
    renderUpNext(video.id);
    loadComments(video.id);

    try {
      const viewRes = await apiRequest(`/api/videos/${encodeURIComponent(video.id)}/view`, {
        method: 'POST'
      });
      if (typeof viewRes.views_count === 'number') {
        video.views_count = viewRes.views_count;
        dom.watchViewsCount.textContent = formatViews(viewRes.views_count);
      }
    } catch (_e) {}
  }

  function updateWatchActionStates() {
    const v = state.currentWatchVideo;
    if (!v) return;

    const isLiked = state.likedVideoIds.has(v.id);
    dom.likeVideoBtn.classList.toggle('liked', isLiked);
    dom.likeVideoCount.textContent = formatCompactCount(v.likes_count || 0);

    const isSubbed = state.subscribedChannels.has(v.channel_name);
    dom.subscribeBtn.classList.toggle('subscribed', isSubbed);
    dom.subscribeBtn.textContent = isSubbed ? 'Subscribed' : 'Subscribe';

    dom.deleteVideoBtn.classList.toggle('hidden', !v.is_owner);
  }

  function renderUpNext(currentId) {
    const others = state.allVideos.filter((v) => v.id !== currentId).slice(0, 10);
    dom.upNextList.innerHTML = others
      .map(
        (v) => `
        <div class="up-next-card" data-video-id="${escapeHtml(v.id)}">
          <div class="up-next-thumb-wrap">
            <img src="${escapeHtml(v.thumbnail_url)}" alt="${escapeHtml(v.title)}" loading="lazy" />
            <span class="video-duration">${escapeHtml(formatDuration(v.duration_seconds, v.is_short))}</span>
          </div>
          <div class="up-next-info">
            <div class="up-next-title">${escapeHtml(v.title)}</div>
            <div class="up-next-meta">${escapeHtml(v.channel_name || 'Josulasok TV')}</div>
            <div class="up-next-meta">${escapeHtml(formatViews(v.views_count))} &bull; ${escapeHtml(timeAgo(v.created_at))}</div>
          </div>
        </div>`
      )
      .join('');
  }

  async function toggleLikeVideo(video) {
    if (!video) return;
    if (!state.user) {
      openAuthModal('signin', 'Sign in to like videos on Josulasok TV.');
      return;
    }

    try {
      const res = await apiRequest(`/api/videos/${encodeURIComponent(video.id)}/like`, {
        method: 'POST'
      });
      if (res.liked) state.likedVideoIds.add(video.id);
      else state.likedVideoIds.delete(video.id);
      video.likes_count = res.likes_count;
      updateWatchActionStates();
      updateShortsModalLikeUI();
    } catch (err) {
      showToast(err.message || 'Could not update like.', 'error');
    }
  }

  async function toggleSubscribe(channelName) {
    if (!channelName) return;
    if (!state.user) {
      openAuthModal('signin', 'Sign in to subscribe to channels.');
      return;
    }

    try {
      const res = await apiRequest('/api/subscriptions', {
        method: 'POST',
        body: { channel_name: channelName }
      });
      if (res.subscribed) {
        state.subscribedChannels.add(channelName);
        showToast(`Subscribed to ${channelName}!`);
      } else {
        state.subscribedChannels.delete(channelName);
        showToast(`Unsubscribed from ${channelName}`);
      }
      updateWatchActionStates();
    } catch (err) {
      showToast(err.message || 'Could not update subscription.', 'error');
    }
  }

  async function deleteCurrentVideo() {
    const v = state.currentWatchVideo;
    if (!v || !v.is_owner) return;
    if (!window.confirm(`Delete "${v.title}" permanently from Josulasok TV?`)) return;

    try {
      await apiRequest(`/api/videos/${encodeURIComponent(v.id)}`, { method: 'DELETE' });
      showToast('Video deleted.');
      await fetchVideos();
      goHome();
    } catch (err) {
      showToast('Failed to delete video: ' + err.message, 'error');
    }
  }

  // ==================== COMMENTS ====================
  async function loadComments(videoId) {
    dom.commentsList.innerHTML =
      '<div style="color:var(--text-muted);font-size:0.88rem;">Loading comments...</div>';
    try {
      const data = await apiRequest(`/api/videos/${encodeURIComponent(videoId)}/comments`);
      const comments = data.comments || [];
      dom.commentsCount.textContent = String(comments.length);

      if (!comments.length) {
        dom.commentsList.innerHTML =
          '<div style="color:var(--text-muted);font-size:0.88rem;">No comments yet. Be the first to share your thoughts!</div>';
        return;
      }

      dom.commentsList.innerHTML = comments
        .map(
          (c) => `
          <div class="comment-item" data-comment-id="${escapeHtml(c.id)}">
            <div class="comment-avatar">${escapeHtml(getInitial(c.author_name))}</div>
            <div class="comment-body">
              <div class="comment-header">
                <span class="comment-author">${escapeHtml(c.author_name)}</span>
                <span class="comment-time">${escapeHtml(timeAgo(c.created_at))}</span>
                ${
                  c.is_owner
                    ? `<button type="button" class="comment-delete-btn" data-delete-comment="${escapeHtml(c.id)}">Delete</button>`
                    : ''
                }
              </div>
              <p class="comment-text">${escapeHtml(c.content)}</p>
            </div>
          </div>`
        )
        .join('');
    } catch (_err) {
      dom.commentsList.innerHTML =
        '<div style="color:#fca5a5;font-size:0.88rem;">Failed to load comments.</div>';
    }
  }

  async function handleCommentSubmit(e) {
    e.preventDefault();
    if (!state.currentWatchVideo) return;
    if (!state.user) {
      openAuthModal('signin', 'Sign in to leave a comment.');
      return;
    }

    const content = dom.commentInput.value.trim();
    if (!content) return;

    dom.postCommentBtn.disabled = true;
    try {
      await apiRequest(`/api/videos/${encodeURIComponent(state.currentWatchVideo.id)}/comments`, {
        method: 'POST',
        body: { content }
      });
      dom.commentInput.value = '';
      await loadComments(state.currentWatchVideo.id);
      showToast('Comment posted!');
    } catch (err) {
      showToast(err.message || 'Failed to post comment.', 'error');
    } finally {
      dom.postCommentBtn.disabled = false;
    }
  }

  async function deleteComment(commentId) {
    if (!state.user || !state.currentWatchVideo) return;
    try {
      await apiRequest(`/api/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' });
      await loadComments(state.currentWatchVideo.id);
      showToast('Comment removed.');
    } catch (err) {
      showToast(err.message || 'Could not remove comment.', 'error');
    }
  }

  // ==================== SHORTS REEL PLAYER MODAL ====================
  function openShortsPlayer(startIndex = 0) {
    const list = getFilteredLists().shorts.length ? getFilteredLists().shorts : state.shorts;
    if (!list.length) {
      showToast('No Shorts available yet. Upload one!', 'error');
      return;
    }
    state.shortsModalIndex = Math.max(0, Math.min(startIndex, list.length - 1));
    dom.shortsModal.classList.remove('hidden');
    loadActiveShort(list);
  }

  async function loadActiveShort(listOverride) {
    const list =
      listOverride || (getFilteredLists().shorts.length ? getFilteredLists().shorts : state.shorts);
    const short = list[state.shortsModalIndex];
    if (!short) return;

    dom.shortsVideoPlayer.pause();
    dom.shortsVideoPlayer.poster = short.thumbnail_url || '';
    dom.shortsVideoPlayer.src = short.video_url;
    dom.shortsVideoPlayer.load();
    dom.shortsVideoPlayer.play().catch(() => {});

    dom.shortsPlayerTitle.textContent = short.title;
    dom.shortsPlayerMeta.textContent = `${short.channel_name || 'Josulasok TV'} • ${formatViews(short.views_count)}`;
    dom.shortsCounter.textContent = `${state.shortsModalIndex + 1} / ${list.length}`;
    updateShortsModalLikeUI(short);

    try {
      const viewRes = await apiRequest(`/api/videos/${encodeURIComponent(short.id)}/view`, {
        method: 'POST'
      });
      if (typeof viewRes.views_count === 'number') {
        short.views_count = viewRes.views_count;
        dom.shortsPlayerMeta.textContent = `${short.channel_name || 'Josulasok TV'} • ${formatViews(viewRes.views_count)}`;
      }
    } catch (_e) {}
  }

  function updateShortsModalLikeUI(shortOverride) {
    const list = getFilteredLists().shorts.length ? getFilteredLists().shorts : state.shorts;
    const short = shortOverride || list[state.shortsModalIndex];
    if (!short) return;
    dom.shortsLikeBtn.classList.toggle('liked', state.likedVideoIds.has(short.id));
    dom.shortsLikeCount.textContent = formatCompactCount(short.likes_count || 0);
  }

  function closeShortsPlayer() {
    dom.shortsVideoPlayer.pause();
    dom.shortsVideoPlayer.removeAttribute('src');
    dom.shortsModal.classList.add('hidden');
  }

  function stepShorts(delta) {
    const list = getFilteredLists().shorts.length ? getFilteredLists().shorts : state.shorts;
    if (!list.length) return;
    state.shortsModalIndex = (state.shortsModalIndex + delta + list.length) % list.length;
    loadActiveShort(list);
  }

  // ==================== CHANNEL / STUDIO VIEW ====================
  function openChannelView() {
    if (!state.user) {
      openAuthModal('signin', 'Sign in to view your channel & uploaded videos.');
      return;
    }
    history.pushState(null, '', '#channel');
    showView('channel');
    renderChannelView();
  }

  function renderChannelView() {
    if (!state.user) return;
    const name = state.profile?.display_name || state.user.email?.split('@')[0] || 'My Channel';
    const handle = state.profile?.username || 'creator';
    const bio = state.profile?.bio || 'Welcome to my Josulasok TV channel!';
    const myVideos = state.allVideos.filter((v) => v.is_owner);
    const totalViews = myVideos.reduce((acc, v) => acc + (v.views_count || 0), 0);

    dom.channelHeroAvatar.textContent = getInitial(name);
    dom.channelHeroName.textContent = name;
    dom.channelHeroMeta.textContent = `@${handle} • ${myVideos.length} ${myVideos.length === 1 ? 'video' : 'videos'} • ${formatViews(totalViews)}`;
    dom.channelHeroBio.textContent = bio;

    let displayList = [];
    if (state.channelTab === 'uploads') {
      displayList = myVideos.filter((v) => !v.is_short);
    } else if (state.channelTab === 'shorts') {
      displayList = myVideos.filter((v) => v.is_short);
    } else {
      displayList = state.allVideos.filter((v) => state.likedVideoIds.has(v.id));
    }

    if (!displayList.length) {
      dom.channelVideosGrid.innerHTML = `
        <div class="empty-state">
          <h3>Nothing here yet</h3>
          <p>${
            state.channelTab === 'liked'
              ? 'Videos you like will show up here.'
              : 'Upload your first video to start building your channel!'
          }</p>
        </div>`;
      return;
    }

    dom.channelVideosGrid.innerHTML = displayList.map((v) => buildVideoCardHTML(v)).join('');
  }

  function openProfileModal() {
    if (!state.user) return;
    dom.profileDisplayName.value = state.profile?.display_name || '';
    dom.profileBio.value = state.profile?.bio || '';
    dom.profileModal.classList.remove('hidden');
  }

  async function handleProfileSave(e) {
    e.preventDefault();
    if (!state.user) return;
    const display_name = dom.profileDisplayName.value.trim();
    const bio = dom.profileBio.value.trim();
    if (!display_name) return;

    dom.saveProfileBtn.disabled = true;
    try {
      const res = await apiRequest('/api/profile', {
        method: 'PATCH',
        body: { display_name, bio }
      });
      state.profile = res.profile;
      renderUserUI();
      await fetchVideos();
      if (!dom.channelView.classList.contains('hidden')) renderChannelView();
      dom.profileModal.classList.add('hidden');
      showToast('Channel profile updated!');
    } catch (err) {
      showToast(err.message || 'Could not save profile.', 'error');
    } finally {
      dom.saveProfileBtn.disabled = false;
    }
  }

  // ==================== SECURE PROXIED VIDEO UPLOAD ====================
  function openUploadModal() {
    if (!state.user) {
      state.pendingAction = 'upload';
      openAuthModal('signin', 'Sign in or create a free account to upload videos.');
      return;
    }
    resetUploadForm();
    dom.uploadModal.classList.remove('hidden');
  }

  function closeUploadModal() {
    if (state.isUploading) return;
    dom.uploadModal.classList.add('hidden');
    resetUploadForm();
  }

  function resetUploadForm() {
    state.selectedVideoFile = null;
    state.selectedVideoDuration = 0;
    state.selectedThumbFile = null;
    dom.uploadForm.reset();
    dom.dropzonePlaceholder.classList.remove('hidden');
    dom.dropzonePreview.classList.add('hidden');
    dom.uploadPreviewVideo.removeAttribute('src');
    dom.thumbPreviewImg.classList.add('hidden');
    dom.uploadProgressBox.classList.add('hidden');
    dom.uploadProgressFill.style.width = '0%';
    dom.uploadPercentLabel.textContent = '0%';
    dom.submitUploadBtn.disabled = false;
    dom.submitUploadBtn.textContent = 'Publish Video';
  }

  function handleVideoFileSelected(file) {
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      showToast('Please select a valid video file (MP4, WebM, MOV).', 'error');
      return;
    }

    const sizeMB = file.size / (1024 * 1024);
    if (sizeMB > MAX_VIDEO_SIZE_MB) {
      showToast(`Video exceeds ${MAX_VIDEO_SIZE_MB}MB limit (${sizeMB.toFixed(1)}MB).`, 'error');
      return;
    }

    state.selectedVideoFile = file;
    const objectUrl = URL.createObjectURL(file);
    dom.uploadPreviewVideo.src = objectUrl;
    dom.selectedFileName.textContent = file.name;
    dom.selectedFileStats.textContent = `${sizeMB.toFixed(1)} MB • Reading duration...`;
    dom.dropzonePlaceholder.classList.add('hidden');
    dom.dropzonePreview.classList.remove('hidden');

    if (!dom.videoTitleInput.value.trim()) {
      dom.videoTitleInput.value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    }

    dom.uploadPreviewVideo.onloadedmetadata = () => {
      const dur = Math.round(dom.uploadPreviewVideo.duration || 0);
      const isVertical = dom.uploadPreviewVideo.videoHeight > dom.uploadPreviewVideo.videoWidth;
      state.selectedVideoDuration = dur;
      dom.selectedFileStats.textContent = `${sizeMB.toFixed(1)} MB • ${formatDuration(dur)} ${
        isVertical ? '• Vertical' : '• Landscape'
      }`;

      const targetFormat = isVertical && dur > 0 && dur <= 60 ? 'short' : 'video';
      const radio = dom.uploadForm.querySelector(
        `input[name="videoFormat"][value="${targetFormat}"]`
      );
      if (radio) radio.checked = true;
    };
  }

  function uploadViaSecureProxy(formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload', true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'JosulasokTV');

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && typeof onProgress === 'function') {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };

      xhr.onload = () => {
        let json = {};
        try {
          json = JSON.parse(xhr.responseText || '{}');
        } catch (_e) {}

        if (xhr.status >= 200 && xhr.status < 300 && json.video) {
          resolve(json);
        } else {
          reject(new Error(json.error || `Upload failed (HTTP ${xhr.status}).`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading video.'));
      xhr.send(formData);
    });
  }

  async function handleUploadSubmit(e) {
    e.preventDefault();
    if (!state.user) {
      openAuthModal('signin', 'Please sign in first.');
      return;
    }
    if (!state.selectedVideoFile) {
      showToast('Please select a video file first.', 'error');
      return;
    }

    const title = dom.videoTitleInput.value.trim();
    if (!title) {
      showToast('Please enter a video title.', 'error');
      return;
    }

    const formData = new FormData();
    formData.append('video', state.selectedVideoFile);
    if (state.selectedThumbFile) {
      formData.append('thumbnail', state.selectedThumbFile);
    }
    formData.append('title', title);
    formData.append('description', dom.videoDescInput.value.trim());
    formData.append('category', dom.videoCategorySelect.value);
    formData.append(
      'is_short',
      String(dom.uploadForm.querySelector('input[name="videoFormat"]:checked')?.value === 'short')
    );
    formData.append('duration_seconds', String(state.selectedVideoDuration || 0));

    state.isUploading = true;
    dom.submitUploadBtn.disabled = true;
    dom.submitUploadBtn.textContent = 'Uploading...';
    dom.uploadProgressBox.classList.remove('hidden');
    dom.uploadStatusLabel.textContent = 'Uploading video securely...';

    try {
      const res = await uploadViaSecureProxy(formData, (pct) => {
        const displayPct = Math.min(88, Math.round(pct * 0.88));
        dom.uploadProgressFill.style.width = `${displayPct}%`;
        dom.uploadPercentLabel.textContent = `${displayPct}%`;
        if (pct >= 100) {
          dom.uploadStatusLabel.textContent = 'Processing & saving video...';
        }
      });

      dom.uploadProgressFill.style.width = '100%';
      dom.uploadPercentLabel.textContent = '100%';
      dom.uploadStatusLabel.textContent = 'Published!';

      showToast(`"${title}" uploaded and published!`);
      state.isUploading = false;
      closeUploadModal();
      await fetchVideos();

      if (res.video?.id) {
        openWatchVideo(res.video.id);
      }
    } catch (err) {
      console.error('Upload failed:', err);
      showToast(err.message || 'Upload failed.', 'error');
      dom.uploadStatusLabel.textContent = 'Upload failed';
      state.isUploading = false;
      dom.submitUploadBtn.disabled = false;
      dom.submitUploadBtn.textContent = 'Try Again';
    }
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    dom.brandHomeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      state.searchQuery = '';
      state.activeCategory = 'All';
      dom.searchInput.value = '';
      dom.mobileSearchInput.value = '';
      dom.clearSearchBtn.classList.add('hidden');
      syncCategoryChips();
      goHome();
    });

    dom.desktopSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      applySearch(dom.searchInput.value);
    });
    dom.searchInput.addEventListener('input', () => {
      dom.clearSearchBtn.classList.toggle('hidden', !dom.searchInput.value);
      applySearch(dom.searchInput.value);
    });
    dom.clearSearchBtn.addEventListener('click', () => {
      dom.searchInput.value = '';
      dom.mobileSearchInput.value = '';
      dom.clearSearchBtn.classList.add('hidden');
      applySearch('');
    });

    dom.mobileSearchToggle.addEventListener('click', () => {
      dom.mobileSearchBar.classList.toggle('hidden');
      if (!dom.mobileSearchBar.classList.contains('hidden')) {
        dom.mobileSearchInput.focus();
      }
    });
    dom.closeMobileSearchBtn.addEventListener('click', () => {
      dom.mobileSearchBar.classList.add('hidden');
      dom.mobileSearchInput.value = '';
      dom.searchInput.value = '';
      applySearch('');
    });
    dom.mobileSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      applySearch(dom.mobileSearchInput.value);
    });
    dom.mobileSearchInput.addEventListener('input', () => {
      dom.searchInput.value = dom.mobileSearchInput.value;
      applySearch(dom.mobileSearchInput.value);
    });

    dom.resetFilterBtn.addEventListener('click', () => {
      state.searchQuery = '';
      state.activeCategory = 'All';
      dom.searchInput.value = '';
      dom.mobileSearchInput.value = '';
      dom.clearSearchBtn.classList.add('hidden');
      syncCategoryChips();
      renderHomeFeed();
    });

    dom.categoryChips.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      state.activeCategory = btn.dataset.category || 'All';
      syncCategoryChips();
      renderHomeFeed();
    });

    dom.notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.userPopover.classList.add('hidden');
      dom.notifPopover.classList.toggle('hidden');
      dom.notifDot.classList.add('hidden');
    });

    dom.notifList.addEventListener('click', (e) => {
      const item = e.target.closest('[data-notif-video-id]');
      if (!item) return;
      dom.notifPopover.classList.add('hidden');
      openWatchVideo(item.dataset.notifVideoId);
    });

    dom.userAvatarBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.notifPopover.classList.add('hidden');
      dom.userPopover.classList.toggle('hidden');
    });

    dom.userPopoverMenu.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-menu-action]');
      if (!btn) return;
      const action = btn.dataset.menuAction;
      dom.userPopover.classList.add('hidden');

      if (action === 'signin') openAuthModal('signin');
      else if (action === 'signup') openAuthModal('signup');
      else if (action === 'upload') openUploadModal();
      else if (action === 'channel') openChannelView();
      else if (action === 'edit-profile') openProfileModal();
      else if (action === 'signout') {
        await apiRequest('/api/auth/signout', { method: 'POST' }).catch(() => {});
        await loadSession();
        await fetchVideos();
        showToast('Signed out.');
        goHome();
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.notif-wrapper')) dom.notifPopover.classList.add('hidden');
      if (!e.target.closest('.user-menu-wrapper')) dom.userPopover.classList.add('hidden');
    });

    dom.openUploadBtn.addEventListener('click', openUploadModal);
    dom.channelUploadBtn.addEventListener('click', openUploadModal);
    dom.closeUploadModal.addEventListener('click', closeUploadModal);
    dom.cancelUploadBtn.addEventListener('click', closeUploadModal);

    dom.seeAllShortsBtn.addEventListener('click', () => openShortsPlayer(0));
    dom.shortsHeadingBtn.addEventListener('click', () => openShortsPlayer(0));

    dom.shortsGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.short-card');
      if (!card) return;
      openShortsPlayer(Number(card.dataset.shortIndex) || 0);
    });
    dom.shortsGrid.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.short-card');
        if (card) {
          e.preventDefault();
          openShortsPlayer(Number(card.dataset.shortIndex) || 0);
        }
      }
    });

    const handleVideoCardClick = (e) => {
      const card = e.target.closest('[data-video-id]');
      if (!card) return;
      openWatchVideo(card.dataset.videoId);
    };
    dom.videosGrid.addEventListener('click', handleVideoCardClick);
    dom.channelVideosGrid.addEventListener('click', handleVideoCardClick);
    dom.upNextList.addEventListener('click', handleVideoCardClick);

    dom.videosGrid.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('[data-video-id]');
        if (card) {
          e.preventDefault();
          openWatchVideo(card.dataset.videoId);
        }
      }
    });

    dom.watchBackBtn.addEventListener('click', goHome);
    dom.channelBackBtn.addEventListener('click', goHome);

    dom.playbackRateSelect.addEventListener('change', () => {
      dom.mainVideoPlayer.playbackRate = Number(dom.playbackRateSelect.value) || 1;
    });

    dom.theaterModeBtn.addEventListener('click', () => {
      const active = dom.watchLayout.classList.toggle('theater-mode');
      dom.theaterModeBtn.classList.toggle('active', active);
      dom.theaterModeBtn.textContent = active ? 'Default View' : 'Theater Mode';
    });

    dom.pipModeBtn.addEventListener('click', async () => {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (document.pictureInPictureEnabled) {
          await dom.mainVideoPlayer.requestPictureInPicture();
        } else {
          showToast('Picture-in-Picture is not supported in this browser.', 'error');
        }
      } catch (_e) {
        showToast('Start playing the video first to use Picture-in-Picture.', 'error');
      }
    });

    dom.likeVideoBtn.addEventListener('click', () => toggleLikeVideo(state.currentWatchVideo));
    dom.subscribeBtn.addEventListener('click', () =>
      toggleSubscribe(state.currentWatchVideo?.channel_name)
    );
    dom.shareVideoBtn.addEventListener('click', () => copyShareLink(state.currentWatchVideo?.id));
    dom.deleteVideoBtn.addEventListener('click', deleteCurrentVideo);

    dom.commentForm.addEventListener('submit', handleCommentSubmit);
    dom.commentsList.addEventListener('click', (e) => {
      const del = e.target.closest('[data-delete-comment]');
      if (del) deleteComment(del.dataset.deleteComment);
    });

    dom.closeShortsModal.addEventListener('click', closeShortsPlayer);
    dom.shortsPrevBtn.addEventListener('click', () => stepShorts(-1));
    dom.shortsNextBtn.addEventListener('click', () => stepShorts(1));

    dom.shortsLikeBtn.addEventListener('click', () => {
      const list = getFilteredLists().shorts.length ? getFilteredLists().shorts : state.shorts;
      toggleLikeVideo(list[state.shortsModalIndex]);
    });

    dom.shortsOpenFullBtn.addEventListener('click', () => {
      const list = getFilteredLists().shorts.length ? getFilteredLists().shorts : state.shorts;
      const short = list[state.shortsModalIndex];
      closeShortsPlayer();
      if (short) openWatchVideo(short.id);
    });

    dom.shortsShareBtn.addEventListener('click', () => {
      const list = getFilteredLists().shorts.length ? getFilteredLists().shorts : state.shorts;
      copyShareLink(list[state.shortsModalIndex]?.id);
    });

    document.addEventListener('keydown', (e) => {
      if (dom.shortsModal.classList.contains('hidden')) return;
      if (e.key === 'Escape') closeShortsPlayer();
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepShorts(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        stepShorts(-1);
      }
    });

    let touchStartY = 0;
    dom.shortsModal.addEventListener(
      'touchstart',
      (e) => {
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );
    dom.shortsModal.addEventListener(
      'touchend',
      (e) => {
        const dy = touchStartY - e.changedTouches[0].clientY;
        if (Math.abs(dy) > 55) stepShorts(dy > 0 ? 1 : -1);
      },
      { passive: true }
    );

    document.querySelectorAll('.channel-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.channelTab = tab.dataset.tab;
        document
          .querySelectorAll('.channel-tab')
          .forEach((t) => t.classList.toggle('active', t === tab));
        renderChannelView();
      });
    });

    dom.editProfileBtn.addEventListener('click', openProfileModal);
    dom.closeProfileModal.addEventListener('click', () => dom.profileModal.classList.add('hidden'));
    dom.cancelProfileBtn.addEventListener('click', () => dom.profileModal.classList.add('hidden'));
    dom.profileForm.addEventListener('submit', handleProfileSave);

    dom.selectVideoBtn.addEventListener('click', () => dom.videoFileInput.click());
    dom.changeVideoBtn.addEventListener('click', () => dom.videoFileInput.click());
    dom.videoFileInput.addEventListener('change', (e) => {
      handleVideoFileSelected(e.target.files?.[0]);
    });

    ['dragenter', 'dragover'].forEach((ev) => {
      dom.videoDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dom.videoDropzone.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dom.videoDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        dom.videoDropzone.classList.remove('drag-over');
      });
    });
    dom.videoDropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleVideoFileSelected(file);
    });

    dom.thumbnailFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      state.selectedThumbFile = file || null;
      if (file) {
        dom.thumbPreviewImg.src = URL.createObjectURL(file);
        dom.thumbPreviewImg.classList.remove('hidden');
      } else {
        dom.thumbPreviewImg.classList.add('hidden');
      }
    });

    dom.uploadForm.addEventListener('submit', handleUploadSubmit);

    dom.closeAuthModal.addEventListener('click', closeAuthModal);
    document.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.addEventListener('click', () => openAuthModal(tab.dataset.authMode));
    });
    dom.authForm.addEventListener('submit', handleAuthSubmit);

    [dom.uploadModal, dom.authModal, dom.profileModal].forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          if (overlay === dom.uploadModal) closeUploadModal();
          else if (overlay === dom.authModal) closeAuthModal();
          else overlay.classList.add('hidden');
        }
      });
    });

    window.addEventListener('hashchange', handleHashRoute);
  }

  function applySearch(query) {
    state.searchQuery = query;
    if (dom.homeView.classList.contains('hidden')) showView('home');
    renderHomeFeed();
  }

  function syncCategoryChips() {
    dom.categoryChips.querySelectorAll('.chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.category === state.activeCategory);
    });
  }

  function copyShareLink(videoId) {
    if (!videoId) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}#watch/${videoId}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareUrl).then(
        () => showToast('Video link copied to clipboard!'),
        () => showToast(shareUrl)
      );
    } else {
      showToast('Share URL: ' + shareUrl);
    }
  }

  function handleHashRoute() {
    const hash = window.location.hash || '#home';
    if (hash.startsWith('#watch/')) {
      const id = hash.slice('#watch/'.length);
      if (id) openWatchVideo(id, false);
    } else if (hash === '#channel') {
      openChannelView();
    } else {
      showView('home');
    }
  }

  // ==================== EMAIL CONFIRMATION CALLBACK HANDLING ====================
  async function handleConfirmationRedirect() {
    // 1. Fallback: handle #access_token=...&refresh_token=... callback
    if (window.location.hash && window.location.hash.includes('access_token=')) {
      const hashParams = new URLSearchParams(window.location.hash.slice(1));
      const access_token = hashParams.get('access_token');
      const refresh_token = hashParams.get('refresh_token');
      history.replaceState(null, '', window.location.pathname);

      if (access_token && refresh_token) {
        try {
          await apiRequest('/api/auth/callback', {
            method: 'POST',
            body: { access_token, refresh_token }
          });
          showToast('Email confirmed! Welcome to Josulasok TV.');
        } catch (err) {
          showToast(err.message || 'Could not complete email confirmation.', 'error');
        }
      }
      return;
    }

    // 2. Primary: handle /auth/confirm -> /?confirmed=1 or /?confirm_error=...
    const params = new URLSearchParams(window.location.search);
    if (params.get('confirmed') === '1') {
      history.replaceState(null, '', window.location.pathname);
      showToast('Email confirmed! Welcome to Josulasok TV — you are now signed in.');
    } else if (params.get('confirm_error')) {
      history.replaceState(null, '', window.location.pathname);
      openAuthModal(
        'signin',
        'That confirmation link is invalid or has expired. Please sign in or create your account again.'
      );
    }
  }

  // ==================== BOOTSTRAP ====================
  async function init() {
    bindEvents();
    await handleConfirmationRedirect();
    await loadSession();
    await fetchVideos();
    handleHashRoute();
  }

  init();
})();
