const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || "change-this-secret-before-deployment";
const DB_FILE = path.join(__dirname, "data", "db.json");

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function readDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return { users: [], posts: [], comments: [] };
  }
}
function writeDB(db) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
function makeToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, SECRET, { expiresIn: "7d" });
}
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Please log in to continue." });
  }
}

// Register
app.post("/api/auth/register", async (req, res) => {
  const username = String(req.body.username || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (username.length < 2 || !email.includes("@") || password.length < 6) {
    return res.status(400).json({ message: "Enter a username, valid email and password (at least 6 characters)." });
  }
  const db = readDB();
  if (db.users.some(u => u.email === email || u.username.toLowerCase() === username.toLowerCase())) {
    return res.status(409).json({ message: "That email or username is already registered." });
  }
  const user = {
    id: Date.now().toString(),
    username,
    email,
    password: await bcrypt.hash(password, 10)
  };
  db.users.push(user);
  writeDB(db);
  res.status(201).json({
    message: "Account created successfully.",
    token: makeToken(user),
    user: { id: user.id, username: user.username, email: user.email }
  });
});

// Login
app.post("/api/auth/login", async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const db = readDB();
  const user = db.users.find(u => u.email === email);
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: "Incorrect email or password." });
  }
  res.json({
    message: "Login successful.",
    token: makeToken(user),
    user: { id: user.id, username: user.username, email: user.email }
  });
});

// Get all posts (newest first), including comment counts
app.get("/api/posts", (req, res) => {
  const db = readDB();
  const posts = db.posts
    .slice()
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(p => ({
      ...p,
      commentCount: db.comments.filter(c => c.postId === p.id).length
    }));
  res.json(posts);
});

// Create post
app.post("/api/posts", auth, (req, res) => {
  const title = String(req.body.title || "").trim();
  const content = String(req.body.content || "").trim();
  if (title.length < 3 || content.length < 5) {
    return res.status(400).json({ message: "Title must have 3 characters and content must have 5 characters." });
  }
  const db = readDB();
  const post = {
    id: Date.now().toString(),
    title,
    content,
    authorId: req.user.id,
    author: req.user.username,
    createdAt: Date.now(),
    updatedAt: null
  };
  db.posts.push(post);
  writeDB(db);
  res.status(201).json(post);
});

// Edit own post
app.put("/api/posts/:id", auth, (req, res) => {
  const db = readDB();
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ message: "Post not found." });
  if (post.authorId !== req.user.id) return res.status(403).json({ message: "You can edit only your own posts." });
  const title = String(req.body.title || "").trim();
  const content = String(req.body.content || "").trim();
  if (title.length < 3 || content.length < 5) return res.status(400).json({ message: "Please enter a valid title and content." });
  post.title = title;
  post.content = content;
  post.updatedAt = Date.now();
  writeDB(db);
  res.json(post);
});

// Delete own post and its comments
app.delete("/api/posts/:id", auth, (req, res) => {
  const db = readDB();
  const post = db.posts.find(p => p.id === req.params.id);
  if (!post) return res.status(404).json({ message: "Post not found." });
  if (post.authorId !== req.user.id) return res.status(403).json({ message: "You can delete only your own posts." });
  db.posts = db.posts.filter(p => p.id !== post.id);
  db.comments = db.comments.filter(c => c.postId !== post.id);
  writeDB(db);
  res.json({ message: "Post deleted." });
});

// List comments for a post
app.get("/api/posts/:id/comments", (req, res) => {
  const db = readDB();
  res.json(db.comments.filter(c => c.postId === req.params.id).sort((a, b) => a.createdAt - b.createdAt));
});

// Add a comment
app.post("/api/posts/:id/comments", auth, (req, res) => {
  const content = String(req.body.content || "").trim();
  const db = readDB();
  if (!db.posts.some(p => p.id === req.params.id)) return res.status(404).json({ message: "Post not found." });
  if (content.length < 2) return res.status(400).json({ message: "Comment is too short." });
  const comment = {
    id: (Date.now() + Math.random()).toString(),
    postId: req.params.id,
    authorId: req.user.id,
    author: req.user.username,
    content,
    createdAt: Date.now()
  };
  db.comments.push(comment);
  writeDB(db);
  res.status(201).json(comment);
});

// Health check / API overview
app.get("/api", (req, res) => {
  res.json({ name: "Blog Platform API", endpoints: [
    "POST /api/auth/register", "POST /api/auth/login", "GET /api/posts",
    "POST /api/posts", "PUT /api/posts/:id", "DELETE /api/posts/:id",
    "GET /api/posts/:id/comments", "POST /api/posts/:id/comments"
  ]});
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`Blog Platform running at http://localhost:${PORT}`));
