const API = "/api";
let token = localStorage.getItem("inkspace_token") || "";
let currentUser = JSON.parse(localStorage.getItem("inkspace_user") || "null");
let editingPostId = null;
let authMode = "login";

const $ = id => document.getElementById(id);
const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2600);
}
async function api(url, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(API + url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Something went wrong.");
  return data;
}
function updateNav() {
  const loggedIn = Boolean(token && currentUser);
  $("welcome").textContent = loggedIn ? `Hi, ${currentUser.username}` : "";
  $("loginNav").classList.toggle("hidden", loggedIn);
  $("registerNav").classList.toggle("hidden", loggedIn);
  $("logoutBtn").classList.toggle("hidden", !loggedIn);
}
function openAuth(mode) {
  authMode = mode;
  $("authTitle").textContent = mode === "login" ? "Welcome back" : "Create your account";
  $("authSubtitle").textContent = mode === "login" ? "Log in to continue writing." : "Join the community and share your ideas.";
  $("authSubmit").textContent = mode === "login" ? "Log in" : "Create account";
  $("usernameField").classList.toggle("hidden", mode === "login");
  $("switchText").textContent = mode === "login" ? "New here?" : "Already have an account?";
  $("switchAuth").textContent = mode === "login" ? "Create an account" : "Log in";
  $("authMessage").textContent = "";
  $("authForm").reset();
  $("authModal").classList.remove("hidden");
}
function closeModal(id) { $(id).classList.add("hidden"); }
function openEditor(post = null) {
  if (!currentUser || !token) return openAuth("login");
  editingPostId = post ? post.id : null;
  $("editorTitle").textContent = post ? "Edit your story" : "Write a story";
  $("savePost").textContent = post ? "Save changes" : "Publish story";
  $("postTitle").value = post ? post.title : "";
  $("postContent").value = post ? post.content : "";
  $("postMessage").textContent = "";
  $("editorModal").classList.remove("hidden");
}
function dateLabel(timestamp) {
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
async function loadPosts() {
  try {
    const posts = await api("/posts");
    $("postTotal").textContent = `${posts.length} ${posts.length === 1 ? "story" : "stories"}`;
    $("emptyState").classList.toggle("hidden", posts.length !== 0);
    $("posts").innerHTML = posts.map(post => {
      const own = currentUser && post.authorId === currentUser.id;
      return `<article class="post-card" data-post="${escapeHTML(post.id)}">
        <div class="post-meta"><span>BY ${escapeHTML(post.author.toUpperCase())}</span><span>${dateLabel(post.createdAt)}</span></div>
        <h3>${escapeHTML(post.title)}</h3>
        <p class="post-excerpt">${escapeHTML(post.content)}</p>
        <div class="post-bottom">
          <button class="comment-link" data-comments="${escapeHTML(post.id)}">♡ ${post.commentCount} comments</button>
          ${own ? `<div class="post-actions"><button data-edit="${escapeHTML(post.id)}">Edit</button><button data-delete="${escapeHTML(post.id)}">Delete</button></div>` : ""}
        </div>
        <div class="comment-panel hidden" id="comments-${escapeHTML(post.id)}">
          <div class="comments-list">Loading comments...</div>
          <form class="comment-form" data-comment-form="${escapeHTML(post.id)}">
            <input name="content" placeholder="${token ? "Write a comment..." : "Log in to comment"}" maxlength="500" required>
            <button type="submit">Send</button>
          </form>
        </div>
      </article>`;
    }).join("");
  } catch (error) { toast(error.message); }
}
$("posts").addEventListener("click", async event => {
  const commentsId = event.target.dataset.comments;
  const editId = event.target.dataset.edit;
  const deleteId = event.target.dataset.delete;
  if (commentsId) {
    const panel = $(`comments-${commentsId}`);
    panel.classList.toggle("hidden");
    if (!panel.classList.contains("hidden")) await loadComments(commentsId);
  }
  if (editId) {
    const posts = await api("/posts");
    openEditor(posts.find(p => p.id === editId));
  }
  if (deleteId && confirm("Delete this post and its comments?")) {
    try { await api(`/posts/${deleteId}`, { method: "DELETE" }); toast("Post deleted."); loadPosts(); }
    catch (error) { toast(error.message); }
  }
});
async function loadComments(postId) {
  const panel = $(`comments-${postId}`);
  try {
    const comments = await api(`/posts/${postId}/comments`);
    panel.querySelector(".comments-list").innerHTML = comments.length
      ? comments.map(c => `<div class="comment-item"><strong>${escapeHTML(c.author)}</strong>${escapeHTML(c.content)}</div>`).join("")
      : `<p class="muted">No comments yet. Start the conversation.</p>`;
  } catch (error) { panel.querySelector(".comments-list").textContent = error.message; }
}
$("posts").addEventListener("submit", async event => {
  const form = event.target.closest("[data-comment-form]");
  if (!form) return;
  event.preventDefault();
  if (!token) return openAuth("login");
  const postId = form.dataset.commentForm;
  const content = new FormData(form).get("content");
  try {
    await api(`/posts/${postId}/comments`, { method: "POST", body: JSON.stringify({ content }) });
    form.reset(); await loadComments(postId); await loadPosts();
    $(`comments-${postId}`).classList.remove("hidden");
  } catch (error) { toast(error.message); }
});
$("authForm").addEventListener("submit", async event => {
  event.preventDefault();
  const payload = {
    email: $("authEmail").value,
    password: $("authPassword").value
  };
  if (authMode === "register") payload.username = $("authUsername").value;
  try {
    const data = await api(`/auth/${authMode === "login" ? "login" : "register"}`, {
      method: "POST", body: JSON.stringify(payload)
    });
    token = data.token; currentUser = data.user;
    localStorage.setItem("inkspace_token", token);
    localStorage.setItem("inkspace_user", JSON.stringify(currentUser));
    closeModal("authModal"); updateNav(); loadPosts(); toast(data.message);
  } catch (error) { $("authMessage").textContent = error.message; }
});
$("postForm").addEventListener("submit", async event => {
  event.preventDefault();
  const payload = { title: $("postTitle").value, content: $("postContent").value };
  try {
    await api(editingPostId ? `/posts/${editingPostId}` : "/posts", {
      method: editingPostId ? "PUT" : "POST", body: JSON.stringify(payload)
    });
    closeModal("editorModal"); loadPosts(); toast(editingPostId ? "Changes saved." : "Story published.");
  } catch (error) { $("postMessage").textContent = error.message; }
});
$("loginNav").onclick = () => openAuth("login");
$("registerNav").onclick = () => openAuth("register");
$("switchAuth").onclick = () => openAuth(authMode === "login" ? "register" : "login");
$("heroWrite").onclick = () => openEditor();
$("emptyWrite").onclick = () => openEditor();
$("logoutBtn").onclick = () => {
  token = ""; currentUser = null;
  localStorage.removeItem("inkspace_token"); localStorage.removeItem("inkspace_user");
  updateNav(); loadPosts(); toast("You have logged out.");
};
document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeModal(button.dataset.close)));
document.querySelectorAll(".modal").forEach(modal => modal.addEventListener("click", event => {
  if (event.target === modal) closeModal(modal.id);
}));
updateNav();
loadPosts();
