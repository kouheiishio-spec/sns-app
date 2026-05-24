import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
)

// ── DOM refs ──────────────────────────────────────────────
const screenAuth     = document.getElementById('screen-auth')
const screenTimeline = document.getElementById('screen-timeline')

const tabBtns      = document.querySelectorAll('.tab-btn')
const formLogin    = document.getElementById('form-login')
const formSignup   = document.getElementById('form-signup')
const loginError   = document.getElementById('login-error')
const signupError  = document.getElementById('signup-error')

const headerUsername = document.getElementById('header-username')
const btnLogout      = document.getElementById('btn-logout')

const postContent = document.getElementById('post-content')
const charCount   = document.getElementById('char-count')
const btnPost     = document.getElementById('btn-post')
const postError   = document.getElementById('post-error')
const timeline    = document.getElementById('timeline')

// ── State ────────────────────────────────────────────────
let currentUser = null
let currentProfile = null

// ── Helpers ──────────────────────────────────────────────
function showScreen(name) {
  screenAuth.classList.toggle('hidden', name !== 'auth')
  screenTimeline.classList.toggle('hidden', name !== 'timeline')
}

function formatTime(iso) {
  const d = new Date(iso)
  const now = new Date()
  const diff = Math.floor((now - d) / 1000)
  if (diff < 60) return `${diff}秒前`
  if (diff < 3600) return `${Math.floor(diff / 60)}分前`
  if (diff < 86400) return `${Math.floor(diff / 3600)}時間前`
  return d.toLocaleDateString('ja-JP', { month: 'short', day: 'numeric' })
}

function renderPost(post) {
  const isOwn = currentUser && post.user_id === currentUser.id
  const username = post.profiles?.username ?? '???'
  const initial = username[0]

  const card = document.createElement('div')
  card.className = 'post-card'
  card.dataset.id = post.id
  card.innerHTML = `
    <div class="post-avatar">${initial}</div>
    <div class="post-body">
      <div class="post-header">
        <span class="post-username">@${username}</span>
        <span class="post-time">${formatTime(post.created_at)}</span>
      </div>
      <div class="post-content">${escapeHtml(post.content)}</div>
      ${isOwn ? `<div class="post-actions"><button class="btn-delete" data-id="${post.id}">削除</button></div>` : ''}
    </div>
  `
  return card
}

function escapeHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
}

// ── Timeline ─────────────────────────────────────────────
async function loadTimeline() {
  timeline.innerHTML = '<div class="loading">読み込み中…</div>'

  const { data, error } = await supabase
    .from('posts')
    .select('*, profiles(username)')
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) {
    timeline.innerHTML = `<div class="loading">エラー: ${error.message}</div>`
    return
  }

  if (!data.length) {
    timeline.innerHTML = '<div class="empty-state">まだ投稿がありません。最初の一言をどうぞ！</div>'
    return
  }

  timeline.innerHTML = ''
  data.forEach(post => timeline.appendChild(renderPost(post)))
}

// ── Realtime ─────────────────────────────────────────────
function subscribeRealtime() {
  supabase
    .channel('posts-channel')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, async payload => {
      const { data } = await supabase
        .from('posts')
        .select('*, profiles(username)')
        .eq('id', payload.new.id)
        .single()
      if (data) {
        const empty = timeline.querySelector('.empty-state, .loading')
        if (empty) empty.remove()
        timeline.prepend(renderPost(data))
      }
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'posts' }, payload => {
      const card = timeline.querySelector(`[data-id="${payload.old.id}"]`)
      if (card) card.remove()
      if (!timeline.children.length) {
        timeline.innerHTML = '<div class="empty-state">まだ投稿がありません。最初の一言をどうぞ！</div>'
      }
    })
    .subscribe()
}

// ── Post ─────────────────────────────────────────────────
btnPost.addEventListener('click', async () => {
  const content = postContent.value.trim()
  if (!content) return
  postError.textContent = ''
  btnPost.disabled = true

  const { error } = await supabase.from('posts').insert({
    user_id: currentUser.id,
    content,
  })

  btnPost.disabled = false
  if (error) {
    postError.textContent = error.message
    return
  }
  postContent.value = ''
  charCount.textContent = '140'
  charCount.className = 'char-count'
})

postContent.addEventListener('input', () => {
  const remaining = 140 - postContent.value.length
  charCount.textContent = remaining
  charCount.className = 'char-count' + (remaining <= 20 ? ' warn' : '') + (remaining <= 0 ? ' danger' : '')
})

// ── Delete ───────────────────────────────────────────────
timeline.addEventListener('click', async e => {
  const btn = e.target.closest('.btn-delete')
  if (!btn) return
  const id = btn.dataset.id
  btn.disabled = true
  const { error } = await supabase.from('posts').delete().eq('id', id)
  if (error) {
    btn.disabled = false
    alert('削除に失敗しました: ' + error.message)
  }
})

// ── Auth tabs ────────────────────────────────────────────
tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    tabBtns.forEach(b => b.classList.remove('active'))
    btn.classList.add('active')
    const tab = btn.dataset.tab
    formLogin.classList.toggle('hidden', tab !== 'login')
    formSignup.classList.toggle('hidden', tab !== 'signup')
    loginError.textContent = ''
    signupError.textContent = ''
  })
})

// ── Login ────────────────────────────────────────────────
formLogin.addEventListener('submit', async e => {
  e.preventDefault()
  loginError.textContent = ''
  const email    = document.getElementById('login-email').value.trim()
  const password = document.getElementById('login-password').value

  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) loginError.textContent = error.message
})

// ── Signup ───────────────────────────────────────────────
formSignup.addEventListener('submit', async e => {
  e.preventDefault()
  signupError.textContent = ''
  const username = document.getElementById('signup-username').value.trim()
  const email    = document.getElementById('signup-email').value.trim()
  const password = document.getElementById('signup-password').value

  if (!/^[a-zA-Z0-9_]{1,20}$/.test(username)) {
    signupError.textContent = 'ユーザー名は英数字・アンダーバーのみ、20文字以内'
    return
  }

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  })

  if (error) {
    signupError.textContent = error.message
  } else {
    signupError.style.color = '#1d9bf0'
    signupError.textContent = '登録しました！メール確認が不要な場合はログインしてください。'
  }
})

// ── Logout ───────────────────────────────────────────────
btnLogout.addEventListener('click', () => supabase.auth.signOut())

// ── Auth state listener ──────────────────────────────────
supabase.auth.onAuthStateChange(async (event, session) => {
  if (session?.user) {
    currentUser = session.user

    const { data: profile } = await supabase
      .from('profiles')
      .select('username')
      .eq('id', currentUser.id)
      .single()

    currentProfile = profile
    headerUsername.textContent = profile ? `@${profile.username}` : currentUser.email

    showScreen('timeline')
    await loadTimeline()
    subscribeRealtime()
  } else {
    currentUser = null
    currentProfile = null
    showScreen('auth')
    supabase.removeAllChannels()
  }
})
